// Modo viagem: o motorista escolheu um destino.
// Se a bateria chega ao destino com folga, ele segue direto. Se não chega, o app indica a parada
// de recarga que deixa a viagem inteira mais curta, carregando só o necessário.
// O motorista recebe uma parada por vez: depois de carregar, a mesma conta roda de novo, já com a
// fila do momento. Para a parada não virar beco sem saída, o resto da viagem é estimado pela rede
// de postos (linha reta, sem serviço de rotas): só vale a parada de onde dá para seguir.
//
// Funções puras (sem banco, rede nem IA). Este arquivo tem uma cópia em
// recarga-mais-frontend/src/services/mock/viagem.ts: mantenha as duas iguais (só os imports mudam).

import type { Coordenada, ItemRecomendacao, PontoRecarga, TrechoViagem, VeiculoInformado } from './contratos.js'
import { distanciaKm } from './geo.js'
import { type Avaliacao, type Rota, LIMIAR_EMPATE_MIN, avaliarPonto, esperaInformada, potenciaEfetivaKW } from './regras.js'

/** Bateria mínima ao chegar ao destino para seguir direto, sem parar. */
export const RESERVA_DESTINO_PCT = 15
/** Bateria mínima ao chegar a uma parada seguinte, na estimativa da rede (a estimativa pode errar). */
export const MARGEM_PARADA_PCT = 10
/** Até quanto carregar numa parada: acima disso a recarga rápida fica bem mais lenta. */
export const CARGA_MAXIMA_VIAGEM_PCT = 80
/** Quantos postos seguem para o cálculo das rotas da primeira parada (custo e latência). */
export const MAX_POSTOS_NO_CAMINHO = 25
/** Tempo de cada parada além da recarga e da fila: sair da estrada, manobrar, conectar. */
export const TEMPO_POR_PARADA_MIN = 10
/** Folga, além da metade da viagem, na área de postos usada para estimar o resto do caminho. */
export const FOLGA_AREA_KM = 150

/** Estimativa sem serviço de rotas: estradas são menos sinuosas que ruas e mais rápidas. */
export const FATOR_ESTRADA = 1.25
const TRECHO_URBANO_KM = 10
const VELOCIDADE_URBANA_KMH = 28
const VELOCIDADE_ESTRADA_KMH = 75

/** Distância e duração aproximadas em linha reta: cidade nos primeiros km, estrada no resto. */
export function estimarTrecho(a: Coordenada, b: Coordenada): Rota {
  const km = distanciaKm(a, b) * FATOR_ESTRADA
  const urbano = Math.min(km, TRECHO_URBANO_KM)
  const estrada = Math.max(0, km - TRECHO_URBANO_KM)
  return { distanciaKm: km, duracaoMin: (urbano / VELOCIDADE_URBANA_KMH + estrada / VELOCIDADE_ESTRADA_KMH) * 60 }
}

/** Quanto da bateria (em pontos percentuais) o carro gasta para rodar `km`. */
export function consumoPct(km: number, veiculo: VeiculoInformado): number {
  return ((km * veiculo.consumoKWhPorKm) / veiculo.capacidadeBateriaKWh) * 100
}

/** Bateria com que o carro chega depois de rodar `km`, saindo com `nivelPct`. */
export function nivelAoChegar(nivelPct: number, km: number, veiculo: VeiculoInformado): number {
  return nivelPct - consumoPct(km, veiculo)
}

/** Alcance em linha reta com a bateria atual (a estrada nunca é mais curta que a linha reta). */
export function alcanceLinhaRetaKm(veiculo: VeiculoInformado): number {
  return ((veiculo.nivelBateriaPct / 100) * veiculo.capacidadeBateriaKWh) / veiculo.consumoKWhPorKm
}

/** Área de postos que interessa à viagem: um círculo entre a origem e o destino. */
export function areaDaViagem(origem: Coordenada, destino: Coordenada): { centro: Coordenada; raioKm: number } {
  return {
    centro: { lat: (origem.lat + destino.lat) / 2, lng: (origem.lng + destino.lng) / 2 },
    raioKm: distanciaKm(origem, destino) / 2 + FOLGA_AREA_KM,
  }
}

/** Quantas paradas a viagem precisa, ao todo, carregando até CARGA_MAXIMA_VIAGEM_PCT em cada uma (sem olhar a rede). */
export function paradasEstimadas(km: number, veiculo: VeiculoInformado): number {
  const falta = consumoPct(km, veiculo) + RESERVA_DESTINO_PCT - veiculo.nivelBateriaPct
  if (falta <= 0) return 0
  return Math.ceil(falta / (CARGA_MAXIMA_VIAGEM_PCT - RESERVA_DESTINO_PCT))
}

const serveDeParada = (p: PontoRecarga, veiculo: VeiculoInformado) =>
  p.situacao !== 'MANUTENCAO' && p.conectores.some((c) => veiculo.conectores.includes(c.tipo))

/** Resto da viagem estimado a partir de um lugar: minutos até o destino e quantas paradas ainda. */
export interface Resto {
  minutos: number
  paradas: number
}

/**
 * Rede de postos para estimar o resto da viagem (Dijkstra a partir do destino).
 * Custo de cada parada: fila informada + tempo fixo + recarga da energia do trecho seguinte,
 * na potência que o carro usa ali. Trechos estimados em linha reta × FATOR_ESTRADA.
 */
export interface RedeViagem {
  /**
   * Menor resto da viagem saindo de `desde` com `nivelSaidaPct`, parando em pelo menos um posto
   * da rede. Nulo quando não há caminho.
   */
  restoPelaRede(desde: Coordenada, nivelSaidaPct: number): Resto | null
}

export function montarRede(pontos: PontoRecarga[], destino: Coordenada, veiculo: VeiculoInformado): RedeViagem {
  const nos = pontos
    .filter((p) => serveDeParada(p, veiculo))
    .map((p) => {
      const potencia = Math.max(
        ...p.conectores.filter((c) => veiculo.conectores.includes(c.tipo)).map((c) => potenciaEfetivaKW(c, veiculo)),
      )
      return { p, potencia, fixo: esperaInformada(p).minutos + TEMPO_POR_PARADA_MIN }
    })
    .filter((n) => n.potencia > 0)
  const recargaMin = (i: number, pct: number) =>
    ((pct / 100) * veiculo.capacidadeBateriaKWh * 60) / nos[i].potencia

  // custo[i]: parar no posto i (fila, recarga) e seguir dali até o destino pelo melhor caminho.
  const custo = nos.map(() => Number.POSITIVE_INFINITY)
  const paradas = nos.map(() => 0)
  const pronto = nos.map(() => false)

  nos.forEach((n, i) => {
    const t = estimarTrecho(n.p.localizacao, destino)
    const precisa = consumoPct(t.distanciaKm, veiculo) + RESERVA_DESTINO_PCT
    if (precisa <= CARGA_MAXIMA_VIAGEM_PCT) {
      custo[i] = n.fixo + recargaMin(i, precisa) + t.duracaoMin
      paradas[i] = 1
    }
  })

  for (;;) {
    let j = -1
    for (let k = 0; k < nos.length; k++) if (!pronto[k] && custo[k] < (j < 0 ? Infinity : custo[j])) j = k
    if (j < 0) break
    pronto[j] = true
    for (let i = 0; i < nos.length; i++) {
      if (pronto[i]) continue
      const t = estimarTrecho(nos[i].p.localizacao, nos[j].p.localizacao)
      const precisa = consumoPct(t.distanciaKm, veiculo) + MARGEM_PARADA_PCT
      if (precisa > CARGA_MAXIMA_VIAGEM_PCT) continue
      const c = nos[i].fixo + recargaMin(i, precisa) + t.duracaoMin + custo[j]
      if (c < custo[i]) {
        custo[i] = c
        paradas[i] = paradas[j] + 1
      }
    }
  }

  return {
    restoPelaRede(desde, nivelSaidaPct) {
      let melhor: Resto | null = null
      for (let i = 0; i < nos.length; i++) {
        if (!Number.isFinite(custo[i])) continue
        const t = estimarTrecho(desde, nos[i].p.localizacao)
        // O próprio lugar de partida não conta como próxima parada.
        if (t.distanciaKm < 1) continue
        if (nivelAoChegar(nivelSaidaPct, t.distanciaKm, veiculo) < MARGEM_PARADA_PCT) continue
        const minutos = t.duracaoMin + custo[i]
        if (!melhor || minutos < melhor.minutos) melhor = { minutos, paradas: paradas[i] }
      }
      return melhor
    },
  }
}

/**
 * Postos candidatos à próxima parada: compatíveis, fora de manutenção e alcançáveis com a bateria
 * atual (linha reta). Ordenados pela estimativa da viagem inteira; os que não levam ao destino
 * saem. Só os primeiros seguem para o serviço de rotas.
 */
export function postosNoCaminho(
  pontos: PontoRecarga[],
  origem: Coordenada,
  destino: Coordenada,
  veiculo: VeiculoInformado,
  rede: RedeViagem,
  agora: Date,
): PontoRecarga[] {
  const alcanceKm = alcanceLinhaRetaKm(veiculo)
  return pontos
    .filter((p) => serveDeParada(p, veiculo) && distanciaKm(origem, p.localizacao) <= alcanceKm)
    .map((p) => {
      const a = avaliarParada(p, veiculo, estimarTrecho(origem, p.localizacao), estimarTrecho(p.localizacao, destino), rede, agora)
      return { p, valido: a.motivo === null, tempo: a.item.viagem?.tempoViagemMin ?? Infinity }
    })
    .filter((c) => c.valido)
    .sort((a, b) => a.tempo - b.tempo)
    .slice(0, MAX_POSTOS_NO_CAMINHO)
    .map(({ p }) => p)
}

/**
 * Avalia um posto como próxima parada: chegar até ele (RN03 a RN05 valem como sempre), esperar,
 * carregar e seguir. Se dali o destino fica ao alcance, carrega só o necessário para chegar com
 * reserva. Se não, carrega até CARGA_MAXIMA_VIAGEM_PCT e o resto vem da rede; sem caminho pela
 * rede, o posto não serve (beco sem saída).
 */
export function avaliarParada(
  ponto: PontoRecarga,
  veiculo: VeiculoInformado,
  atePosto: Rota,
  ateDestino: Rota,
  rede: RedeViagem,
  agora: Date,
): Avaliacao {
  const chegadaNoPosto = nivelAoChegar(veiculo.nivelBateriaPct, atePosto.distanciaKm, veiculo)
  const necessaria = consumoPct(ateDestino.distanciaKm, veiculo) + RESERVA_DESTINO_PCT
  const direto = necessaria <= CARGA_MAXIMA_VIAGEM_PCT
  // Carrega só o que falta para o destino (arredondado para cima), sem passar do máximo.
  const cargaAte = direto ? Math.max(Math.ceil(necessaria), Math.ceil(chegadaNoPosto)) : CARGA_MAXIMA_VIAGEM_PCT
  const avaliacao = avaliarPonto(ponto, veiculo, atePosto, esperaInformada(ponto), cargaAte, agora)
  const resto: Resto | null = direto
    ? { minutos: ateDestino.duracaoMin, paradas: 0 }
    : rede.restoPelaRede(ponto.localizacao, cargaAte)

  const viagem: TrechoViagem = {
    cargaAtePct: cargaAte,
    distanciaAteDestinoKm: Math.round(ateDestino.distanciaKm * 10) / 10,
    tempoAteDestinoMin: Math.round(ateDestino.duracaoMin),
    nivelChegadaDestinoPct: direto ? Math.max(0, Math.round(nivelAoChegar(cargaAte, ateDestino.distanciaKm, veiculo))) : null,
    paradasExtras: resto?.paradas ?? 0,
    tempoViagemMin: avaliacao.item.tempoTotalMin + Math.round(resto?.minutos ?? 0),
  }
  // Não serve como parada: sem caminho até o destino a partir dali (beco sem saída), ou sem nada a
  // carregar (o carro já chega com a carga indicada: o caso de quem está num posto e vai seguir).
  const motivo = avaliacao.motivo ?? (resto && chegadaNoPosto < cargaAte ? null : 'FORA_DE_ALCANCE')
  return { motivo, item: { ...avaliacao.item, valido: motivo === null, motivoInvalidez: motivo, viagem } }
}

/** "Carregar mesmo assim": desvio máximo, em minutos ao volante, em relação a ir direto ao destino. */
export const DESVIO_MAXIMO_MIN = 15
/** Pré-filtro do desvio em linha reta, antes das rotas: folga larga para não perder posto bom. */
export const DESVIO_MAXIMO_KM = 12

/**
 * "Carregar mesmo assim" (a bateria chega, mas o motorista quer carregar): postos compatíveis,
 * alcançáveis e perto do caminho até o destino, do menor desvio para o maior.
 */
export function postosPertoDoCaminho(
  pontos: PontoRecarga[],
  origem: Coordenada,
  destino: Coordenada,
  veiculo: VeiculoInformado,
): PontoRecarga[] {
  const direta = distanciaKm(origem, destino)
  const alcanceKm = alcanceLinhaRetaKm(veiculo)
  return pontos
    .filter((p) => serveDeParada(p, veiculo) && distanciaKm(origem, p.localizacao) <= alcanceKm)
    .map((p) => ({ p, desvio: distanciaKm(origem, p.localizacao) + distanciaKm(p.localizacao, destino) - direta }))
    .filter((c) => c.desvio <= DESVIO_MAXIMO_KM)
    .sort((a, b) => a.desvio - b.desvio)
    .slice(0, MAX_POSTOS_NO_CAMINHO)
    .map(({ p }) => p)
}

/**
 * Avalia um posto como parada opcional: carrega até o nível pedido e segue para o destino.
 * O tempo que vale é o da viagem inteira (até o posto + fila + recarga + do posto ao destino);
 * posto com mais de DESVIO_MAXIMO_MIN de desvio ao volante não serve.
 */
export function avaliarParadaOpcional(
  ponto: PontoRecarga,
  veiculo: VeiculoInformado,
  atePosto: Rota,
  ateDestino: Rota,
  direta: Rota,
  nivelAlvoPct: number,
  agora: Date,
): Avaliacao {
  const avaliacao = avaliarPonto(ponto, veiculo, atePosto, esperaInformada(ponto), nivelAlvoPct, agora)
  const desvioMin = atePosto.duracaoMin + ateDestino.duracaoMin - direta.duracaoMin
  const chegada = nivelAoChegar(nivelAlvoPct, ateDestino.distanciaKm, veiculo)
  const viagem: TrechoViagem = {
    cargaAtePct: nivelAlvoPct,
    distanciaAteDestinoKm: Math.round(ateDestino.distanciaKm * 10) / 10,
    tempoAteDestinoMin: Math.round(ateDestino.duracaoMin),
    nivelChegadaDestinoPct: Math.max(0, Math.round(chegada)),
    paradasExtras: 0,
    tempoViagemMin: avaliacao.item.tempoTotalMin + Math.round(ateDestino.duracaoMin),
  }
  const motivo =
    avaliacao.motivo ?? (desvioMin > DESVIO_MAXIMO_MIN || chegada < RESERVA_DESTINO_PCT ? 'FORA_DE_ALCANCE' : null)
  return { motivo, item: { ...avaliacao.item, valido: motivo === null, motivoInvalidez: motivo, viagem } }
}

/** Desvio máximo de uma parada da viagem: km a mais que ir direto ao destino. */
export const DESVIO_MAXIMO_PARADA_KM = 15

/** Quilômetros a mais por parar no posto, em relação a ir direto ao destino. */
export function desvioKm(item: ItemRecomendacao, direta: Rota): number {
  return item.distanciaKm + (item.viagem?.distanciaAteDestinoKm ?? 0) - direta.distanciaKm
}

/**
 * Tira as paradas fora de mão: mais de DESVIO_MAXIMO_PARADA_KM além de ir direto. Sem esse limite,
 * um posto sem fila 20 km para trás empata com um no caminho que tem fila, e a fila muda até o
 * motorista chegar; a estrada, não. (Em km, e não em minutos: a estimativa sem serviço de rotas
 * cobra velocidade de cidade no começo de cada trecho, e dividir a viagem em dois pareceria desvio.)
 * Se nenhuma parada fica no caminho (bateria quase no fim), vale a lista inteira: melhor um desvio
 * do que ficar sem parada.
 */
export function semDesvioGrande(itens: ItemRecomendacao[], direta: Rota): ItemRecomendacao[] {
  const noCaminho = itens.filter((i) => desvioKm(i, direta) <= DESVIO_MAXIMO_PARADA_KM)
  return noCaminho.length > 0 ? noCaminho : itens
}

/**
 * Ordena as paradas pelo menor tempo da viagem inteira (até o destino).
 * Em empate (diferença de até LIMIAR_EMPATE_MIN), vence o dado mais recente (RN07).
 */
export function ranquearParadas(itens: ItemRecomendacao[]): ItemRecomendacao[] {
  const tempo = (i: ItemRecomendacao) => i.viagem?.tempoViagemMin ?? i.tempoTotalMin
  const recencia = (i: ItemRecomendacao) => i.atualizadoHaMin ?? Number.POSITIVE_INFINITY
  const ordenados = [...itens].sort((a, b) => tempo(a) - tempo(b))
  for (let i = 0; i < ordenados.length - 1; i++) {
    const a = ordenados[i]
    const b = ordenados[i + 1]
    if (tempo(b) - tempo(a) <= LIMIAR_EMPATE_MIN && recencia(b) < recencia(a)) {
      ordenados[i] = b
      ordenados[i + 1] = a
    }
  }
  return ordenados.map((item, indice) => ({ ...item, posicao: indice + 1 }))
}
