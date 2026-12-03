import type { AtualizacaoStatus, DadosPonto, PontoRecarga, SituacaoPonto } from '../domain/contratos.js'
import { ErroAplicacao, erros } from '../domain/erros.js'
import type { Banco, Executor } from '../infrastructure/banco/banco.js'
import type { RepositorioPontos } from '../infrastructure/banco/repositorios.js'

/** Cadastro, status, fila e relatos dos pontos de recarga. */
export function criarServicoPontos(dep: { banco: Banco; pontos: RepositorioPontos }) {
  /** Ponto de outro administrador, ou já desativado, responde como não encontrado. */
  async function exigirDono(tx: Executor, administradorId: string, pontoId: string): Promise<void> {
    const meus = await dep.pontos.idsDoAdministrador(tx, administradorId)
    if (!meus.has(pontoId)) throw erros.naoEncontrado('Ponto')
  }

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

    /**
     * US22: o administrador cadastra um ponto. Ele entra livre e sem fila, com a hora registrada,
     * e já aparece no app e na tela de fila e status.
     */
    async criar(administradorId: string, dados: DadosPonto): Promise<PontoRecarga> {
      const id = await dep.banco.transacao(async (tx) => {
        const novo = await dep.pontos.criar(tx, administradorId, dados)
        await dep.pontos.registrarStatus(tx, {
          pontoId: novo,
          situacao: 'LIVRE',
          veiculosNaFila: 0,
          usuarioId: administradorId,
          origem: 'ESTACAO',
        })
        return novo
      })
      return (await dep.pontos.buscarPorId(id))!
    },

    /** US22: edita nome, endereço, local, tempo médio e conectores de um ponto próprio. */
    async atualizar(administradorId: string, pontoId: string, dados: DadosPonto): Promise<PontoRecarga> {
      await dep.banco.transacao(async (tx) => {
        await exigirDono(tx, administradorId, pontoId)
        await dep.pontos.atualizar(tx, pontoId, dados)
      })
      return (await dep.pontos.buscarPorId(pontoId))!
    },

    /** RF21: histórico de status de um ponto próprio. */
    async historico(administradorId: string, pontoId: string) {
      await exigirDono(dep.banco, administradorId, pontoId)
      return dep.pontos.historico(pontoId)
    },

    listarRede: () => dep.pontos.listarRede(),

    /** Tira um ponto próprio do app. O histórico fica guardado. */
    async desativar(administradorId: string, pontoId: string): Promise<void> {
      await dep.banco.transacao(async (tx) => {
        await exigirDono(tx, administradorId, pontoId)
        await dep.pontos.desativar(tx, pontoId)
      })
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
