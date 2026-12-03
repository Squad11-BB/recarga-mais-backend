import { hash, verify } from '@node-rs/argon2'

// Argon2id com os parâmetros recomendados pela OWASP (19 MiB, 2 iterações).
const OPCOES = { memoryCost: 19_456, timeCost: 2, parallelism: 1 }

export function gerarHashSenha(senha: string): Promise<string> {
  return hash(senha, OPCOES)
}

export async function conferirSenha(senhaHash: string, senha: string): Promise<boolean> {
  try {
    return await verify(senhaHash, senha)
  } catch {
    return false
  }
}
