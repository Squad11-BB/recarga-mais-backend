import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { PontoRecarga, ResultadoAprovacao, SolicitacaoRecebida } from '../src/domain/contratos.js'
import { gerarSenhaTemporaria } from '../src/application/ServicoSolicitacoes.js'
import { criarApiDeTeste } from './ajuda.js'

type Api = Awaited<ReturnType<typeof criarApiDeTeste>>

const pedido = (email: string) => ({
  nomeEstabelecimento: 'Shopping Exemplo',
  cnpj: '11.222.333/0001-81',
  telefone: '(81) 99999-0000',
  endereco: 'Av. Exemplo, 100 · Recife',
  nomeResponsavel: 'Marina Costa',
  emailResponsavel: email,
  quantidadePontos: 4,
  conectores: ['TIPO2', 'CCS2'],
})

describe('equipe do Recarga+ aprova os pedidos de cadastro (US36)', () => {
  let t: Api
  let equipe: string
  beforeAll(async () => {
    t = await criarApiDeTeste()
    equipe = await t.tokens.equipe()
  })
  afterAll(() => t.fechar())

  const enviar = async (email: string) =>
    (await t.api.post('/api/v1/solicitacoes-cadastro').send(pedido(email))).body.id as string
  const listar = async (situacao: string) =>
    (await t.api.get('/api/v1/painel/solicitacoes').query({ situacao }).set('Authorization', `Bearer ${equipe}`))
      .body as SolicitacaoRecebida[]

  it('aprovar cria o login do Administrador, que entra no painel e cadastra o primeiro ponto', async () => {
    const id = await enviar('marina@shoppingexemplo.com')
    expect((await listar('PENDENTE')).map((s) => s.id)).toContain(id)

    const r = await t.api.post(`/api/v1/painel/solicitacoes/${id}/aprovar`).set('Authorization', `Bearer ${equipe}`)
    expect(r.status).toBe(201)
    expect(r.headers['cache-control']).toBe('no-store')
    const { email, senhaTemporaria } = r.body as ResultadoAprovacao
    expect(email).toBe('marina@shoppingexemplo.com')
    expect(senhaTemporaria).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/)

    const aprovados = await listar('APROVADA')
    expect(aprovados.find((s) => s.id === id)).toMatchObject({ situacao: 'APROVADA', analisadaEm: expect.any(String) })
    expect((await listar('PENDENTE')).map((s) => s.id)).not.toContain(id)

    const login = await t.api.post('/api/v1/auth/login').send({ email, senha: senhaTemporaria })
    expect(login.status).toBe(200)
    expect(login.body.usuario).toMatchObject({ papel: 'ADMINISTRADOR', nome: 'Marina Costa' })
    const token = login.body.token as string
    const pontos = await t.api.get('/api/v1/painel/pontos').set('Authorization', `Bearer ${token}`)
    expect(pontos.body).toEqual([])
    const novo = await t.api.post('/api/v1/painel/pontos').set('Authorization', `Bearer ${token}`).send({
      nome: 'Eletroposto Shopping Exemplo',
      endereco: 'Av. Exemplo, 100 · Recife',
      localizacao: { lat: -8.06, lng: -34.88 },
      tempoMedioRecargaMin: 30,
      conectores: [{ tipo: 'CCS2', potenciaKW: 60, correnteDC: true }],
    })
    expect((novo.body as PontoRecarga).nome).toBe('Eletroposto Shopping Exemplo')
  })

  it('não analisa o mesmo pedido duas vezes', async () => {
    const id = await enviar('duas@vezes.com')
    await t.api.post(`/api/v1/painel/solicitacoes/${id}/aprovar`).set('Authorization', `Bearer ${equipe}`)
    const segunda = await t.api.post(`/api/v1/painel/solicitacoes/${id}/aprovar`).set('Authorization', `Bearer ${equipe}`)
    expect(segunda.status).toBe(409)
    expect(segunda.body.codigo).toBe('CAD-409')
    const recusa = await t.api
      .post(`/api/v1/painel/solicitacoes/${id}/recusar`)
      .set('Authorization', `Bearer ${equipe}`)
      .send({ motivo: 'Pedido duplicado' })
    expect(recusa.status).toBe(409)
  })

  it('e-mail que já tem conta: não aprova e o pedido continua pendente', async () => {
    const id = await enviar('motorista@recarga.app')
    const r = await t.api.post(`/api/v1/painel/solicitacoes/${id}/aprovar`).set('Authorization', `Bearer ${equipe}`)
    expect(r.status).toBe(409)
    expect(r.body.codigo).toBe('CAD-002')
    expect((await listar('PENDENTE')).map((s) => s.id)).toContain(id)
  })

  it('recusar exige motivo e guarda o motivo', async () => {
    const id = await enviar('recusar@exemplo.com')
    const sem = await t.api.post(`/api/v1/painel/solicitacoes/${id}/recusar`).set('Authorization', `Bearer ${equipe}`).send({ motivo: ' ' })
    expect(sem.status).toBe(400)
    const r = await t.api
      .post(`/api/v1/painel/solicitacoes/${id}/recusar`)
      .set('Authorization', `Bearer ${equipe}`)
      .send({ motivo: 'CNPJ não corresponde ao estabelecimento.' })
    expect(r.status).toBe(204)
    expect((await listar('RECUSADA')).find((s) => s.id === id)?.motivoRecusa).toBe('CNPJ não corresponde ao estabelecimento.')
    // Recusado não cria conta.
    expect((await t.api.post('/api/v1/auth/login').send({ email: 'recusar@exemplo.com', senha: 'qualquer' })).status).toBe(401)
  })

  it('só a equipe analisa pedidos', async () => {
    const id = await enviar('acesso@exemplo.com')
    for (const token of [await t.tokens.administrador(), await t.tokens.operador()]) {
      expect((await t.api.get('/api/v1/painel/solicitacoes').set('Authorization', `Bearer ${token}`)).status).toBe(403)
      expect((await t.api.post(`/api/v1/painel/solicitacoes/${id}/aprovar`).set('Authorization', `Bearer ${token}`)).status).toBe(403)
    }
    expect((await t.api.get('/api/v1/painel/solicitacoes')).status).toBe(401)
  })

  it('senha temporária: 3 blocos de 4, sem caracteres que se confundem, sempre diferente', () => {
    const senhas = new Set(Array.from({ length: 200 }, gerarSenhaTemporaria))
    expect(senhas.size).toBe(200)
    for (const s of senhas) expect(s).not.toMatch(/[01ilo]/)
  })
})

describe('conta da equipe em banco que já tinha dados', () => {
  it('é criada sem duplicar as outras contas', async () => {
    const t = await criarApiDeTeste()
    const { semear } = await import('../src/infrastructure/banco/semente.js')
    await t.banco.consultar("DELETE FROM usuario WHERE papel = 'EQUIPE'")
    await semear(t.banco, true)
    const linhas = await t.banco.consultar<{ papel: string; n: number }>(
      'SELECT papel, count(*)::int AS n FROM usuario GROUP BY papel ORDER BY papel',
    )
    expect(Object.fromEntries(linhas.map((l) => [l.papel, l.n]))).toMatchObject({ EQUIPE: 1, ADMINISTRADOR: 1, OPERADOR: 1 })
    await t.fechar()
  })
})
