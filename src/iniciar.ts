import type { Logger } from 'pino'
import type { Config } from './config.js'
import type { Banco } from './infrastructure/banco/banco.js'
import { migrar } from './infrastructure/banco/migracoes.js'
import { CONTAS_DEMO, semear } from './infrastructure/banco/semente.js'

/** Chave da trava do PostgreSQL usada ao preparar o banco. */
const TRAVA_PREPARO = 4_207_010

/**
 * Aplica as migrações e cria os dados de demonstração. Usado pelo servidor (server.ts)
 * e pela entrada da Vercel (vercel.ts). A trava faz instâncias que ligam juntas
 * esperarem a vez, em vez de tentarem criar as mesmas tabelas ao mesmo tempo.
 */
export async function prepararBanco(banco: Banco, config: Config, log: Logger): Promise<void> {
  await banco.comTrava(TRAVA_PREPARO, async () => {
    const novas = await migrar(banco)
    if (novas.length > 0) log.info({ migracoes: novas }, 'Migrações aplicadas')
    const { demoCriada } = await semear(banco, config.SEMEAR_DEMO)
    if (demoCriada) {
      log.info(
        { contas: [CONTAS_DEMO.motorista.email, CONTAS_DEMO.administrador.email, CONTAS_DEMO.operador.email] },
        'Dados de demonstração criados (senha das contas no README)',
      )
    }
  })
}
