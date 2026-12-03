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
  /**
   * Executa `fn` com uma trava do PostgreSQL: duas instâncias da API (Vercel) não fazem
   * a mesma coisa ao mesmo tempo, por exemplo criar as tabelas.
   */
  comTrava<T>(chave: number, fn: () => Promise<T>): Promise<T>
}

export interface OpcoesBanco {
  /** Conexões abertas por instância. Na Vercel, poucas: cada instância abre as suas. */
  maxConexoes?: number
}

// O pg devolve bigint (count) como texto; aqui viram número.
pg.types.setTypeParser(pg.types.builtins.INT8, (v) => Number(v))
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (v) => Number(v))

function criarPostgres(url: string, opcoes: OpcoesBanco): Banco {
  const pool = new pg.Pool({ connectionString: url, max: opcoes.maxConexoes ?? 10, connectionTimeoutMillis: 3000 })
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
    async comTrava(chave, fn) {
      // Trava de transação, não de sessão: com o pooler do Neon (PgBouncer em modo transação),
      // cada comando fora de uma transação pode ir para outra conexão real, e uma trava de sessão
      // ficaria presa para sempre. Dentro da transação, a conexão real é a mesma até o COMMIT,
      // e se a instância morrer, a transação cai e a trava é solta. O trabalho usa as outras conexões.
      const cliente = await pool.connect()
      try {
        await cliente.query('BEGIN')
        // Nunca espera mais que isso pela vez: melhor falhar (e tentar no próximo pedido) que travar.
        await cliente.query(`SET LOCAL lock_timeout = '15s'`)
        await cliente.query('SELECT pg_advisory_xact_lock($1)', [chave])
        const resultado = await fn()
        await cliente.query('COMMIT')
        return resultado
      } catch (erro) {
        await cliente.query('ROLLBACK').catch(() => {})
        throw erro
      } finally {
        cliente.release()
      }
    },
    fechar: () => pool.end(),
  }
}

async function criarPglite(pasta: string | null): Promise<Banco> {
  if (pasta) await mkdir(pasta, { recursive: true })
  const db = pasta ? new PGlite(pasta) : new PGlite()
  await db.waitReady
  const filas = new Map<number, Promise<void>>()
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
    // O PGlite roda num processo só: basta uma fila por chave dentro dele.
    comTrava(chave, fn) {
      const anterior = filas.get(chave) ?? Promise.resolve()
      const atual = anterior.then(fn, fn)
      const fim = atual.then(
        () => {},
        () => {},
      )
      filas.set(chave, fim)
      void fim.then(() => {
        if (filas.get(chave) === fim) filas.delete(chave)
      })
      return atual
    },
    fechar: () => db.close(),
  }
}

/**
 * Com DATABASE_URL, usa o PostgreSQL. Sem ela, usa o PGlite (PostgreSQL embutido):
 * em `pasta` para desenvolvimento, ou só em memória (pasta = null) nos testes.
 */
export async function conectar(
  databaseUrl: string | undefined,
  pasta: string | null,
  opcoes: OpcoesBanco = {},
): Promise<Banco> {
  return databaseUrl ? criarPostgres(databaseUrl, opcoes) : criarPglite(pasta)
}

/** Executa vários comandos SQL separados por ";" (as migrações). */
export async function executarScript(executor: Executor, script: string): Promise<void> {
  for (const comando of script.split(/;\s*$/m)) {
    if (comando.trim()) await executor.consultar(comando)
  }
}
