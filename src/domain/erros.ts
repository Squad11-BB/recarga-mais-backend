/**
 * Erro esperado da aplicação. Vira uma resposta { codigo, mensagem } com o status HTTP.
 * O código permite achar o problema no app, no servidor e nos registros.
 */
export class ErroAplicacao extends Error {
  readonly codigo: string
  readonly status: number

  constructor(codigo: string, mensagem: string, status = 400) {
    super(mensagem)
    this.name = 'ErroAplicacao'
    this.codigo = codigo
    this.status = status
  }
}

export const erros = {
  naoAutenticado: () => new ErroAplicacao('AUTH-401', 'Entre na sua conta para continuar.', 401),
  semPermissao: () => new ErroAplicacao('AUTH-403', 'Você não tem acesso a esta área.', 403),
  credenciaisInvalidas: () => new ErroAplicacao('AUTH-001', 'E-mail ou senha incorretos.', 401),
  emailEmUso: () => new ErroAplicacao('AUTH-002', 'Já existe uma conta com este e-mail.', 409),
  naoEncontrado: (oque: string) => new ErroAplicacao('API-404', `${oque} não encontrado.`, 404),
}
