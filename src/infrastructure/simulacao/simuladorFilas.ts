import type { Logger } from 'pino'
import type { SituacaoPonto } from '../../domain/contratos.js'
import type { Banco, Executor } from '../banco/banco.js'

/**
 * Dados simulados: de tempos em tempos, alguns postos têm a fila alterada,
 * como se as estações estivessem atualizando. Pontos em manutenção não mudam.
 * Ligue com SIMULAR_FILAS=true. Não use em produção com estações reais.
 */
export const INTERVALO_SIMULACAO_MS = 120_000

/** Chave da trava do PostgreSQL que impede dois passos de simulação ao mesmo tempo. */
const TRAVA_SIMULACAO = 4_207_011

/** Um passo: muda a fila de alguns postos sorteados (um décimo da rede, no mínimo 3). */
export async function simularPasso(executor: Executor): Promise<number> {
  const pontos = await executor.consultar<{ id: string; situacao: SituacaoPonto | null; fila: number | null }>(
    `SELECT p.id, s.situacao, s.veiculos_na_fila AS fila FROM ponto_recarga p
     LEFT JOIN LATERAL (SELECT situacao, veiculos_na_fila FROM status_ponto_recarga sp
                        WHERE sp.ponto_id = p.id ORDER BY atualizado_em DESC LIMIT 1) s ON true
     WHERE p.ativo ORDER BY random()
     -- Um décimo da rede por passo (no mínimo 3): com centenas de postos, cada um ainda é
     -- atualizado a cada ~20 min e a maior parte não fica com o selo "Desatualizado".
     LIMIT (SELECT greatest(3, count(*) / 10) FROM ponto_recarga WHERE ativo)`,
  )
  for (const p of pontos) {
    if (p.situacao === 'MANUTENCAO') continue
    const fila = Math.max(0, Math.min(5, (p.fila ?? 0) + (Math.random() < 0.5 ? -1 : 1)))
    const situacao: SituacaoPonto = fila > 0 ? 'EM_FILA' : Math.random() < 0.5 ? 'LIVRE' : 'OCUPADO'
    await executor.consultar(
      `INSERT INTO status_ponto_recarga (ponto_id, situacao, veiculos_na_fila, origem) VALUES ($1, $2, $3, 'SIMULACAO')`,
      [p.id, situacao, fila],
    )
  }
  return pontos.length
}

/** Servidor sempre ligado (npm run dev, Docker): um relógio dá um passo a cada intervalo. */
export function iniciarSimuladorFilas(banco: Banco, log: Logger, intervaloMs = INTERVALO_SIMULACAO_MS): () => void {
  const relogio = setInterval(() => {
    simularPasso(banco)
      .then((n) => log.debug({ pontos: n }, 'Simulação: filas atualizadas'))
      .catch((erro) => log.warn({ err: erro }, 'Simulação de filas falhou'))
  }, intervaloMs)
  relogio.unref()
  return () => clearInterval(relogio)
}

export interface SimulacaoFilas {
  /** Chamado antes de consultar postos ou recomendar. Nunca lança erro. */
  aoConsultar(): Promise<void>
}

export const simulacaoDesligada: SimulacaoFilas = { aoConsultar: async () => {} }

/**
 * Sem processo sempre ligado (Vercel), não há relógio. Quando alguém consulta os postos, o passo
 * é dado se o último passo simulado tem mais de um intervalo. A hora do último passo vem do banco,
 * porque cada instância da função tem a própria memória; a trava do PostgreSQL evita passos em dobro
 * quando dois pedidos chegam juntos.
 */
export function criarSimulacaoNaConsulta(
  banco: Banco,
  log: Logger,
  intervaloMs = INTERVALO_SIMULACAO_MS,
): SimulacaoFilas {
  // Evita ir ao banco em todo pedido: nesta instância, só confere de novo depois deste instante.
  let proximaConferencia = 0

  return {
    async aoConsultar() {
      if (Date.now() < proximaConferencia) return
      proximaConferencia = Date.now() + Math.min(30_000, intervaloMs / 4)
      try {
        const passos = await banco.transacao(async (tx) => {
          const [{ livre }] = await tx.consultar<{ livre: boolean }>(
            'SELECT pg_try_advisory_xact_lock($1) AS livre',
            [TRAVA_SIMULACAO],
          )
          if (!livre) return 0
          const [{ vencido }] = await tx.consultar<{ vencido: boolean }>(
            `SELECT coalesce(max(atualizado_em) < now() - make_interval(secs => $1), true) AS vencido
             FROM status_ponto_recarga WHERE origem = 'SIMULACAO'`,
            [intervaloMs / 1000],
          )
          return vencido ? simularPasso(tx) : 0
        })
        if (passos > 0) log.debug({ pontos: passos }, 'Simulação na consulta: filas atualizadas')
      } catch (erro) {
        // A simulação nunca pode impedir a consulta.
        log.warn({ err: erro }, 'Simulação de filas falhou')
      }
    },
  }
}
