import { SignJWT, jwtVerify } from 'jose'
import type { Papel, Usuario } from '../../domain/contratos.js'

export interface DadosToken {
  id: string
  papel: Papel
  nome: string
  email: string
}

const EMISSOR = 'recarga-mais'
const VALIDADE = '7d'

/** Login com token que leva o tipo de acesso. O papel é sempre conferido no servidor. */
export function criarServicoTokens(segredo: string) {
  const chave = new TextEncoder().encode(segredo)

  return {
    emitir(usuario: Usuario): Promise<string> {
      return new SignJWT({ papel: usuario.papel, nome: usuario.nome, email: usuario.email })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(usuario.id)
        .setIssuer(EMISSOR)
        .setIssuedAt()
        .setExpirationTime(VALIDADE)
        .sign(chave)
    },

    /** Devolve os dados do token, ou null se for inválido ou estiver vencido. */
    async ler(token: string): Promise<DadosToken | null> {
      try {
        const { payload } = await jwtVerify(token, chave, { issuer: EMISSOR, algorithms: ['HS256'] })
        if (typeof payload.sub !== 'string') return null
        return {
          id: payload.sub,
          papel: payload.papel as Papel,
          nome: String(payload.nome ?? ''),
          email: String(payload.email ?? ''),
        }
      } catch {
        return null
      }
    },
  }
}

export type ServicoTokens = ReturnType<typeof criarServicoTokens>
