import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Metricas, Recomendacao } from '../src/domain/contratos.js'
import { criarApiDeTeste, pedidoRecomendacao } from './ajuda.js'

type Api = Awaited<ReturnType<typeof criarApiDeTeste>>

describe('"A recomendação ajudou?" (US39)', () => {
  let t: Api
  let rec: Recomendacao
  beforeAll(async () => {
    t = await criarApiDeTeste()
    rec = (await t.api.post('/api/v1/recomendacoes').send(pedidoRecomendacao())).body as Recomendacao
  })
  afterAll(() => t.fechar())

  const metricas = async () => {
    const token = await t.tokens.operador()
    return (await t.api.get('/api/v1/painel/metricas').query({ periodo: 'HOJE' }).set('Authorization', `Bearer ${token}`))
      .body as Metricas
  }

  it('convidado responde, e a resposta entra nas métricas do Operador', async () => {
    const antes = await metricas()
    const r = await t.api
      .post(`/api/v1/recomendacoes/${rec.id}/avaliacao`)
      .send({ pontoId: rec.itens[0].ponto.id, ajudou: true })
    expect(r.status).toBe(204)
    const depois = await metricas()
    expect(depois.avaliacoes.ajudou).toBe(antes.avaliacoes.ajudou + 1)
  })

  it('responder de novo troca a resposta (uma por recomendação)', async () => {
    const antes = await metricas()
    await t.api.post(`/api/v1/recomendacoes/${rec.id}/avaliacao`).send({ pontoId: rec.itens[0].ponto.id, ajudou: false })
    const depois = await metricas()
    expect(depois.avaliacoes.ajudou).toBe(antes.avaliacoes.ajudou - 1)
    expect(depois.avaliacoes.naoAjudou).toBe(antes.avaliacoes.naoAjudou + 1)
  })

  it('recusa posto que não estava na recomendação e recomendação inexistente', async () => {
    const [fora] = await t.banco.consultar<{ id: string }>(
      `SELECT id FROM ponto_recarga WHERE id <> ALL($1::uuid[]) LIMIT 1`,
      [rec.itens.map((i) => i.ponto.id)],
    )
    expect(
      (await t.api.post(`/api/v1/recomendacoes/${rec.id}/avaliacao`).send({ pontoId: fora.id, ajudou: true })).status,
    ).toBe(404)
    const inexistente = '00000000-0000-4000-8000-000000000000'
    expect(
      (await t.api.post(`/api/v1/recomendacoes/${inexistente}/avaliacao`).send({ pontoId: rec.itens[0].ponto.id, ajudou: true }))
        .status,
    ).toBe(404)
    expect((await t.api.post(`/api/v1/recomendacoes/${rec.id}/avaliacao`).send({ pontoId: rec.itens[0].ponto.id })).status).toBe(400)
  })
})
