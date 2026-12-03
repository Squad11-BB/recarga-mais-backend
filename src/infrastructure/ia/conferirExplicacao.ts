import type { DadosExplicacao } from '../../application/portas.js'

export const LIMITE_CARACTERES = 280
export const LIMITE_FRASES = 3

/** Números que a explicação pode citar: só os que existem no cálculo. */
export function numerosPermitidos(d: DadosExplicacao): Set<number> {
  const numeros = [
    d.tempoTotalMin,
    d.tempoDeslocamentoMin,
    d.tempoEsperaMin,
    d.tempoRecargaMin,
    d.nivelChegadaPct,
    d.potenciaEfetivaKW === null ? null : Math.round(d.potenciaEfetivaKW),
    d.notaAdequacao,
    d.notaAdequacao === null ? null : 100,
    d.alternativa?.tempoTotalMin ?? null,
    d.alternativa ? d.alternativa.tempoTotalMin - d.tempoTotalMin : null,
    ...d.fatores.flatMap(extrairNumeros),
  ]
  return new Set(numeros.filter((n): n is number => n !== null))
}

export function extrairNumeros(texto: string): number[] {
  return [...texto.matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => Number(m[0].replace(',', '.')))
}

function contarFrases(texto: string): number {
  return texto
    .split(/[.!?]+(?:\s|$)/)
    .map((f) => f.trim())
    .filter(Boolean).length
}

/**
 * Confere o texto da IA antes de mostrar. Se algo não bater, quem chama usa o texto padrão.
 * Devolve null quando está tudo certo, ou o motivo da recusa.
 */
export function conferirExplicacao(texto: string, numerosCitados: number[], dados: DadosExplicacao): string | null {
  const limpo = texto.trim()
  if (!limpo) return 'texto vazio'
  if (limpo.length > LIMITE_CARACTERES) return `mais de ${LIMITE_CARACTERES} caracteres`
  if (contarFrases(limpo) > LIMITE_FRASES) return `mais de ${LIMITE_FRASES} frases`
  const permitidos = numerosPermitidos(dados)
  const noTexto = extrairNumeros(limpo)
  const inventado = [...noTexto, ...numerosCitados].find((n) => !permitidos.has(n))
  if (inventado !== undefined) return `número que não existe no cálculo: ${inventado}`
  if (!limpo.includes(dados.posto)) return 'não cita o posto recomendado'
  return null
}

/** Texto de reserva, montado só com os números do cálculo. */
export function textoPadrao(d: DadosExplicacao): string {
  const motivo = d.criterio === 'IA' ? 'é o mais adequado ao seu carro' : 'tem o menor tempo total'
  return `Este posto ${motivo}: ${d.tempoDeslocamentoMin} min de viagem, ${d.tempoEsperaMin} min de espera e ${d.tempoRecargaMin} min de recarga.`
}
