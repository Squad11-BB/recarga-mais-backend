import type { Logger } from 'pino'
import type {
  AvisoRecomendacao,
  Coordenada,
  ItemRecomendacao,
  PlanoViagem,
  Recomendacao,
  RotaDetalhada,
  SolicitacaoRecomendacao,
} from '../domain/contratos.js'
import { type Rota, avaliarPonto, esperaInformada, numerar, ranquearPorTempo } from '../domain/regras.js'
import {
  RESERVA_DESTINO_PCT,
  areaDaViagem,
  avaliarParada,
  avaliarParadaOpcional,
  estimarTrecho,
  montarRede,
  nivelAoChegar,
  paradasEstimadas,
  postosNoCaminho,
  postosPertoDoCaminho,
  ranquearParadas,
  semDesvioGrande,
} from '../domain/viagem.js'
import type { RepositorioPontos, RepositorioRecomendacoes } from '../infrastructure/banco/repositorios.js'
import type { AvaliadorAdequacao, ServicoRotas } from './portas.js'
import { comTempoLimite } from './tempoLimite.js'

export const LIMITES = {
  /** Busca de rotas (RNF01 / seção 4 do documento). */
  ROTAS_MS: 1200,
  /**
   * Rota detalhada para navegar: não entra na conta dos 2 s da recomendação, e o serviço
   * gratuito leva de 1 a 2 s para responder daqui.
   */
  ROTA_DETALHADA_MS: 4000,
  /** Raio usado para adiantar os tempos de viagem (o mesmo que o app usa por padrão). */
  RAIO_PREPARO_KM: 25,
  /** IA de adequação: rápida por natureza; acima disso, vale o menor tempo total. */
  ADEQUACAO_MS: 300,
  /** Quantos postos, no máximo, vão para o serviço de rotas (custo e latência). */
  MAX_CANDIDATOS: 25,
}

interface Dependencias {
  pontos: RepositorioPontos
  recomendacoes: RepositorioRecomendacoes
  rotas: ServicoRotas
  /** Usado quando o serviço de rotas falha ou demora. */
  rotasReserva: ServicoRotas
  adequacao: AvaliadorAdequacao
  log: Logger
}

/**
 * Motor de recomendação: regras primeiro, depois a IA.
 * 1. Busca os postos no raio.
 * 2. Pede as rotas de uma vez (até 1,2 s; se passar, usa a distância aproximada e avisa).
 * 3. Calcula deslocamento + espera + recarga e tira incompatíveis, em manutenção e fora de alcance.
 * 4. A IA escolhe, entre os que sobraram, o mais adequado ao veículo. Se falhar, vale o menor tempo total.
 *
 * Com destino (modo viagem): se a bateria chega ao destino com reserva, o motorista segue direto.
 * Se não chega, as opções são as paradas no caminho, pelo menor tempo da viagem inteira.
 * Se chega, mas o motorista quer carregar mesmo assim, as opções são os postos perto do caminho
 * (até 15 min de desvio), também pelo menor tempo até o destino.
 */
export function criarMotorRecomendacao(dep: Dependencias) {
  async function obterRotas(origem: Coordenada, destinos: Coordenada[], sinal?: AbortSignal) {
    if (dep.rotas === dep.rotasReserva) {
      return { rotas: await dep.rotasReserva.calcularMatriz(origem, destinos, new AbortController().signal), fonte: dep.rotasReserva.fonte, falhou: false }
    }
    try {
      const rotas = await comTempoLimite((s) => dep.rotas.calcularMatriz(origem, destinos, s), LIMITES.ROTAS_MS, sinal)
      return { rotas, fonte: dep.rotas.fonte, falhou: false }
    } catch (erro) {
      dep.log.warn({ err: erro }, 'Serviço de rotas falhou ou demorou; usando distância aproximada')
      const rotas = await dep.rotasReserva.calcularMatriz(origem, destinos, new AbortController().signal)
      return { rotas, fonte: dep.rotasReserva.fonte, falhou: true }
    }
  }

  /**
   * Distâncias numa viagem longa. Sem o serviço de rotas, a estimativa é a de estrada
   * (a reserva de rotas usa velocidade de cidade, que daria horas a mais).
   */
  async function obterTrechos(origem: Coordenada, destinos: Coordenada[], sinal?: AbortSignal) {
    if (destinos.length === 0) return { rotas: [] as Rota[], falhou: false, fonte: dep.rotasReserva.fonte }
    const estimadas = () => destinos.map((d) => estimarTrecho(origem, d))
    if (dep.rotas === dep.rotasReserva) return { rotas: estimadas(), falhou: false, fonte: dep.rotasReserva.fonte }
    try {
      const rotas = await comTempoLimite((s) => dep.rotas.calcularMatriz(origem, destinos, s), LIMITES.ROTAS_MS, sinal)
      return { rotas, falhou: false, fonte: dep.rotas.fonte }
    } catch (erro) {
      dep.log.warn({ err: erro }, 'Serviço de rotas falhou ou demorou na viagem; usando distância aproximada')
      return { rotas: estimadas(), falhou: true, fonte: dep.rotasReserva.fonte }
    }
  }

  /** Modo viagem: segue direto se a bateria chega; se não, indica a melhor parada no caminho. */
  async function planejarViagem(
    pedido: SolicitacaoRecomendacao,
    destino: NonNullable<SolicitacaoRecomendacao['destino']>,
    sinal?: AbortSignal,
  ) {
    const agora = new Date()
    const { veiculo, origem } = pedido
    const fim = destino.localizacao

    // Postos entre a origem e o destino: a rede estima o resto da viagem a partir de cada parada
    // (linha reta, sem serviço de rotas) e evita parar onde não dá para seguir.
    const area = areaDaViagem(origem, fim)
    const pontos = await dep.pontos.buscarProximos(area.centro, area.raioKm)
    const rede = montarRede(pontos, fim, veiculo)
    const opcional = Boolean(pedido.carregarMesmoAssim)
    const caminho = opcional
      ? postosPertoDoCaminho(pontos, origem, fim, veiculo)
      : postosNoCaminho(pontos, origem, fim, veiculo, rede, agora)

    // Se pela estimativa a bateria claramente chega, não vale pedir as rotas de volta dos postos.
    const estimativa = estimarTrecho(origem, fim)
    const talvezPare =
      opcional || nivelAoChegar(veiculo.nivelBateriaPct, estimativa.distanciaKm, veiculo) < RESERVA_DESTINO_PCT + 15

    // Duas consultas em paralelo: da origem até o destino e os postos; do destino até os postos
    // (a volta serve como distância do posto ao destino).
    const [ida, volta] = await Promise.all([
      obterTrechos(origem, [fim, ...caminho.map((p) => p.localizacao)], sinal),
      talvezPare ? obterTrechos(fim, caminho.map((p) => p.localizacao), sinal) : Promise.resolve(null),
    ])
    const [rotaViagem, ...atePostos] = ida.rotas as [Rota, ...Rota[]]
    const chegada = nivelAoChegar(veiculo.nivelBateriaPct, rotaViagem.distanciaKm, veiculo)
    const plano: PlanoViagem = {
      destino: destino.nome,
      distanciaKm: Math.round(rotaViagem.distanciaKm * 10) / 10,
      duracaoMin: Math.round(rotaViagem.duracaoMin),
      nivelChegadaPct: Math.max(0, Math.round(chegada)),
      chegaSemParar: chegada >= RESERVA_DESTINO_PCT,
      paradasEstimadas: paradasEstimadas(rotaViagem.distanciaKm, veiculo),
    }
    const falhou = ida.falhou || Boolean(volta?.falhou)
    const fonte = falhou ? dep.rotasReserva.fonte : ida.fonte
    if (plano.chegaSemParar && opcional) {
      const avaliacoes = caminho.map((ponto, i) =>
        avaliarParadaOpcional(ponto, veiculo, atePostos[i], volta?.rotas[i] ?? estimarTrecho(ponto.localizacao, fim), rotaViagem, pedido.nivelAlvoPct, agora),
      )
      const itens = ranquearParadas(avaliacoes.filter((a) => a.motivo === null).map((a) => a.item))
      return { plano, itens, fonte, falhou, motivoSemPontos: itens.length === 0 ? ('NENHUM_PERTO_DO_CAMINHO' as const) : null }
    }
    if (plano.chegaSemParar) {
      return { plano, itens: [], fonte, falhou, motivoSemPontos: null }
    }

    const avaliacoes = caminho.map((ponto, i) =>
      avaliarParada(ponto, veiculo, atePostos[i], volta?.rotas[i] ?? estimarTrecho(ponto.localizacao, fim), rede, agora),
    )
    const validas = avaliacoes.filter((a) => a.motivo === null).map((a) => a.item)
    const itens = ranquearParadas(semDesvioGrande(validas, rotaViagem))
    // Com a melhor parada em mãos, a conta das paradas vem da rede (a de cima ignora onde há postos).
    if (itens[0]?.viagem) plano.paradasEstimadas = 1 + itens[0].viagem.paradasExtras
    return { plano, itens, fonte, falhou, motivoSemPontos: itens.length === 0 ? ('NENHUM_NO_CAMINHO' as const) : null }
  }

  return {
    async recomendar(pedido: SolicitacaoRecomendacao, usuarioId: string | null, sinal?: AbortSignal): Promise<Recomendacao> {
      if (pedido.destino) {
        const r = await planejarViagem(pedido, pedido.destino, sinal)
        const dados = {
          fonteDeslocamento: r.fonte,
          // Na viagem, vale o menor tempo até o destino: a IA de adequação não entra.
          criterio: 'TEMPO_TOTAL' as const,
          avisos: r.falhou ? (['DESLOCAMENTO_ESTIMADO'] as AvisoRecomendacao[]) : [],
          itens: r.itens,
          motivoSemPontos: r.motivoSemPontos,
          viagem: r.plano,
        }
        const { id, geradaEm } = await dep.recomendacoes.salvar(pedido, usuarioId, dados)
        return { id, geradaEm, ...dados }
      }

      const agora = new Date()
      const candidatos = (await dep.pontos.buscarProximos(pedido.origem, pedido.raioBuscaKm)).slice(
        0,
        LIMITES.MAX_CANDIDATOS,
      )

      // Antes de gastar com rotas, tira o que já sabemos que não serve (incompatível ou em manutenção).
      const elegiveis = candidatos.filter(
        (p) => p.situacao !== 'MANUTENCAO' && p.conectores.some((c) => pedido.veiculo.conectores.includes(c.tipo)),
      )

      const { rotas, fonte, falhou } = await obterRotas(
        pedido.origem,
        elegiveis.map((p) => p.localizacao),
        sinal,
      )

      const avaliacoes = elegiveis.map((ponto, i) =>
        avaliarPonto(ponto, pedido.veiculo, rotas[i] as Rota, esperaInformada(ponto), pedido.nivelAlvoPct, agora),
      )
      const aprovados = avaliacoes.filter((a) => a.motivo === null).map((a) => a.item)

      let itens: ItemRecomendacao[]
      let criterio: Recomendacao['criterio'] = 'IA'
      const avisos: AvisoRecomendacao[] = []
      try {
        const ordenados = await comTempoLimite(
          () => dep.adequacao.ranquear(aprovados, pedido.veiculo, pedido.nivelAlvoPct),
          LIMITES.ADEQUACAO_MS,
        )
        // Proteção: a IA só pode reordenar os aprovados, nunca trazer outro posto.
        const idsAprovados = new Set(aprovados.map((i) => i.ponto.id))
        if (ordenados.length !== aprovados.length || ordenados.some((i) => !idsAprovados.has(i.ponto.id))) {
          throw new Error('A IA devolveu postos diferentes dos aprovados pelas regras')
        }
        itens = numerar(ordenados)
      } catch (erro) {
        dep.log.warn({ err: erro }, 'IA de adequação indisponível; ordenando pelo menor tempo total')
        itens = ranquearPorTempo(aprovados)
        criterio = 'TEMPO_TOTAL'
        if (aprovados.length > 0) avisos.push('IA_INDISPONIVEL')
      }
      if (falhou) avisos.push('DESLOCAMENTO_ESTIMADO')

      let motivoSemPontos: Recomendacao['motivoSemPontos'] = null
      if (itens.length === 0) {
        if (candidatos.length === 0) motivoSemPontos = 'NENHUM_PROXIMO'
        else if (avaliacoes.some((a) => a.motivo === 'FORA_DE_ALCANCE')) motivoSemPontos = 'NENHUM_ALCANCAVEL'
        else motivoSemPontos = 'NENHUM_COMPATIVEL'
      }

      const dados = { fonteDeslocamento: fonte, criterio, avisos, itens, motivoSemPontos }
      const { id, geradaEm } = await dep.recomendacoes.salvar(pedido, usuarioId, dados)
      return { id, geradaEm, ...dados }
    },

    /**
     * Adianta os tempos de viagem até os postos próximos, sem esperar a resposta.
     * O app chama enquanto o motorista escolhe o destino; quando ele pedir a recomendação,
     * as rotas reais já estão guardadas e cabem no limite de 1,2 s.
     */
    async prepararRotas(origem: Coordenada): Promise<void> {
      if (dep.rotas === dep.rotasReserva) return
      const pontos = (await dep.pontos.buscarProximos(origem, LIMITES.RAIO_PREPARO_KM))
        .filter((p) => p.situacao !== 'MANUTENCAO')
        .slice(0, LIMITES.MAX_CANDIDATOS)
      if (pontos.length === 0) return
      // O sinal já cancelado faz esta chamada não esperar; o pedido segue em segundo plano (cacheRotas).
      dep.rotas
        .calcularMatriz(origem, pontos.map((p) => p.localizacao), AbortSignal.abort())
        .catch(() => {})
    },

    /** Rota pelas ruas até um posto, para desenhar no mapa (até 4 s; senão, linha reta). */
    async rota(origem: Coordenada, destino: Coordenada, sinal?: AbortSignal): Promise<RotaDetalhada> {
      if (dep.rotas !== dep.rotasReserva) {
        try {
          return await comTempoLimite((s) => dep.rotas.calcularRota(origem, destino, s), LIMITES.ROTA_DETALHADA_MS, sinal)
        } catch (erro) {
          dep.log.warn({ err: erro }, 'Rota detalhada falhou; usando linha reta')
        }
      }
      return dep.rotasReserva.calcularRota(origem, destino, new AbortController().signal)
    },
  }
}

export type MotorRecomendacao = ReturnType<typeof criarMotorRecomendacao>
