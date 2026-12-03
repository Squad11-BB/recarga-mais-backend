import { randomInt } from 'node:crypto'
import type { ResultadoAprovacao, SituacaoSolicitacao, SolicitacaoRecebida } from '../domain/contratos.js'
import { ErroAplicacao, erros } from '../domain/erros.js'
import type { Banco, Executor } from '../infrastructure/banco/banco.js'
import type { repositorioSolicitacoes, repositorioUsuarios } from '../infrastructure/banco/repositorios.js'
import { gerarHashSenha } from '../infrastructure/seguranca/senhas.js'

// Sem letras e números que se confundem (0/O, 1/l/I): a senha é ditada ou copiada à mão.
const ALFABETO = 'abcdefghjkmnpqrstuvwxyz23456789'

/** Senha temporária legível, por exemplo "k7pm-x2qa-9rtd" (crypto, não Math.random). */
export function gerarSenhaTemporaria(): string {
  const bloco = () => Array.from({ length: 4 }, () => ALFABETO[randomInt(ALFABETO.length)]).join('')
  return `${bloco()}-${bloco()}-${bloco()}`
}

/**
 * US36: a equipe do Recarga+ analisa os pedidos de cadastro. Aprovar cria o login do
 * Administrador do estabelecimento; recusar guarda o motivo.
 */
export function criarServicoSolicitacoes(dep: {
  banco: Banco
  solicitacoes: ReturnType<typeof repositorioSolicitacoes>
  usuarios: ReturnType<typeof repositorioUsuarios>
}) {
  async function pendente(tx: Executor, id: string): Promise<SolicitacaoRecebida> {
    const pedido = await dep.solicitacoes.travar(tx, id)
    if (!pedido) throw erros.naoEncontrado('Pedido')
    if (pedido.situacao !== 'PENDENTE') {
      throw new ErroAplicacao('CAD-409', 'Este pedido já foi analisado.', 409)
    }
    return pedido
  }

  return {
    listar: (situacao: SituacaoSolicitacao) => dep.solicitacoes.listar(situacao),

    async aprovar(equipeId: string, id: string): Promise<ResultadoAprovacao> {
      const senhaTemporaria = gerarSenhaTemporaria()
      const senhaHash = await gerarHashSenha(senhaTemporaria)
      const email = await dep.banco.transacao(async (tx) => {
        const pedido = await pendente(tx, id)
        if (await dep.usuarios.emailEmUso(tx, pedido.emailResponsavel)) {
          throw new ErroAplicacao(
            'CAD-002',
            'Já existe uma conta com o e-mail do responsável. Recuse o pedido e peça outro e-mail.',
            409,
          )
        }
        const administradorId = await dep.usuarios.criarAdministrador(tx, pedido.nomeResponsavel, pedido.emailResponsavel, senhaHash)
        await dep.solicitacoes.concluir(tx, id, { situacao: 'APROVADA', analisadaPor: equipeId, administradorId })
        return pedido.emailResponsavel
      })
      return { email, senhaTemporaria }
    },

    async recusar(equipeId: string, id: string, motivo: string): Promise<void> {
      await dep.banco.transacao(async (tx) => {
        await pendente(tx, id)
        await dep.solicitacoes.concluir(tx, id, { situacao: 'RECUSADA', analisadaPor: equipeId, motivo })
      })
    },
  }
}
