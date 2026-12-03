import type { IncomingMessage, ServerResponse } from 'node:http'
import { waitUntil } from '@vercel/functions'
import { pino } from 'pino'
import { criarApp } from './app.js'
import { lerConfig } from './config.js'
import { criarContexto } from './contexto.js'
import { conectar } from './infrastructure/banco/banco.js'
import { definirManterVivo } from './infrastructure/segundoPlano.js'
import { criarSimulacaoNaConsulta, simulacaoDesligada } from './infrastructure/simulacao/simuladorFilas.js'
import { prepararBanco } from './iniciar.js'

/**
 * Entrada da API na Vercel (api/index.js aponta para cá).
 *
 * Diferenças para o server.ts:
 * - não há listen: a Vercel entrega cada pedido para o handler abaixo;
 * - o banco é preparado no primeiro pedido da instância, e as próximas reaproveitam;
 * - poucas conexões por instância (o Neon gratuito limita o total);
 * - a simulação de filas acontece na consulta, porque não há relógio sempre ligado;
 * - o trabalho em segundo plano usa o waitUntil, senão a função congela ao responder.
 */
type App = ReturnType<typeof criarApp>

definirManterVivo((promessa) => waitUntil(promessa))

let pronto: Promise<App> | null = null

async function montar(): Promise<App> {
  const config = lerConfig()
  const log = pino({ level: config.LOG_NIVEL })
  const banco = await conectar(config.DATABASE_URL, config.PASTA_PGLITE, { maxConexoes: 3 })
  try {
    await prepararBanco(banco, config, log)
  } catch (erro) {
    await banco.fechar().catch(() => {})
    throw erro
  }
  if (config.jwtGerado) log.warn('JWT_SECRET não definido: usando um segredo temporário.')
  const simulacao = config.SIMULAR_FILAS ? criarSimulacaoNaConsulta(banco, log) : simulacaoDesligada
  return criarApp(criarContexto(config, banco, log, { simulacao }))
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  pronto ??= montar()
  let app: App
  try {
    app = await pronto
  } catch (erro) {
    // Na próxima chamada, tenta de novo (por exemplo, o banco estava acordando).
    pronto = null
    console.error('Falha ao iniciar a API', erro)
    res.statusCode = 503
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.end(JSON.stringify({ codigo: 'API-503', mensagem: 'Serviço iniciando. Tente de novo em alguns segundos.' }))
    return
  }
  app(req, res)
}
