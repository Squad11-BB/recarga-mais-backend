import { randomBytes } from 'node:crypto'
import { z } from 'zod'

const booleano = z
  .enum(['true', 'false', '1', '0', ''])
  .optional()
  .transform((v) => v === 'true' || v === '1')

const Esquema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORTA: z.coerce.number().int().positive().default(3333),
  DATABASE_URL: z.string().optional().transform((v) => v || undefined),
  PASTA_PGLITE: z.string().default('./.dados/pglite'),
  JWT_SECRET: z.string().optional().transform((v) => v || undefined),
  CORS_ORIGENS: z.string().default('http://localhost:5173'),
  SEMEAR_DEMO: booleano,
  SIMULAR_FILAS: booleano,
  ORS_API_KEY: z.string().optional().transform((v) => v || undefined),
  ANTHROPIC_API_KEY: z.string().optional().transform((v) => v || undefined),
  ANTHROPIC_MODELO: z.string().default('claude-opus-5-5'),
  OPENAI_API_KEY: z.string().optional().transform((v) => v || undefined),
  OPENAI_MODELO: z.string().default('gpt-5.5'),
  LOG_NIVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
})

export type Config = z.infer<typeof Esquema> & { JWT_SECRET: string; jwtGerado: boolean }

export function lerConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const config = Esquema.parse(env)
  if (config.JWT_SECRET && config.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET precisa ter pelo menos 32 caracteres.')
  }
  if (!config.JWT_SECRET && config.NODE_ENV === 'production') {
    throw new Error('Defina JWT_SECRET em produção.')
  }
  // Sem DATABASE_URL, o PGlite grava no disco da máquina: em contêiner ou na Vercel, os dados somem.
  if (!config.DATABASE_URL && config.NODE_ENV === 'production') {
    throw new Error('Defina DATABASE_URL em produção (PostgreSQL, por exemplo o Neon).')
  }
  // Em desenvolvimento, sem segredo definido, gera um a cada início (os logins caem ao reiniciar).
  return {
    ...config,
    JWT_SECRET: config.JWT_SECRET ?? randomBytes(32).toString('hex'),
    jwtGerado: !config.JWT_SECRET,
  }
}

/** Carrega o .env, se existir (Node 24 faz isso sem biblioteca). */
export function carregarArquivoEnv(): void {
  try {
    process.loadEnvFile()
  } catch {
    // Sem .env: segue com as variáveis do ambiente.
  }
}
