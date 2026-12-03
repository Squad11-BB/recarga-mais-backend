import { mkdir } from 'node:fs/promises'
import pg from 'pg'
import { PGlite } from '@electric-sql/pglite'

/** O mínimo que os repositórios precisam do banco. Funciona igual no PostgreSQL e no PGlite. */
export interface Executor {
  consultar<T = Record<string, unknown>>(sql: string, parametros?: unknown[]): Promise<T[]>
}

export interface Banco extends Executor {
  readonly tipo: 'postgres' | 'pglite'
  transacao<T>(fn: (tx: Executor) => Promise<T>): Promise<T>
  verificar(): Promise<boolean>
  fechar(): Promise<void>
}

// O pg devolve bigint (count) como texto; aqui viram número.
pg.types.setTypeParser(pg.types.builtins.INT8, (v) => Number(v))
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (v) => Number(v))

function criarPostgres(url: string): Banco {
  const pool = new pg.Pool({ connectionString: url, max: 10, connectionTimeoutMillis: 3000 })
  const consultar = async <T>(sql: string, parametros: unknown[] = []) =>
    (await pool.query(sql, parametros)).rows as T[]
  return {
    tipo: 'postgres',
    consultar,
    async transacao(fn) {
      const cliente = await pool.connect()
      try {
        await cliente.query('BEGIN')
        const resultado = await fn({
          consultar: async <T>(sql: string, parametros: unknown[] = []) =>
            (await cliente.query(sql, parametros)).rows as T[],
        })
        await cliente.query('COMMIT')
        return resultado
      } catch (erro) {
        await cliente.query('ROLLBACK')
        throw erro
      } finally {
        cliente.release()
      }
    },
    async verificar() {
      await pool.query('SELECT 1')
      return true
    },
    fechar: () => pool.end(),
  }
}

async function criarPglite(pasta: string | null): Promise<Banco> {
  if (pasta) await mkdir(pasta, { recursive: true })
  const db = pasta ? new PGlite(pasta) : new PGlite()
  await db.waitReady
  const consultar = async <T>(sql: string, parametros: unknown[] = []) =>
    (await db.query<T>(sql, parametros)).rows
  return {
    tipo: 'pglite',
    consultar,
    transacao: (fn) =>
      db.transaction((tx) =>
        fn({ consultar: async <T>(sql: string, parametros: unknown[] = []) => (await tx.query<T>(sql, parametros)).rows }),
      ),
    async verificar() {
      await db.query('SELECT 1')
      return true
    },
    fechar: () => db.close(),
  }
}

/**
 * Com DATABASE_URL, usa o PostgreSQL. Sem ela, usa o PGlite (PostgreSQL embutido):
 * em `pasta` para desenvolvimento, ou só em memória (pasta = null) nos testes.
 */
export async function conectar(databaseUrl: string | undefined, pasta: string | null): Promise<Banco> {
  return databaseUrl ? criarPostgres(databaseUrl) : criarPglite(pasta)
}

/** Executa vários comandos SQL separados por ";" (as migrações). */
export async function executarScript(executor: Executor, script: string): Promise<void> {
  for (const comando of script.split(/;\s*$/m)) {
    if (comando.trim()) await executor.consultar(comando)
  }
}
