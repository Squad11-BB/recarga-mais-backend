import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Coordenada, PontoRecarga, Recomendacao, TipoConector, VeiculoInformado } from '../src/domain/contratos.js'
import { distanciaKm } from '../src/domain/geo.js'
import {
  CARGA_MAXIMA_VIAGEM_PCT,
  DESVIO_MAXIMO_MIN,
  RESERVA_DESTINO_PCT,
  type RedeViagem,
  avaliarParada,
  avaliarParadaOpcional,
  montarRede,
  postosNoCaminho,
  postosPertoDoCaminho,
  semDesvioGrande,
} from '../src/domain/viagem.js'
import { criarApiDeTeste } from './ajuda.js'

type Api = Awaited<ReturnType<typeof criarApiDeTeste>>

const PINA: Coordenada = { lat: -8.0985, lng: -34.8905 }
const BOA_VIAGEM: Coordenada = { lat: -8.1192, lng: -34.9013 }
const SALVADOR: Coordenada = { lat: -12.9714, lng: -38.5014 }
const SAO_LUIS: Coordenada = { lat: -2.5297, lng: -44.3028 }
const CANDEIAS: Coordenada = { lat: -8.2045, lng: -34.92 }
const DONA_LINDU: Coordenada = { lat: -8.1414, lng: -34.9038 }

const DOLPHIN: VeiculoInformado = {
  modeloId: 'byd-dolphin',
  capacidadeBateriaKWh: 44.9,
  consumoKWhPorKm: 0.146,
  potenciaMaxACkW: 7,
  potenciaMaxDCkW: 60,
  conectores: ['CCS2', 'TIPO2'],
  nivelBateriaPct: 35,
}
const LEAF: VeiculoInformado = {
  modeloId: 'nissan-leaf',
  capacidadeBateriaKWh: 40,
  consumoKWhPorKm: 0.17,
  potenciaMaxACkW: 6.6,
  potenciaMaxDCkW: 50,
  conectores: ['CHADEMO', 'TIPO2'],
  nivelBateriaPct: 90,
}

function pedido(origem: Coordenada, destino: Coordenada, veiculo: VeiculoInformado, nome = 'Destino') {
  return { origem, veiculo, nivelAlvoPct: 80, raioBuscaKm: 25, destino: { nome, localizacao: destino } }
}

describe('modo viagem: segue direto ou para no caminho', () => {
  let t: Api
  beforeAll(async () => {
    t = await criarApiDeTeste()
  })
  afterAll(() => t.fechar())

  const recomendar = async (corpo: ReturnType<typeof pedido>) => {
    const r = await t.api.post('/api/v1/recomendacoes').send(corpo)
    expect(r.status).toBe(200)
    return r.body as Recomendacao
  }

  it('com autonomia, segue direto: sem paradas e com a bateria na chegada', async () => {
    const rec = await recomendar(pedido(PINA, BOA_VIAGEM, DOLPHIN, 'Boa Viagem'))
    expect(rec.viagem).toMatchObject({ destino: 'Boa Viagem', chegaSemParar: true, paradasEstimadas: 0 })
    expect(rec.viagem!.nivelChegadaPct).toBeGreaterThanOrEqual(RESERVA_DESTINO_PCT)
    expect(rec.viagem!.nivelChegadaPct).toBeLessThanOrEqual(35)
    expect(rec.itens).toEqual([])
    expect(rec.motivoSemPontos).toBeNull()
  })

  it('sem autonomia, indica paradas no caminho, pela viagem mais curta', async () => {
    const rec = await recomendar(pedido(PINA, SALVADOR, DOLPHIN, 'Salvador'))
    expect(rec.viagem!.chegaSemParar).toBe(false)
    expect(rec.viagem!.paradasEstimadas).toBeGreaterThanOrEqual(2)
    expect(rec.itens.length).toBeGreaterThan(0)
    expect(rec.criterio).toBe('TEMPO_TOTAL')

    const total = distanciaKm(PINA, SALVADOR)
    for (const [i, item] of rec.itens.entries()) {
      expect(item.posicao).toBe(i + 1)
      expect(item.nivelChegadaPct).toBeGreaterThanOrEqual(5)
      // As 3 opções da tela ficam no caminho (um posto logo ali ao lado da origem pode).
      if (i < 3) expect(distanciaKm(item.ponto.localizacao, SALVADOR)).toBeLessThan(total + 15)
      expect(item.viagem!.cargaAtePct).toBeLessThanOrEqual(CARGA_MAXIMA_VIAGEM_PCT)
      expect(item.viagem!.tempoViagemMin).toBeGreaterThan(item.tempoTotalMin + item.viagem!.tempoAteDestinoMin - 1)
      if (i > 0) expect(item.viagem!.tempoViagemMin).toBeGreaterThanOrEqual(rec.itens[i - 1].viagem!.tempoViagemMin - 2)
    }
  })

  it('com a bateria quase vazia e destino longe: nenhum posto no caminho ao alcance', async () => {
    const rec = await recomendar(pedido(PINA, SALVADOR, { ...DOLPHIN, nivelBateriaPct: 2 }))
    expect(rec.itens).toEqual([])
    expect(rec.motivoSemPontos).toBe('NENHUM_NO_CAMINHO')
  })

  it('carregar mesmo assim: só postos no caminho, pelo menor tempo até o destino', async () => {
    const corpo = { ...pedido(CANDEIAS, DONA_LINDU, DOLPHIN, 'Parque Dona Lindu'), carregarMesmoAssim: true }
    const rec = await recomendar(corpo)
    expect(rec.viagem!.chegaSemParar).toBe(true)
    expect(rec.itens.length).toBeGreaterThan(0)
    expect(rec.motivoSemPontos).toBeNull()
    const direta = rec.viagem!.duracaoMin
    for (const [i, item] of rec.itens.entries()) {
      // O Cabo de Santo Agostinho fica para o outro lado: não pode aparecer.
      expect(item.ponto.nome).not.toMatch(/Cabo/)
      expect(item.viagem!.cargaAtePct).toBe(80)
      expect(item.viagem!.nivelChegadaDestinoPct).toBeGreaterThanOrEqual(RESERVA_DESTINO_PCT)
      expect(item.tempoDeslocamentoMin + item.viagem!.tempoAteDestinoMin - direta).toBeLessThanOrEqual(DESVIO_MAXIMO_MIN + 1)
      if (i > 0) expect(item.viagem!.tempoViagemMin).toBeGreaterThanOrEqual(rec.itens[i - 1].viagem!.tempoViagemMin - 2)
    }
  })

  // Faz o que o app faz: vai até a parada indicada, carrega até o nível indicado e pede de novo.
  async function viajar(origem: Coordenada, destino: Coordenada, veiculo: VeiculoInformado) {
    let aqui = origem
    let nivel = veiculo.nivelBateriaPct
    const paradas: string[] = []
    for (let passo = 0; passo < 20; passo++) {
      const rec = await recomendar(pedido(aqui, destino, { ...veiculo, nivelBateriaPct: nivel }))
      if (rec.viagem!.chegaSemParar) return { paradas, chegada: rec.viagem!.nivelChegadaPct }
      const parada = rec.itens[0]
      expect(parada, `sem parada depois de ${paradas.join(' → ')}`).toBeDefined()
      expect(parada.nivelChegadaPct).toBeGreaterThanOrEqual(5)
      paradas.push(parada.ponto.nome)
      aqui = parada.ponto.localizacao
      nivel = parada.viagem!.cargaAtePct
    }
    throw new Error(`Não chegou: ${paradas.join(' → ')}`)
  }

  it.each([
    ['Recife → Salvador (CCS2)', SALVADOR, DOLPHIN],
    ['Recife → São Luís (CCS2)', SAO_LUIS, DOLPHIN],
    ['Recife → São Luís (CHAdeMO)', SAO_LUIS, LEAF],
  ] as const)('%s: chega, uma parada por vez', async (_nome, destino, veiculo) => {
    const { paradas, chegada } = await viajar(PINA, destino, veiculo)
    expect(paradas.length).toBeGreaterThan(1)
    expect(new Set(paradas).size).toBe(paradas.length)
    expect(chegada).toBeGreaterThanOrEqual(RESERVA_DESTINO_PCT)
  })
})

describe('regras da parada', () => {
  const posto = (id: string, lat: number, lng: number, tipo: TipoConector = 'CCS2'): PontoRecarga => ({
    id,
    nome: id,
    endereco: '',
    localizacao: { lat, lng },
    conectores: [{ id: `${id}-c`, tipo, potenciaKW: 60, correnteDC: true }],
    situacao: 'LIVRE',
    veiculosNaFila: 0,
    tempoMedioRecargaMin: 30,
    atualizadoEm: new Date().toISOString(),
  })

  const semRede: RedeViagem = { restoPelaRede: () => null }
  const redeFixa: RedeViagem = { restoPelaRede: () => ({ minutos: 300, paradas: 2 }) }

  it('carrega só o necessário para chegar ao destino com reserva', () => {
    const a = avaliarParada(posto('p', 0, 0), DOLPHIN, { distanciaKm: 50, duracaoMin: 40 }, { distanciaKm: 100, duracaoMin: 80 }, semRede, new Date())
    // 100 km gastam ~32,5% do Dolphin; mais 15% de reserva: carrega até 48%.
    expect(a.motivo).toBeNull()
    expect(a.item.viagem!.cargaAtePct).toBe(48)
    expect(a.item.viagem!.paradasExtras).toBe(0)
    expect(a.item.viagem!.nivelChegadaDestinoPct).toBe(15)
    expect(a.item.viagem!.tempoViagemMin).toBe(a.item.tempoTotalMin + 80)
  })

  it('se nem 80% chega, carrega 80% e o resto da viagem vem da rede', () => {
    const a = avaliarParada(posto('p', 0, 0), DOLPHIN, { distanciaKm: 20, duracaoMin: 15 }, { distanciaKm: 600, duracaoMin: 480 }, redeFixa, new Date())
    expect(a.motivo).toBeNull()
    expect(a.item.viagem!.cargaAtePct).toBe(CARGA_MAXIMA_VIAGEM_PCT)
    expect(a.item.viagem!.paradasExtras).toBe(2)
    expect(a.item.viagem!.nivelChegadaDestinoPct).toBeNull()
    expect(a.item.viagem!.tempoViagemMin).toBe(a.item.tempoTotalMin + 300)
  })

  it('já no posto com a carga indicada: não é parada (o motorista segue)', () => {
    const a = avaliarParada(posto('p', 0, 0), { ...DOLPHIN, nivelBateriaPct: 80 }, { distanciaKm: 0, duracaoMin: 0 }, { distanciaKm: 600, duracaoMin: 480 }, redeFixa, new Date())
    expect(a.motivo).toBe('FORA_DE_ALCANCE')
  })

  it('beco sem saída: se dali não há como seguir, o posto não serve de parada', () => {
    const a = avaliarParada(posto('p', 0, 0), DOLPHIN, { distanciaKm: 20, duracaoMin: 15 }, { distanciaKm: 600, duracaoMin: 480 }, semRede, new Date())
    expect(a.motivo).toBe('FORA_DE_ALCANCE')
  })

  // Linha reta de oeste a leste no equador: 1 grau ≈ 111 km.
  const origem = { lat: 0, lng: 0 }
  const destino = { lat: 0, lng: 4 }
  const corredor = [posto('km111', 0, 1), posto('km222', 0, 2), posto('km333', 0, 3)]

  it('a rede encontra o caminho pelos postos até o destino', () => {
    const rede = montarRede(corredor, destino, DOLPHIN)
    // Saindo da origem com 70%, a próxima parada possível é a do km 111; dali faltam mais duas.
    expect(rede.restoPelaRede(origem, 70)?.paradas).toBe(3)
    // Sem o posto do meio, os trechos ficam longos demais para o Dolphin.
    expect(montarRede([corredor[0], corredor[2]], destino, DOLPHIN).restoPelaRede(origem, 70)).toBeNull()
  })

  it('carregar mesmo assim: desvio grande não serve; no caminho, carrega até o alvo', () => {
    const direta = { distanciaKm: 10, duracaoMin: 20 }
    const noCaminho = avaliarParadaOpcional(posto('p', 0, 0), DOLPHIN, { distanciaKm: 5, duracaoMin: 10 }, { distanciaKm: 6, duracaoMin: 12 }, direta, 80, new Date())
    expect(noCaminho.motivo).toBeNull()
    expect(noCaminho.item.viagem).toMatchObject({ cargaAtePct: 80, paradasExtras: 0 })
    expect(noCaminho.item.viagem!.tempoViagemMin).toBe(noCaminho.item.tempoTotalMin + 12)
    // 25 + 25 min contra 20 direto: 30 min de desvio.
    const foraDeMao = avaliarParadaOpcional(posto('p', 0, 0), DOLPHIN, { distanciaKm: 15, duracaoMin: 25 }, { distanciaKm: 20, duracaoMin: 25 }, direta, 80, new Date())
    expect(foraDeMao.motivo).toBe('FORA_DE_ALCANCE')
  })

  it('carregar mesmo assim: candidatos perto da linha até o destino', () => {
    const pontos = [posto('meio', 0, 0.05), posto('atras', 0, -0.3), posto('longe-do-lado', 0.3, 0.05)]
    const ids = postosPertoDoCaminho(pontos, { lat: 0, lng: 0 }, { lat: 0, lng: 0.1 }, DOLPHIN).map((p) => p.id)
    expect(ids).toEqual(['meio'])
  })

  it('parada fora de mão sai da lista, mesmo sem fila (Candeias → João Pessoa, números da produção)', () => {
    const parada = (id: string, ateKm: number, restoKm: number, total: number) =>
      ({ ponto: { id }, distanciaKm: ateKm, viagem: { distanciaAteDestinoKm: restoKm, tempoViagemMin: total } }) as unknown as Parameters<typeof semDesvioGrande>[0][number]
    const direta = { distanciaKm: 140.2, duracaoMin: 142 }
    const itens = [parada('afogados', 14.4, 127.3, 190), parada('cabo', 20.3, 153.3, 194), parada('porto-de-galinhas', 52.3, 180.3, 250)]
    expect(semDesvioGrande(itens, direta).map((i) => i.ponto.id)).toEqual(['afogados'])
    // Nenhuma no caminho: melhor um desvio do que ficar sem parada.
    expect(semDesvioGrande(itens.slice(1), direta)).toHaveLength(2)
  })

  it('candidatas: compatíveis, alcançáveis e que levam ao destino', () => {
    const pontos = [
      ...corredor,
      posto('sem-saida', -1.3, -0.5),
      posto('incompativel', 0, 0.8, 'GBT'),
      { ...posto('manutencao', 0, 0.9), situacao: 'MANUTENCAO' as const },
    ]
    const veiculo = { ...DOLPHIN, nivelBateriaPct: 70 }
    const ids = postosNoCaminho(pontos, origem, destino, veiculo, montarRede(pontos, destino, veiculo), new Date()).map((p) => p.id)
    // km222 e km333 ficam fora do alcance com 70%; sem-saida não leva a lugar nenhum.
    expect(ids).toEqual(['km111'])
  })
})
