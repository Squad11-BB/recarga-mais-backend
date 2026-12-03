import type { AtualizacaoStatus, PontoRecarga, SituacaoPonto } from '../domain/contratos.js'
import { ErroAplicacao, erros } from '../domain/erros.js'
import type { Banco } from '../infrastructure/banco/banco.js'
import type { RepositorioPontos } from '../infrastructure/banco/repositorios.js'

/** Status, fila e relatos dos pontos de recarga. */
export function criarServicoPontos(dep: { banco: Banco; pontos: RepositorioPontos }) {
  return {
    listarDoAdministrador: (administradorId: string) => dep.pontos.listarDoAdministrador(administradorId),

    /** RF19 a RF21: o administrador atualiza status e fila só dos próprios pontos. */
    async atualizarStatus(administradorId: string, atualizacoes: AtualizacaoStatus[]): Promise<PontoRecarga[]> {
      await dep.banco.transacao(async (tx) => {
        const meus = await dep.pontos.idsDoAdministrador(tx, administradorId)
        if (atualizacoes.some((a) => !meus.has(a.pontoId))) {
          throw new ErroAplicacao('AUTH-403', 'Você só pode alterar os seus pontos.', 403)
        }
        for (const a of atualizacoes) {
          await dep.pontos.registrarStatus(tx, {
            pontoId: a.pontoId,
            situacao: a.situacao,
            veiculosNaFila: a.veiculosNaFila,
            usuarioId: administradorId,
            origem: 'ESTACAO',
          })
        }
      })
      return dep.pontos.listarDoAdministrador(administradorId)
    },

    /** Relato colaborativo de fila feito por um motorista com conta. */
    async reportarFila(pontoId: string, usuarioId: string, veiculosNaFila: number): Promise<void> {
      if (!(await dep.pontos.existe(pontoId))) throw erros.naoEncontrado('Posto')
      await dep.banco.transacao(async (tx) => {
        const atual = await dep.pontos.situacaoAtual(tx, pontoId)
        // O relato não tira um ponto de manutenção: isso é com a estação.
        if (atual === 'MANUTENCAO') {
          throw new ErroAplicacao('PNT-409', 'Este posto está em manutenção.', 409)
        }
        let situacao: SituacaoPonto
        if (veiculosNaFila > 0) situacao = 'EM_FILA'
        else situacao = atual === 'EM_FILA' || atual === null ? 'LIVRE' : atual
        await dep.pontos.registrarRelato(tx, pontoId, usuarioId, veiculosNaFila)
        await dep.pontos.registrarStatus(tx, { pontoId, situacao, veiculosNaFila, usuarioId, origem: 'MOTORISTA' })
      })
    },
  }
}
