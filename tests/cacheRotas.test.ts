import { pino } from 'pino'
import { describe, expect, it } from 'vitest'
import type { ServicoRotas } from '../src/application/portas.js'
import { comCache } from '../src/infrastructure/rotas/cacheRotas.js'
import { criarRotasEstimadas } from '../src/infrastructure/rotas/rotasEstimadas.js'
import { criarApiDeTeste, esperar, pedidoRecomendacao } from './ajuda.js'

const log = pino({ level: 'silent' })
const origem = { lat: -8.0985, lng: -34.8905 }
const postos = [
  { lat: -8.1196, lng: -34.8963 },
  { lat: -8.0905, lng: -34.884 },
]

/** Serviço de rotas que demora `ms` para responder, como o OpenRouteService visto daqui. */
function servicoLento(ms: number) {
  const estimadas = criarRotasEstimadas()
  const chamadas = { matriz: 0, rota: 0 }
  const servico: ServicoRotas = {
    fonte: 'SERVICO_ROTAS',
    async calcularMatriz(o, d, sinal) {
      chamadas.matriz++
      await esperar(ms)
      sinal.throwIfAborted()
      return estimadas.calcularMatriz(o, d, sinal)
    },
    async calcularRota(o, d, sinal) {
      chamadas.rota++
      await esperar(ms)
      sinal.throwIfAborted()
      return { ...(await estimadas.calcularRota(o, d, sinal)), fonte: 'SERVICO_ROTAS' }
    },
  }
  return { servico, chamadas }
}

describe('cache do serviço de rotas', () => {
  it('quem pediu desiste, mas o pedido termina em segundo plano e o próximo sai na hora', async () => {
    const { servico, chamadas } = servicoLento(150)
    const rotas = comCache(servico, log)

    await expect(rotas.calcularMatriz(origem, postos, AbortSignal.timeout(20))).rejects.toThrow()
    await esperar(250)

    const inicio = Date.now()
    const resultado = await rotas.calcularMatriz(origem, postos, AbortSignal.timeout(20))
    expect(Date.now() - inicio).toBeLessThan(20)
    expect(resultado).toHaveLength(2)
    expect(chamadas.matriz).toBe(1)
  })

  it('pede só os postos que ainda não estão guardados', async () => {
    const { servico, chamadas } = servicoLento(10)
    const rotas = comCache(servico, log)
    const aqui = { lat: -8.0982, lng: -34.8902 }
    await rotas.calcularMatriz(aqui, [postos[0]], AbortSignal.timeout(1000))
    const resultado = await rotas.calcularMatriz(aqui, postos, AbortSignal.timeout(1000))
    expect(resultado).toHaveLength(2)
    expect(chamadas.matriz).toBe(2)
    // Mesmo quarteirão (diferença de ~20 m): aproveita o cálculo.
    await rotas.calcularMatriz({ lat: -8.0984, lng: -34.8903 }, postos, AbortSignal.timeout(1000))
    expect(chamadas.matriz).toBe(2)
  })

  it('pedidos iguais ao mesmo tempo viram uma chamada só', async () => {
    const { servico, chamadas } = servicoLento(50)
    const rotas = comCache(servico, log)
    await Promise.all([
      rotas.calcularRota(origem, postos[0], AbortSignal.timeout(1000)),
      rotas.calcularRota(origem, postos[0], AbortSignal.timeout(1000)),
    ])
    await rotas.calcularRota(origem, postos[0], AbortSignal.timeout(1000))
    expect(chamadas.rota).toBe(1)
  })

  it('erro no serviço não fica guardado', async () => {
    let falhar = true
    const servico: ServicoRotas = {
      ...criarRotasEstimadas(),
      fonte: 'SERVICO_ROTAS',
      async calcularMatriz(o, d, s) {
        if (falhar) throw new Error('fora do ar')
        return criarRotasEstimadas().calcularMatriz(o, d, s)
      },
    }
    const rotas = comCache(servico, log)
    await expect(rotas.calcularMatriz(origem, postos, AbortSignal.timeout(1000))).rejects.toThrow('fora do ar')
    falhar = false
    await expect(rotas.calcularMatriz(origem, postos, AbortSignal.timeout(1000))).resolves.toHaveLength(2)
  })
})

describe('POST /rotas/preparar', () => {
  it('adianta os tempos de viagem: a recomendação seguinte sai com as rotas reais, mesmo com o serviço lento', async () => {
    const { servico } = servicoLento(1500)
    const t = await criarApiDeTeste({ rotas: comCache(servico, log) })
    try {
      const pedido = pedidoRecomendacao()
      const r = await t.api.post('/api/v1/rotas/preparar').send({ origem: pedido.origem })
      expect(r.status).toBe(202)

      await esperar(1800)
      const inicio = Date.now()
      const rec = await t.api.post('/api/v1/recomendacoes').send(pedido)
      expect(Date.now() - inicio).toBeLessThan(1200)
      expect(rec.body.fonteDeslocamento).toBe('SERVICO_ROTAS')
      expect(rec.body.avisos).not.toContain('DESLOCAMENTO_ESTIMADO')
    } finally {
      await t.fechar()
    }
  })

  it('origem inválida: 400', async () => {
    const t = await criarApiDeTeste()
    try {
      expect((await t.api.post('/api/v1/rotas/preparar').send({ origem: { lat: 200, lng: 0 } })).status).toBe(400)
    } finally {
      await t.fechar()
    }
  })
})
