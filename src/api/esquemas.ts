// Validação de tudo que chega do cliente. Nada passa para a aplicação sem conferir.

import { z } from 'zod'

// Mensagens de validação em português.
z.config(z.locales.pt())

const tipoConector = z.enum(['CCS2', 'TIPO2', 'CHADEMO', 'GBT'])
const situacao = z.enum(['LIVRE', 'OCUPADO', 'EM_FILA', 'MANUTENCAO'])

export const coordenada = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
})

export const login = z.object({
  email: z.string().trim().email('Informe um e-mail válido.').max(200),
  senha: z.string().min(1, 'Digite sua senha.').max(200),
})

export const cadastro = z.object({
  nome: z.string().trim().min(2, 'Informe seu nome.').max(120),
  email: z.string().trim().email('Informe um e-mail válido.').max(200),
  senha: z.string().min(8, 'A senha precisa ter pelo menos 8 caracteres.').max(200),
})

export const consentimento = z.object({ concedido: z.boolean() })

export const solicitacaoRecomendacao = z.object({
  origem: coordenada,
  veiculo: z.object({
    modeloId: z.string().max(80).nullable(),
    capacidadeBateriaKWh: z.number().min(10).max(250),
    consumoKWhPorKm: z.number().min(0.05).max(0.6),
    potenciaMaxACkW: z.number().min(1).max(50),
    potenciaMaxDCkW: z.number().min(1).max(400),
    conectores: z.array(tipoConector).min(1).max(4),
    // Bateria em 0, 100 e 101: só inteiros de 0 a 100 (testes da US do épico E02).
    nivelBateriaPct: z.number().int().min(0).max(100),
  }),
  nivelAlvoPct: z.number().int().min(1).max(100),
  raioBuscaKm: z.number().min(1).max(100),
  destino: z.object({ nome: z.string().max(200), localizacao: coordenada }).optional(),
  carregarMesmoAssim: z.boolean().optional(),
})

export const prepararRotas = z.object({ origem: coordenada })

export const explicacao = z.object({ pontoId: z.string().uuid() })

export const avaliacao = z.object({ pontoId: z.string().uuid(), ajudou: z.boolean() })

/** Texto transcrito pelo navegador. Só o texto vai para a IA. */
export const assistente = z.object({ texto: z.string().trim().min(1, 'Fale alguma coisa.').max(300) })

export const buscaDestinos = z.object({
  q: z.string().trim().max(100).default(''),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
})

export const destino = z.object({
  id: z.string().min(1).max(80),
  nome: z.string().min(1).max(200),
  endereco: z.string().max(300),
  localizacao: coordenada,
})

export const buscaPontos = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  raioKm: z.coerce.number().min(1).max(100).default(25),
})

export const buscaRota = z.object({
  origemLat: z.coerce.number().min(-90).max(90),
  origemLng: z.coerce.number().min(-180).max(180),
  destinoLat: z.coerce.number().min(-90).max(90),
  destinoLng: z.coerce.number().min(-180).max(180),
})

export const relatoFila = z.object({ veiculosNaFila: z.number().int().min(0).max(30) })

export const atualizacaoStatus = z.object({
  atualizacoes: z
    .array(
      z.object({
        pontoId: z.string().uuid(),
        situacao,
        veiculosNaFila: z.number().int().min(0).max(50),
      }),
    )
    .min(1)
    .max(100),
})

/** Corrente que cada tipo admite: Tipo 2 é AC, CCS2 e CHAdeMO são DC, GB/T tem as duas versões. */
export const CORRENTE_DO_TIPO: Record<z.infer<typeof tipoConector>, 'AC' | 'DC' | 'AMBAS'> = {
  TIPO2: 'AC',
  CCS2: 'DC',
  CHADEMO: 'DC',
  GBT: 'AMBAS',
}

const conectorInformado = z
  .object({
    tipo: tipoConector,
    potenciaKW: z.number().min(2, 'A potência mínima é 2 kW.').max(400, 'A potência máxima é 400 kW.'),
    correnteDC: z.boolean(),
  })
  .refine(
    (c) => CORRENTE_DO_TIPO[c.tipo] === 'AMBAS' || (CORRENTE_DO_TIPO[c.tipo] === 'DC') === c.correnteDC,
    'A corrente não combina com o tipo do conector.',
  )
  // Carregadores AC vão até 43 kW.
  .refine((c) => c.correnteDC || c.potenciaKW <= 43, 'Conector AC vai até 43 kW.')

/** US22: cadastro e edição de um ponto pelo administrador. */
export const dadosPonto = z.object({
  nome: z.string().trim().min(2, 'Informe o nome do ponto.').max(120),
  endereco: z.string().trim().min(5, 'Informe o endereço.').max(300),
  localizacao: coordenada,
  tempoMedioRecargaMin: z.number().int().min(5, 'O tempo médio mínimo é 5 min.').max(240, 'O tempo médio máximo é 240 min.'),
  conectores: z.array(conectorInformado).min(1, 'Informe pelo menos um conector.').max(20),
})

export const idPonto = z.string().uuid()

/** US36: análise dos pedidos de cadastro pela equipe. */
export const situacaoSolicitacao = z.object({
  situacao: z.enum(['PENDENTE', 'APROVADA', 'RECUSADA']).default('PENDENTE'),
})

export const recusa = z.object({
  motivo: z.string().trim().min(5, 'Explique o motivo da recusa (pelo menos 5 letras).').max(300),
})

export const periodoMetricas =z.object({ periodo: z.enum(['HOJE', '7_DIAS', '30_DIAS']).default('7_DIAS') })

const somenteDigitos = (v: string) => v.replace(/\D/g, '')

/** Valida CNPJ pelos dígitos verificadores. */
export function cnpjValido(cnpj: string): boolean {
  const d = somenteDigitos(cnpj)
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false
  const calcular = (base: string, pesos: number[]) => {
    const resto = base.split('').reduce((s, n, i) => s + Number(n) * pesos[i], 0) % 11
    return resto < 2 ? 0 : 11 - resto
  }
  const p1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
  const dv1 = calcular(d.slice(0, 12), p1)
  const dv2 = calcular(d.slice(0, 12) + dv1, [6, ...p1])
  return d.endsWith(`${dv1}${dv2}`)
}

export const solicitacaoCadastro = z.object({
  nomeEstabelecimento: z.string().trim().min(2, 'Informe o nome do estabelecimento.').max(200),
  cnpj: z.string().refine(cnpjValido, 'Informe um CNPJ válido.').transform(somenteDigitos),
  telefone: z
    .string()
    .transform(somenteDigitos)
    .refine((v) => v.length >= 10 && v.length <= 11, 'Informe o telefone com DDD.'),
  endereco: z.string().trim().min(5, 'Informe o endereço.').max(300),
  nomeResponsavel: z.string().trim().min(2, 'Informe o nome do responsável.').max(120),
  emailResponsavel: z.string().trim().email('Informe um e-mail válido.').max(200),
  quantidadePontos: z.number().int().min(1).max(200),
  conectores: z.array(tipoConector).min(1, 'Escolha pelo menos um conector.').max(4),
})
