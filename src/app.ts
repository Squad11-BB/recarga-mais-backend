import { randomUUID } from 'node:crypto'
import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { pinoHttp } from 'pino-http'
import { lerSessao, naoEncontrada, tratarErros } from './api/middlewares.js'
import { criarRotas } from './api/rotas.js'
import type { Contexto } from './contexto.js'

export function criarApp(ctx: Contexto, opcoes: { limitar?: boolean } = {}) {
  const app = express()
  app.disable('x-powered-by')
  // Atrás de proxy (Render, Vercel): o IP real vem do cabeçalho X-Forwarded-For.
  app.set('trust proxy', 1)

  app.use(
    pinoHttp({
      logger: ctx.log,
      // Código de rastreio: o mesmo valor vai na resposta, no erro e nos registros.
      genReqId: (req, res) => {
        const recebido = req.headers['x-request-id']
        const id = typeof recebido === 'string' && /^[\w-]{8,64}$/.test(recebido) ? recebido : randomUUID()
        res.setHeader('X-Request-Id', id)
        return id
      },
      // Não registra senhas nem tokens.
      redact: ['req.headers.authorization', 'req.headers.cookie'],
      customLogLevel: (_req, res, erro) => (erro || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info'),
    }),
  )
  app.use(helmet())
  app.use(
    cors({
      origin: ctx.config.CORS_ORIGENS.split(',').map((o) => o.trim()),
      exposedHeaders: ['X-Request-Id'],
      maxAge: 600,
    }),
  )
  app.use(express.json({ limit: '50kb' }))
  app.use(lerSessao(ctx.tokens))

  app.use('/api/v1', criarRotas(ctx, { limitar: opcoes.limitar ?? true }))
  app.use(naoEncontrada)
  app.use(tratarErros)
  return app
}
