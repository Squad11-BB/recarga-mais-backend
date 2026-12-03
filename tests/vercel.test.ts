import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pino } from 'pino'
import request from 'supertest'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { lerConfig } from '../src/config.js'
import { type Banco, conectar } from '../src/infrastructure/banco/banco.js'
import { migrar } from '../src/infrastructure/banco/migracoes.js'
import { semear } from '../src/infrastructure/banco/semente.js'
import { definirManterVivo, emSegundoPlano } from '../src/infrastructure/segundoPlano.js'
import { criarSimulacaoNaConsulta } from '../src/infrastructure/simulacao/simuladorFilas.js'
import { prepararBanco } from '../src/iniciar.js'
import { criarApiDeTeste, pedidoRecomendacao } from './ajuda.js'

const log = pino({ level: 'silent' })

async function bancoComDados(): Promise<Banco> {
  const banco = await conectar(undefined, null)
  await migrar(banco)
  await semear(banco, true)
  return banco
}

async function passosSimulados(banco: Banco): Promise<number> {
  const [{ total }] = await banco.consultar<{ total: number }>(
    `SELECT count(*)::int AS total FROM status_ponto_recarga WHERE origem = 'SIMULACAO'`,
  )
  return total
}

describe('Simulação de filas na consulta (Vercel)', () => {
  it('dá um passo quando não há simulação recente, e não repete logo em seguida', async () => {
    const banco = await bancoComDados()
    const antes = await passosSimulados(banco)

    const instanciaA = criarSimulacaoNaConsulta(banco, log, 120_000)
    await instanciaA.aoConsultar()
    const depoisDoPrimeiro = await passosSimulados(banco)
    expect(depoisDoPrimeiro).toBeGreaterThan(antes)

    // Mesma instância: nem vai ao banco.
    await instanciaA.aoConsultar()
    // Outra instância (outra memória): o banco diz que a última simulação é recente.
    await criarSimulacaoNaConsulta(banco, log, 120_000).aoConsultar()
    expect(await passosSimulados(banco)).toBe(depoisDoPrimeiro)
    await banco.fechar()
  })

  it('dá outro passo quando o intervalo já passou', async () => {
    const banco = await bancoComDados()
    await criarSimulacaoNaConsulta(banco, log, 120_000).aoConsultar()
    const depoisDoPrimeiro = await passosSimulados(banco)
    // Intervalo de 1 ms: para o banco, o último passo já venceu.
    await criarSimulacaoNaConsulta(banco, log, 1).aoConsultar()
    expect(await passosSimulados(banco)).toBeGreaterThan(depoisDoPrimeiro)
    await banco.fechar()
  })

  it('nunca impede a consulta quando o banco falha', async () => {
    const quebrado = { transacao: () => Promise.reject(new Error('banco fora')) } as unknown as Banco
    await expect(criarSimulacaoNaConsulta(quebrado, log).aoConsultar()).resolves.toBeUndefined()
  })

  it('é chamada antes de listar postos e de recomendar', async () => {
    const aoConsultar = vi.fn(async () => {})
    const { api, fechar } = await criarApiDeTeste({ simulacao: { aoConsultar } })
    await api.get('/api/v1/pontos').query({ lat: -8.0985, lng: -34.8905, raioKm: 25 }).expect(200)
    await api.post('/api/v1/recomendacoes').send(pedidoRecomendacao()).expect(200)
    expect(aoConsultar).toHaveBeenCalledTimes(2)
    await fechar()
  })
})

describe('Preparo do banco', () => {
  it('pode rodar duas vezes ao mesmo tempo sem erro (instâncias ligando juntas)', async () => {
    const banco = await conectar(undefined, null)
    const config = lerConfig({ NODE_ENV: 'test', SEMEAR_DEMO: 'true' })
    await Promise.all([prepararBanco(banco, config, log), prepararBanco(banco, config, log)])
    const [{ total }] = await banco.consultar<{ total: number }>('SELECT count(*)::int AS total FROM ponto_recarga')
    expect(total).toBeGreaterThan(0)
    await banco.fechar()
  })

  it('exige DATABASE_URL em produção', () => {
    const segredo = 'x'.repeat(32)
    expect(() => lerConfig({ NODE_ENV: 'production', JWT_SECRET: segredo })).toThrow(/DATABASE_URL/)
    expect(() =>
      lerConfig({ NODE_ENV: 'production', JWT_SECRET: segredo, DATABASE_URL: 'postgres://u:s@h/db' }),
    ).not.toThrow()
  })
})

describe('Trabalho em segundo plano', () => {
  it('entrega a promessa para quem mantém a função viva e engole o erro', async () => {
    const recebidas: Promise<unknown>[] = []
    definirManterVivo((p) => recebidas.push(p))
    emSegundoPlano(Promise.reject(new Error('falhou depois da resposta')))
    expect(recebidas).toHaveLength(1)
    await expect(recebidas[0]).resolves.toBeUndefined()
    definirManterVivo(() => {})
  })
})

describe('Entrada da Vercel', () => {
  let pasta: string | undefined
  afterAll(async () => {
    if (pasta) await rm(pasta, { recursive: true, force: true })
  })

  it('prepara o banco no primeiro pedido e responde pelo app', async () => {
    // Banco embutido numa pasta temporária: nunca a .dados do desenvolvimento.
    pasta = await mkdtemp(join(tmpdir(), 'recarga-vercel-'))
    vi.stubEnv('NODE_ENV', 'test')
    vi.stubEnv('DATABASE_URL', '')
    vi.stubEnv('PASTA_PGLITE', pasta)
    vi.stubEnv('JWT_SECRET', 'segredo-de-teste-com-mais-de-32-caracteres')
    vi.stubEnv('SEMEAR_DEMO', 'true')
    vi.stubEnv('SIMULAR_FILAS', 'true')
    vi.stubEnv('LOG_NIVEL', 'silent')
    const { default: handler } = await import('../src/vercel.js')

    const saude = await request(handler).get('/api/v1/saude').expect(200)
    expect(saude.body.status).toBe('ok')
    const pontos = await request(handler).get('/api/v1/pontos').query({ lat: -8.0985, lng: -34.8905, raioKm: 25 })
    expect(pontos.status).toBe(200)
    expect(pontos.body.length).toBeGreaterThan(0)
    vi.unstubAllEnvs()
  })
})
