import type { ErrorRequestHandler, NextFunction, Request, RequestHandler, Response } from 'express'
import { ZodError, type ZodType, type z } from 'zod'
import type { Papel } from '../domain/contratos.js'
import { ErroAplicacao, erros } from '../domain/erros.js'
import type { DadosToken, ServicoTokens } from '../infrastructure/seguranca/tokens.js'

declare global {
  // Express: dados do usuário logado, quando houver.
  namespace Express {
    interface Request {
      usuario?: DadosToken
      /** Veio um token, mas inválido ou vencido. */
      sessaoExpirada?: boolean
    }
  }
}

/**
 * Lê o token, se houver. Não bloqueia: o convidado também usa o app (RF28).
 * Token inválido ou vencido não derruba rotas públicas; só as que exigem conta respondem 401.
 */
export function lerSessao(tokens: ServicoTokens): RequestHandler {
  return async (req, _res, next) => {
    const cabecalho = req.headers.authorization
    if (cabecalho?.startsWith('Bearer ')) {
      const dados = await tokens.ler(cabecalho.slice(7))
      if (dados) req.usuario = dados
      else req.sessaoExpirada = true
    }
    next()
  }
}

/** Exige login e, se informado, um dos papéis. O papel vem do token e é conferido aqui, no servidor. */
export function exigir(...papeis: Papel[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.usuario) {
      return next(
        req.sessaoExpirada ? new ErroAplicacao('AUTH-401', 'Sessão expirada. Entre de novo.', 401) : erros.naoAutenticado(),
      )
    }
    if (papeis.length > 0 && !papeis.includes(req.usuario.papel)) return next(erros.semPermissao())
    next()
  }
}

/** Valida e converte o corpo ou a query; erros viram 400 com mensagem clara. */
export function validar<T extends ZodType>(esquema: T, valor: unknown): z.infer<T> {
  return esquema.parse(valor)
}

/**
 * Cancela o trabalho quando o cliente desiste do pedido (botão Cancelar no app).
 * Ouve o "close" da resposta: o da requisição dispara assim que o corpo é lido.
 */
export function sinalDoPedido(res: Response): AbortSignal {
  const controle = new AbortController()
  res.on('close', () => {
    if (!res.writableFinished) controle.abort()
  })
  return controle.signal
}

export const naoEncontrada: RequestHandler = (_req, _res, next) =>
  next(new ErroAplicacao('API-404', 'Rota não encontrada.', 404))

/** Toda resposta de erro sai como { codigo, mensagem, rastreio }. */
export const tratarErros: ErrorRequestHandler = (erro, req: Request, res: Response, _next: NextFunction) => {
  const rastreio = String(req.id ?? '')
  if (erro instanceof ErroAplicacao) {
    if (erro.status >= 500) req.log?.error({ err: erro }, erro.message)
    res.status(erro.status).json({ codigo: erro.codigo, mensagem: erro.message, rastreio })
    return
  }
  if (erro instanceof ZodError) {
    const primeiro = erro.issues[0]
    res.status(400).json({
      codigo: 'VAL-001',
      mensagem: primeiro?.message ?? 'Dados inválidos.',
      campo: primeiro?.path.join('.') || undefined,
      rastreio,
    })
    return
  }
  // JSON malformado ou corpo grande demais (express.json).
  if (erro?.type === 'entity.parse.failed') {
    res.status(400).json({ codigo: 'VAL-002', mensagem: 'O corpo do pedido não é um JSON válido.', rastreio })
    return
  }
  if (erro?.type === 'entity.too.large') {
    res.status(413).json({ codigo: 'VAL-003', mensagem: 'O pedido é grande demais.', rastreio })
    return
  }
  req.log?.error({ err: erro }, 'Erro inesperado')
  res.status(500).json({ codigo: 'API-500', mensagem: 'Algo deu errado no servidor. Tente de novo.', rastreio })
}
