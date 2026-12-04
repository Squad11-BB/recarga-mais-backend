import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// prompts/ guarda o histórico dos prompts; o código é quem roda. Este teste impede que os dois
// fiquem diferentes sem ninguém perceber.
const ler = (caminho: string) => readFileSync(new URL(`../${caminho}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n')

function doCodigo(arquivo: string, constante: string): string {
  const texto = ler(arquivo).match(new RegExp(`${constante}\\s*=\\s*\`([\\s\\S]*?)\``))?.[1]
  if (!texto) throw new Error(`${constante} não encontrado em ${arquivo}`)
  return texto.trim()
}

function doDocumento(arquivo: string): string {
  const texto = ler(arquivo).match(/```text\n([\s\S]*?)\n```/)?.[1]
  if (!texto) throw new Error(`Bloco de texto não encontrado em ${arquivo}`)
  return texto.trim()
}

describe('prompts/', () => {
  it('a explicação do Claude é igual à do código', () => {
    expect(doDocumento('prompts/produto/explicacao-claude.md')).toBe(
      doCodigo('src/infrastructure/ia/explicadorClaude.ts', 'SISTEMA'),
    )
  })

  it('as instruções do assistente de voz são iguais às do código', () => {
    expect(doDocumento('prompts/produto/assistente-voz-openai.md')).toBe(
      doCodigo('src/infrastructure/ia/interpretadorOpenAI.ts', 'INSTRUCOES'),
    )
  })
})
