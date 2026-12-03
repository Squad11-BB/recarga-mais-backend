import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { DadosPonto, PontoRecarga, PostoDaRede, RegistroStatus } from '../src/domain/contratos.js'
import { criarApiDeTeste } from './ajuda.js'

type Api = Awaited<ReturnType<typeof criarApiDeTeste>>

const NOVO: DadosPonto = {
  nome: 'Eletroposto Teste Boa Viagem',
  endereco: 'Av. Boa Viagem, 1000 · Boa Viagem',
  localizacao: { lat: -8.1, lng: -34.885 },
  tempoMedioRecargaMin: 35,
  conectores: [
    { tipo: 'CCS2', potenciaKW: 60, correnteDC: true },
    { tipo: 'TIPO2', potenciaKW: 22, correnteDC: false },
  ],
}

describe('cadastro de pontos e conectores pelo administrador (US22)', () => {
  let t: Api
  let token: string
  const comToken = <T extends { set(campo: string, valor: string): T }>(pedido: T) =>
    pedido.set('Authorization', `Bearer ${token}`)

  beforeAll(async () => {
    t = await criarApiDeTeste()
    token = await t.tokens.administrador()
  })
  afterAll(() => t.fechar())

  it('cria o ponto livre, com hora registrada, e ele aparece no painel e na busca do app', async () => {
    const antes = Date.now()
    const r = await comToken(t.api.post('/api/v1/painel/pontos')).send(NOVO)
    expect(r.status).toBe(201)
    const criado = r.body as PontoRecarga
    expect(criado).toMatchObject({ nome: NOVO.nome, situacao: 'LIVRE', veiculosNaFila: 0, tempoMedioRecargaMin: 35 })
    expect(criado.conectores.map((c) => c.tipo).sort()).toEqual(['CCS2', 'TIPO2'])
    expect(new Date(criado.atualizadoEm!).getTime()).toBeGreaterThanOrEqual(antes - 1000)

    const meus = (await comToken(t.api.get('/api/v1/painel/pontos'))).body as PontoRecarga[]
    expect(meus.map((p) => p.id)).toContain(criado.id)

    const perto = await t.api.get('/api/v1/pontos').query({ lat: -8.1, lng: -34.885, raioKm: 2 })
    expect((perto.body as PontoRecarga[]).map((p) => p.id)).toContain(criado.id)
  })

  it('edita dados e troca os conectores', async () => {
    const criado = (await comToken(t.api.post('/api/v1/painel/pontos')).send(NOVO)).body as PontoRecarga
    const r = await comToken(t.api.put(`/api/v1/painel/pontos/${criado.id}`)).send({
      ...NOVO,
      nome: 'Eletroposto Teste (novo nome)',
      conectores: [{ tipo: 'GBT', potenciaKW: 120, correnteDC: true }],
    })
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ id: criado.id, nome: 'Eletroposto Teste (novo nome)' })
    expect((r.body as PontoRecarga).conectores).toEqual([expect.objectContaining({ tipo: 'GBT', potenciaKW: 120 })])
  })

  it('desativa: o ponto sai do painel e do app, e não aceita mais status', async () => {
    const criado = (await comToken(t.api.post('/api/v1/painel/pontos')).send(NOVO)).body as PontoRecarga
    expect((await comToken(t.api.delete(`/api/v1/painel/pontos/${criado.id}`))).status).toBe(204)

    const meus = (await comToken(t.api.get('/api/v1/painel/pontos'))).body as PontoRecarga[]
    expect(meus.map((p) => p.id)).not.toContain(criado.id)
    const perto = await t.api.get('/api/v1/pontos').query({ lat: -8.1, lng: -34.885, raioKm: 2 })
    expect((perto.body as PontoRecarga[]).map((p) => p.id)).not.toContain(criado.id)

    const status = await comToken(t.api.patch('/api/v1/painel/pontos/status')).send({
      atualizacoes: [{ pontoId: criado.id, situacao: 'LIVRE', veiculosNaFila: 0 }],
    })
    expect(status.status).toBe(403)
    expect((await comToken(t.api.put(`/api/v1/painel/pontos/${criado.id}`)).send(NOVO)).status).toBe(404)
  })

  it('não edita nem desativa ponto de outro estabelecimento', async () => {
    const [outro] = await t.banco.consultar<{ id: string }>("SELECT id FROM ponto_recarga WHERE nome = 'Recarga Olinda Alta'")
    expect((await comToken(t.api.put(`/api/v1/painel/pontos/${outro.id}`)).send(NOVO)).status).toBe(404)
    expect((await comToken(t.api.delete(`/api/v1/painel/pontos/${outro.id}`))).status).toBe(404)
  })

  it('só o administrador cadastra; motorista e convidado não', async () => {
    const motorista = await t.tokens.motorista()
    expect((await t.api.post('/api/v1/painel/pontos').send(NOVO)).status).toBe(401)
    const r = await t.api.post('/api/v1/painel/pontos').set('Authorization', `Bearer ${motorista}`).send(NOVO)
    expect(r.status).toBe(403)
  })

  it.each([
    ['sem conectores', { conectores: [] }, 'pelo menos um conector'],
    ['Tipo 2 em DC', { conectores: [{ tipo: 'TIPO2', potenciaKW: 22, correnteDC: true }] }, 'corrente'],
    ['CCS2 em AC', { conectores: [{ tipo: 'CCS2', potenciaKW: 50, correnteDC: false }] }, 'corrente'],
    ['AC acima de 43 kW', { conectores: [{ tipo: 'GBT', potenciaKW: 60, correnteDC: false }] }, '43 kW'],
    ['tempo médio de 2 min', { tempoMedioRecargaMin: 2 }, '5 min'],
    ['nome vazio', { nome: ' ' }, 'nome'],
  ])('recusa %s com mensagem clara', async (_caso, ajuste, trecho) => {
    const r = await comToken(t.api.post('/api/v1/painel/pontos')).send({ ...NOVO, ...ajuste })
    expect(r.status).toBe(400)
    expect(r.body.codigo).toBe('VAL-001')
    expect(r.body.mensagem.toLowerCase()).toContain(trecho.toLowerCase())
  })
})

describe('histórico de status (RF21) e postos da rede para o Operador (US37)', () => {
  let t: Api
  beforeAll(async () => {
    t = await criarApiDeTeste()
  })
  afterAll(() => t.fechar())

  it('administrador vê o histórico do próprio ponto, do mais recente ao mais antigo, com o autor', async () => {
    const token = await t.tokens.administrador()
    const [beiraMar] = await t.banco.consultar<{ id: string }>("SELECT id FROM ponto_recarga WHERE nome = 'Eletroposto Beira-Mar'")
    await t.api
      .patch('/api/v1/painel/pontos/status')
      .set('Authorization', `Bearer ${token}`)
      .send({ atualizacoes: [{ pontoId: beiraMar.id, situacao: 'OCUPADO', veiculosNaFila: 0 }] })

    const r = await t.api.get(`/api/v1/painel/pontos/${beiraMar.id}/historico`).set('Authorization', `Bearer ${token}`)
    expect(r.status).toBe(200)
    const historico = r.body as RegistroStatus[]
    expect(historico.length).toBeGreaterThanOrEqual(2)
    expect(historico[0]).toMatchObject({ situacao: 'OCUPADO', origem: 'ESTACAO', autor: 'Helena Lima' })
    // O registro da carga inicial (simulação) vem depois e não tem autor.
    expect(historico.at(-1)).toMatchObject({ origem: 'SIMULACAO', autor: null })
    const datas = historico.map((h) => new Date(h.atualizadoEm).getTime())
    expect([...datas].sort((a, b) => b - a)).toEqual(datas)
  })

  it('histórico de ponto de outro estabelecimento não é encontrado', async () => {
    const token = await t.tokens.administrador()
    const [outro] = await t.banco.consultar<{ id: string }>("SELECT id FROM ponto_recarga WHERE nome = 'Recarga Olinda Alta'")
    const r = await t.api.get(`/api/v1/painel/pontos/${outro.id}/historico`).set('Authorization', `Bearer ${token}`)
    expect(r.status).toBe(404)
  })

  it('operador vê todos os postos ativos, com os dados velhos primeiro e marcados', async () => {
    const token = await t.tokens.operador()
    const r = await t.api.get('/api/v1/painel/rede/postos').set('Authorization', `Bearer ${token}`)
    expect(r.status).toBe(200)
    const postos = r.body as PostoDaRede[]
    const [{ total }] = await t.banco.consultar<{ total: number }>('SELECT count(*)::int AS total FROM ponto_recarga WHERE ativo')
    expect(postos).toHaveLength(total)

    // Sem status nenhum (Garagem Pina) e 90 min sem atualizar (Camaragibe): desatualizados, no topo.
    const pina = postos.find((p) => p.nome === 'Garagem Pina Energia')!
    const camaragibe = postos.find((p) => p.nome === 'Eletroposto Camaragibe')!
    expect(pina).toMatchObject({ desatualizado: true, atualizadoHaMin: null })
    expect(camaragibe.desatualizado).toBe(true)
    expect(camaragibe.atualizadoHaMin).toBeGreaterThanOrEqual(89)
    expect(postos.findIndex((p) => !p.desatualizado)).toBeGreaterThan(postos.findIndex((p) => p.nome === 'Eletroposto Camaragibe'))
    const idades = postos.map((p) => p.atualizadoHaMin ?? Infinity)
    expect([...idades].sort((a, b) => b - a)).toEqual(idades)
  })

  it('só o operador vê a lista da rede', async () => {
    const admin = await t.tokens.administrador()
    expect((await t.api.get('/api/v1/painel/rede/postos').set('Authorization', `Bearer ${admin}`)).status).toBe(403)
  })
})
