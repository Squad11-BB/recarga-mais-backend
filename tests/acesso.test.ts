import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { PontoRecarga } from '../src/domain/contratos.js'
import { criarApiDeTeste } from './ajuda.js'

type Api = Awaited<ReturnType<typeof criarApiDeTeste>>

describe('contas e acesso (E07)', () => {
  let t: Api
  beforeAll(async () => {
    t = await criarApiDeTeste()
  })
  afterAll(() => t.fechar())

  it('login devolve o token e o papel; senha errada dá erro com código', async () => {
    const ok = await t.api.post('/api/v1/auth/login').send({ email: 'admin@estabelecimento.com', senha: 'recarga123' })
    expect(ok.status).toBe(200)
    expect(ok.body.usuario.papel).toBe('ADMINISTRADOR')
    expect(ok.body.token).toBeTypeOf('string')

    const errado = await t.api.post('/api/v1/auth/login').send({ email: 'admin@estabelecimento.com', senha: 'x' })
    expect(errado.status).toBe(401)
    expect(errado.body).toMatchObject({ codigo: 'AUTH-001' })
    expect(errado.body.rastreio).toBeTypeOf('string')
    expect(errado.headers['x-request-id']).toBe(errado.body.rastreio)
  })

  it('cadastro pelo app cria sempre Motorista e não aceita e-mail repetido', async () => {
    const dados = { nome: 'Ricardo Alves', email: 'ricardo@exemplo.com', senha: 'senha-forte-123' }
    const r = await t.api.post('/api/v1/auth/cadastro').send(dados)
    expect(r.status).toBe(201)
    expect(r.body.usuario.papel).toBe('MOTORISTA')
    const repetido = await t.api.post('/api/v1/auth/cadastro').send(dados)
    expect(repetido.status).toBe(409)
  })

  it('token adulterado é recusado nas rotas com conta, mas não derruba as públicas', async () => {
    const token = await t.tokens.motorista()
    const privada = await t.api.get('/api/v1/painel/pontos').set('Authorization', `Bearer ${token}x`)
    expect(privada.status).toBe(401)
    expect(privada.body.mensagem).toMatch(/expirada/)
    const publica = await t.api.get('/api/v1/modelos-veiculo').set('Authorization', `Bearer ${token}x`)
    expect(publica.status).toBe(200)
  })

  it('o papel é conferido no servidor (US25)', async () => {
    const motorista = await t.tokens.motorista()
    const admin = await t.tokens.administrador()
    expect((await t.api.get('/api/v1/painel/pontos')).status).toBe(401)
    expect((await t.api.get('/api/v1/painel/pontos').set('Authorization', `Bearer ${motorista}`)).status).toBe(403)
    expect((await t.api.get('/api/v1/painel/metricas').set('Authorization', `Bearer ${admin}`)).status).toBe(403)
  })
})

describe('painel do administrador (E06)', () => {
  let t: Api
  beforeAll(async () => {
    t = await criarApiDeTeste()
  })
  afterAll(() => t.fechar())

  it('vê só os próprios pontos e atualiza status e fila com data e hora', async () => {
    const token = await t.tokens.administrador()
    const lista = (await t.api.get('/api/v1/painel/pontos').set('Authorization', `Bearer ${token}`)).body as PontoRecarga[]
    expect(lista.map((p) => p.nome).sort()).toEqual(['Eletroposto Beira-Mar', 'Garagem Pina Energia', 'Hub Imbiribeira'])

    const pina = lista.find((p) => p.nome === 'Garagem Pina Energia')!
    const antes = Date.now()
    const r = await t.api
      .patch('/api/v1/painel/pontos/status')
      .set('Authorization', `Bearer ${token}`)
      .send({ atualizacoes: [{ pontoId: pina.id, situacao: 'EM_FILA', veiculosNaFila: 2 }] })
    expect(r.status).toBe(200)
    const atualizado = (r.body as PontoRecarga[]).find((p) => p.id === pina.id)!
    expect(atualizado).toMatchObject({ situacao: 'EM_FILA', veiculosNaFila: 2 })
    expect(new Date(atualizado.atualizadoEm!).getTime()).toBeGreaterThanOrEqual(antes - 1000)
  })

  it('não altera ponto de outro estabelecimento', async () => {
    const token = await t.tokens.administrador()
    const [outro] = await t.banco.consultar<{ id: string }>(
      "SELECT id FROM ponto_recarga WHERE nome = 'Recarga Olinda Alta'",
    )
    const r = await t.api
      .patch('/api/v1/painel/pontos/status')
      .set('Authorization', `Bearer ${token}`)
      .send({ atualizacoes: [{ pontoId: outro.id, situacao: 'LIVRE', veiculosNaFila: 0 }] })
    expect(r.status).toBe(403)
  })
})

describe('relato de fila, métricas e cadastro', () => {
  let t: Api
  beforeAll(async () => {
    t = await criarApiDeTeste()
  })
  afterAll(() => t.fechar())

  const idDe = async (nome: string) =>
    (await t.banco.consultar<{ id: string }>('SELECT id FROM ponto_recarga WHERE nome = $1', [nome]))[0].id

  it('reportar fila exige conta e atualiza o posto', async () => {
    const id = await idDe('Estação Derby')
    expect((await t.api.post(`/api/v1/pontos/${id}/relatos-fila`).send({ veiculosNaFila: 2 })).status).toBe(401)
    const token = await t.tokens.motorista()
    const r = await t.api
      .post(`/api/v1/pontos/${id}/relatos-fila`)
      .set('Authorization', `Bearer ${token}`)
      .send({ veiculosNaFila: 2 })
    expect(r.status).toBe(204)
    const pontos = (await t.api.get('/api/v1/pontos').query({ lat: -8.0571, lng: -34.8995, raioKm: 1 })).body as PontoRecarga[]
    expect(pontos.find((p) => p.id === id)).toMatchObject({ situacao: 'EM_FILA', veiculosNaFila: 2 })
  })

  it('relato não tira posto de manutenção', async () => {
    const token = await t.tokens.motorista()
    const r = await t.api
      .post(`/api/v1/pontos/${await idDe('Hub Imbiribeira')}/relatos-fila`)
      .set('Authorization', `Bearer ${token}`)
      .send({ veiculosNaFila: 0 })
    expect(r.status).toBe(409)
  })

  it('operador vê as métricas por período', async () => {
    const token = await t.tokens.operador()
    for (const periodo of ['HOJE', '7_DIAS', '30_DIAS']) {
      const r = await t.api.get('/api/v1/painel/metricas').query({ periodo }).set('Authorization', `Bearer ${token}`)
      expect(r.status).toBe(200)
      expect(r.body.sessoesDeCarga).toBeGreaterThanOrEqual(0)
      expect(r.body.usoPorDia.length).toBe(periodo === 'HOJE' ? 6 : 7)
      // "Hoje" começa à meia-noite de Recife: de madrugada ainda não há recargas, e a lista vazia é o certo.
      if (periodo !== 'HOJE') expect(r.body.postosComMaiorFila.length).toBeGreaterThan(0)
    }
  })

  it('pedido de cadastro valida o CNPJ e guarda o que é válido', async () => {
    const base = {
      nomeEstabelecimento: 'Shopping Exemplo',
      cnpj: '11.222.333/0001-82',
      telefone: '(81) 99999-0000',
      endereco: 'Av. Exemplo, 100 · Recife',
      nomeResponsavel: 'Helena Lima',
      emailResponsavel: 'helena@exemplo.com',
      quantidadePontos: 4,
      conectores: ['TIPO2', 'CCS2'],
    }
    const invalido = await t.api.post('/api/v1/solicitacoes-cadastro').send(base)
    expect(invalido.status).toBe(400)
    expect(invalido.body.campo).toBe('cnpj')
    const valido = await t.api.post('/api/v1/solicitacoes-cadastro').send({ ...base, cnpj: '11.222.333/0001-81' })
    expect(valido.status).toBe(201)
  })
})

describe('destinos', () => {
  let t: Api
  beforeAll(async () => {
    t = await criarApiDeTeste()
  })
  afterAll(() => t.fechar())

  it('busca sem acento e sem diferenciar maiúsculas', async () => {
    const r = await t.api.get('/api/v1/destinos').query({ q: 'alto da se' })
    expect(r.body[0].nome).toBe('Alto da Sé')
  })

  it('convidado não tem recentes no servidor; com conta, guarda os 3 últimos', async () => {
    expect((await t.api.get('/api/v1/destinos-recentes')).body).toEqual([])
    const token = await t.tokens.motorista()
    const lugares = ['marco', 'jaqueira', 'derby', 'ufpe']
    for (const q of lugares) {
      const [destino] = (await t.api.get('/api/v1/destinos').query({ q })).body
      await t.api.post('/api/v1/destinos-recentes').set('Authorization', `Bearer ${token}`).send(destino)
    }
    const recentes = (await t.api.get('/api/v1/destinos-recentes').set('Authorization', `Bearer ${token}`)).body
    expect(recentes.map((d: { nome: string }) => d.nome)).toEqual(['UFPE', 'Praça do Derby', 'Parque da Jaqueira'])
  })
})

describe('erros padronizados', () => {
  let t: Api
  beforeAll(async () => {
    t = await criarApiDeTeste()
  })
  afterAll(() => t.fechar())

  it('JSON malformado e rota inexistente têm código', async () => {
    const malformado = await t.api.post('/api/v1/auth/login').set('Content-Type', 'application/json').send('{x')
    expect(malformado.status).toBe(400)
    expect(malformado.body.codigo).toBe('VAL-002')
    const inexistente = await t.api.get('/api/v1/nada')
    expect(inexistente.status).toBe(404)
    expect(inexistente.body.codigo).toBe('API-404')
  })

  it('saúde informa banco, rotas e IA', async () => {
    const r = await t.api.get('/api/v1/saude')
    expect(r.body).toMatchObject({ status: 'ok', banco: 'pglite', rotas: 'ESTIMADO', explicacaoIA: false })
  })
})
