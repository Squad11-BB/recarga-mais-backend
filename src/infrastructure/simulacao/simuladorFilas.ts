import type { Logger } from 'pino'
import type { SituacaoPonto } from '../../domain/contratos.js'
import type { Banco } from '../banco/banco.js'

/**
 * Dados simulados: de tempos em tempos, alguns postos têm a fila alterada,
 * como se as estações estivessem atualizando. Pontos em manutenção não mudam.
 * Ligue com SIMULAR_FILAS=true. Não use em produção com estações reais.
 */
export function iniciarSimuladorFilas(banco: Banco, log: Logger, intervaloMs = 120_000): () => void {
  async function passo() {
    const pontos = await banco.consultar<{ id: string; situacao: SituacaoPonto | null; fila: number | null }>(
      `SELECT p.id, s.situacao, s.veiculos_na_fila AS fila FROM ponto_recarga p
       LEFT JOIN LATERAL (SELECT situacao, veiculos_na_fila FROM status_ponto_recarga sp
                          WHERE sp.ponto_id = p.id ORDER BY atualizado_em DESC LIMIT 1) s ON true
       WHERE p.ativo ORDER BY random() LIMIT 3`,
    )
    for (const p of pontos) {
      if (p.situacao === 'MANUTENCAO') continue
      const fila = Math.max(0, Math.min(5, (p.fila ?? 0) + (Math.random() < 0.5 ? -1 : 1)))
      const situacao: SituacaoPonto = fila > 0 ? 'EM_FILA' : Math.random() < 0.5 ? 'LIVRE' : 'OCUPADO'
      await banco.consultar(
        `INSERT INTO status_ponto_recarga (ponto_id, situacao, veiculos_na_fila, origem) VALUES ($1, $2, $3, 'SIMULACAO')`,
        [p.id, situacao, fila],
      )
    }
    log.debug({ pontos: pontos.length }, 'Simulação: filas atualizadas')
  }

  const relogio = setInterval(() => {
    passo().catch((erro) => log.warn({ err: erro }, 'Simulação de filas falhou'))
  }, intervaloMs)
  relogio.unref()
  return () => clearInterval(relogio)
}
