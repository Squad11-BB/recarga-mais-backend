import type { RespostaLogin } from '../domain/contratos.js'
import { erros } from '../domain/erros.js'
import type { repositorioUsuarios } from '../infrastructure/banco/repositorios.js'
import { conferirSenha, gerarHashSenha } from '../infrastructure/seguranca/senhas.js'
import type { ServicoTokens } from '../infrastructure/seguranca/tokens.js'

// Hash de uma senha qualquer: quando o e-mail não existe, ainda assim conferimos uma senha,
// para o tempo de resposta não revelar quais e-mails têm conta.
const HASH_FALSO = gerarHashSenha('senha-que-nao-existe')

export function criarServicoContas(dep: { usuarios: ReturnType<typeof repositorioUsuarios>; tokens: ServicoTokens }) {
  return {
    async entrar(email: string, senha: string): Promise<RespostaLogin> {
      const usuario = await dep.usuarios.buscarPorEmail(email)
      const confere = await conferirSenha(usuario?.senhaHash ?? (await HASH_FALSO), senha)
      if (!usuario || !confere) throw erros.credenciaisInvalidas()
      const { senhaHash: _, ...publico } = usuario
      void _
      return { token: await dep.tokens.emitir(publico), usuario: publico }
    },

    /** Cadastro pelo app cria sempre um Motorista. Administrador e Operador são criados pela equipe. */
    async cadastrar(nome: string, email: string, senha: string): Promise<RespostaLogin> {
      if (await dep.usuarios.buscarPorEmail(email)) throw erros.emailEmUso()
      const usuario = await dep.usuarios.criarMotorista(nome.trim(), email, await gerarHashSenha(senha))
      return { token: await dep.tokens.emitir(usuario), usuario }
    },

    registrarConsentimento: (usuarioId: string, concedido: boolean) =>
      dep.usuarios.registrarConsentimento(usuarioId, concedido),
  }
}
