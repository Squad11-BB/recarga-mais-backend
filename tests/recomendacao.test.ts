import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ServicoRotas } from '../src/application/portas.js'
import type { ItemRecomendacao, Recomendacao } from '../src/domain/contratos.js'
import { criarRotasEstimadas } from '../src/infrastructure/rotas/rotasEstimadas.js'
import { criarApiDeTeste, esperar, pedidoRecomendacao } from './ajuda.js'

type Api = Awaited<ReturnType<typeof criarApiDeTeste>>

describe('POST /recomendacoes', () => {
  let t: Api
  beforeAll(async () => {
    t = await criarApiDeTeste()
  })
  afterAll(() => t.fechar())

  it('recomenda com a IA de adequação, entre postos aprovados pelas regras', async () => {
    const r = await t.api.post('/api/v1/recomendacoes').send(pedidoRecomendacao())
    expect(r.status).toBe(200)
    const rec = r.body as Recomendacao
    expect(rec.criterio).toBe('IA')
    expect(rec.itens.length).toBeGreaterThan(0)
    expect(rec.avisos).toEqual([])
    rec.itens.forEach((item, i) => {
      expect(item.posicao).toBe(i + 1)
      expect(item.valido).toBe(true)
      expect(item.adequacao?.nota).toBeGreaterThan(0)
      // RN02: o total é a soma das partes.
      expect(item.tempoTotalMin).toBe(item.tempoDeslocamentoMin + item.tempoEsperaMin + item.tempoRecargaMin)
    })
    // Ordenado pela nota (com tolerância de empate de 2 pontos).
    for (let i = 1; i < rec.itens.length; i++) {
      expect(rec.itens[i].adequacao!.nota).toBeLessThanOrEqual(rec.itens[i - 1].adequacao!.nota + 2)
    }
  })

  it('RN03 e RN05: nunca recomenda conector incompatível nem posto em manutenção', async () => {
    const r = await t.api.post('/api/v1/recomendacoes').send(pedidoRecomendacao())
    const nomes = (r.body.itens as ItemRecomendacao[]).map((i) => i.ponto.nome)
    expect(nomes).not.toContain('Eletroposto Madalena') // só GB/T
    expect(nomes).not.toContain('Hub Imbiribeira') // em manutenção
  })

  it('RN04: com bateria quase vazia, explica que nenhum posto é alcançável', async () => {
    const r = await t.api.post('/api/v1/recomendacoes').send(pedidoRecomendacao({ nivelBateriaPct: 3 }))
    expect(r.status).toBe(200)
    expect(r.body.itens).toEqual([])
    expect(r.body.motivoSemPontos).toBe('NENHUM_ALCANCAVEL')
  })

  it('carro só com conector que nenhum posto tem: nenhum compatível', async () => {
    const r = await t.api.post('/api/v1/recomendacoes').send(pedidoRecomendacao({ conectores: ['GBT'] }))
    // O único posto GB/T fica no raio; ele aparece se for alcançável.
    const nomes = (r.body.itens as ItemRecomendacao[]).map((i) => i.ponto.nome)
    expect(nomes.every((n) => n === 'Eletroposto Madalena')).toBe(true)
  })

  it('bateria em 0, 100 e 101: só 0 a 100 são aceitos, com mensagem em português', async () => {
    for (const nivel of [0, 100]) {
      const r = await t.api.post('/api/v1/recomendacoes').send(pedidoRecomendacao({ nivelBateriaPct: nivel }))
      expect(r.status).toBe(200)
    }
    const r = await t.api.post('/api/v1/recomendacoes').send(pedidoRecomendacao({ nivelBateriaPct: 101 }))
    expect(r.status).toBe(400)
    expect(r.body.codigo).toBe('VAL-001')
    expect(r.body.campo).toBe('veiculo.nivelBateriaPct')
    expect(r.body.mensagem).toMatch(/100/)
    expect(r.body.mensagem).not.toMatch(/expected/)
  })

  it('responde em menos de 2 segundos (RNF03)', async () => {
    const inicio = Date.now()
    await t.api.post('/api/v1/recomendacoes').send(pedidoRecomendacao())
    expect(Date.now() - inicio).toBeLessThan(2000)
  })
})

describe('falhas: alternativa em toda função externa (US18)', () => {
  it('rotas passando de 1,2 s: usa a distância aproximada e avisa, sem estourar 2 s', async () => {
    const estimadas = criarRotasEstimadas()
    const lento: ServicoRotas = {
      fonte: 'SERVICO_ROTAS',
      calcularMatriz: async (o, d, sinal) => {
        await esperar(5000)
        if (sinal.aborted) throw new Error('cancelado')
        return estimadas.calcularMatriz(o, d, sinal)
      },
      calcularRota: async () => {
        await esperar(5000)
        throw new Error('lento')
      },
    }
    const t = await criarApiDeTeste({ rotas: lento })
    try {
      const inicio = Date.now()
      const r = await t.api.post('/api/v1/recomendacoes').send(pedidoRecomendacao())
      const duracao = Date.now() - inicio
      expect(r.status).toBe(200)
      expect(r.body.fonteDeslocamento).toBe('ESTIMADO')
      expect(r.body.avisos).toContain('DESLOCAMENTO_ESTIMADO')
      expect(r.body.itens.length).toBeGreaterThan(0)
      expect(duracao).toBeLessThan(2000)

      const rota = await t.api.get('/api/v1/rotas').query({ origemLat: -8.0985, origemLng: -34.8905, destinoLat: -8.09, destinoLng: -34.88 })
      expect(rota.body.fonte).toBe('ESTIMADO')
    } finally {
      await t.fechar()
    }
  })

  it('IA de adequação fora do ar: ordena pelo menor tempo total e avisa', async () => {
    const t = await criarApiDeTeste({
      adequacao: {
        ranquear: async () => {
          throw new Error('IA fora do ar')
        },
      },
    })
    try {
      const r = await t.api.post('/api/v1/recomendacoes').send(pedidoRecomendacao())
      expect(r.body.criterio).toBe('TEMPO_TOTAL')
      expect(r.body.avisos).toContain('IA_INDISPONIVEL')
      const itens = r.body.itens as ItemRecomendacao[]
      expect(itens.every((i) => i.adequacao === null)).toBe(true)
      for (let i = 1; i < itens.length; i++) {
        // Com o desempate da RN07 (até 2 min), a ordem pode trocar vizinhos próximos.
        expect(itens[i].tempoTotalMin).toBeGreaterThanOrEqual(itens[i - 1].tempoTotalMin - 2)
      }
    } finally {
      await t.fechar()
    }
  })

  it('IA que tenta incluir um posto reprovado é ignorada', async () => {
    const t = await criarApiDeTeste({
      adequacao: {
        ranquear: async (itens) => [...itens, { ...itens[0], ponto: { ...itens[0].ponto, id: 'posto-inventado' } }],
      },
    })
    try {
      const r = await t.api.post('/api/v1/recomendacoes').send(pedidoRecomendacao())
      expect(r.body.criterio).toBe('TEMPO_TOTAL')
      expect((r.body.itens as ItemRecomendacao[]).some((i) => i.ponto.id === 'posto-inventado')).toBe(false)
    } finally {
      await t.fechar()
    }
  })
})
