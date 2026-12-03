import { describe, expect, it } from 'vitest'
import type { DadosExplicacao, Explicador } from '../src/application/portas.js'
import type { Recomendacao } from '../src/domain/contratos.js'
import { criarApiDeTeste, esperar, pedidoRecomendacao } from './ajuda.js'

function explicadorFalso(responder: (d: DadosExplicacao) => Promise<{ texto: string; numerosCitados: number[] }>) {
  const recebidos: DadosExplicacao[] = []
  const explicador: Explicador = {
    disponivel: true,
    explicar: async (dados) => {
      recebidos.push(dados)
      return responder(dados)
    },
  }
  return { explicador, recebidos }
}

async function recomendarEExplicar(explicador?: Explicador) {
  const t = await criarApiDeTeste(explicador ? { explicador } : {})
  const rec = (await t.api.post('/api/v1/recomendacoes').send(pedidoRecomendacao())).body as Recomendacao
  const melhor = rec.itens[0]
  const inicio = Date.now()
  const r = await t.api.post(`/api/v1/recomendacoes/${rec.id}/explicacao`).send({ pontoId: melhor.ponto.id })
  return { t, r, melhor, duracao: Date.now() - inicio }
}

describe('POST /recomendacoes/:id/explicacao (US16)', () => {
  it('sem chave de IA, devolve o texto padrão', async () => {
    const { t, r, melhor } = await recomendarEExplicar()
    expect(r.status).toBe(200)
    expect(r.body.geradoPorIA).toBe(false)
    expect(r.body.texto).toContain(`${melhor.tempoRecargaMin} min de recarga`)
    await t.fechar()
  })

  it('texto da IA que só cita números do cálculo aparece com o selo', async () => {
    const { explicador, recebidos } = explicadorFalso(async (d) => ({
      texto: `O ${d.posto} é o mais adequado ao seu carro. São ${d.tempoDeslocamentoMin} min de viagem e ${d.tempoRecargaMin} min de recarga.`,
      numerosCitados: [d.tempoDeslocamentoMin, d.tempoRecargaMin],
    }))
    const { t, r } = await recomendarEExplicar(explicador)
    expect(r.body.geradoPorIA).toBe(true)
    // Nenhum dado pessoal vai para a IA: nada de localização, e-mail ou nome do usuário.
    const enviado = JSON.stringify(recebidos[0])
    expect(enviado).not.toMatch(/lat|lng|email|-8\.09/)
    await t.fechar()
  })

  it('se a IA citar número que não existe no cálculo, aparece o texto padrão', async () => {
    const { explicador } = explicadorFalso(async (d) => ({ texto: `O ${d.posto} leva 999 min.`, numerosCitados: [999] }))
    const { t, r } = await recomendarEExplicar(explicador)
    expect(r.body.geradoPorIA).toBe(false)
    await t.fechar()
  })

  it('se a IA falhar, aparece o texto padrão sem erro', async () => {
    const { explicador } = explicadorFalso(async () => {
      throw new Error('fora do ar')
    })
    const { t, r } = await recomendarEExplicar(explicador)
    expect(r.status).toBe(200)
    expect(r.body.geradoPorIA).toBe(false)
    await t.fechar()
  })

  it('se a IA demorar mais de 3 s, aparece o texto padrão', async () => {
    const { explicador } = explicadorFalso(async (d) => {
      await esperar(6000)
      return { texto: `O ${d.posto}.`, numerosCitados: [] }
    })
    const { t, r, duracao } = await recomendarEExplicar(explicador)
    expect(r.body.geradoPorIA).toBe(false)
    expect(duracao).toBeLessThan(4000)
    await t.fechar()
  })

  it('recomendação que não existe: 404', async () => {
    const t = await criarApiDeTeste()
    const r = await t.api
      .post('/api/v1/recomendacoes/00000000-0000-0000-0000-000000000000/explicacao')
      .send({ pontoId: '00000000-0000-0000-0000-000000000000' })
    expect(r.status).toBe(404)
    await t.fechar()
  })
})
