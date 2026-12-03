import Anthropic from '@anthropic-ai/sdk'
import { z } from 'zod'
import type { DadosExplicacao, Explicador } from '../../application/portas.js'

// Prompt PR-04 da Entrega Parcial, adaptado à escolha por adequação ao veículo.
const SISTEMA = `Você escreve explicações curtas para o app Recarga+, em português do Brasil.
O app recomenda postos de recarga para carros elétricos. As regras já tiraram os postos incompatíveis,
fora de alcance ou em manutenção; entre os que sobraram, foi escolhido o posto descrito nos dados.

Explique por que esse posto foi escolhido usando SOMENTE os dados enviados.
1. Não invente, não estime e não arredonde números. Cite cada número exatamente como aparece nos dados.
2. No máximo 3 frases e 280 caracteres.
3. Cite o nome do posto exatamente como aparece em "posto".
4. Se "criterio" for "IA", comece pelo motivo de ele ser o mais adequado ao carro (use "fatores").
   Se for "TEMPO_TOTAL", comece pelo tempo total.
5. Sem jargão. Se "desatualizado" for true, avise que a fila pode ter mudado.
6. Sem promessa de disponibilidade, preço ou conselho de segurança.
7. Em "numerosCitados", liste todos os números que aparecem no texto.`

const FORMATO = {
  type: 'object',
  properties: {
    texto: { type: 'string' },
    numerosCitados: { type: 'array', items: { type: 'number' } },
  },
  required: ['texto', 'numerosCitados'],
  additionalProperties: false,
} as const

const RespostaSchema = z.object({ texto: z.string(), numerosCitados: z.array(z.number()) })

/**
 * Explicação por IA (Claude). O texto é conferido por quem chama antes de aparecer.
 * Recebe só números do cálculo e nomes de postos: nunca localização, e-mail ou dados de pessoas.
 */
export function criarExplicadorClaude(opcoes: { chave: string; modelo: string; tempoLimiteMs: number }): Explicador {
  const cliente = new Anthropic({ apiKey: opcoes.chave })

  return {
    disponivel: true,
    async explicar(dados: DadosExplicacao, sinal: AbortSignal) {
      const resposta = await cliente.beta.messages.create(
        {
          model: opcoes.modelo,
          max_tokens: 2000,
          // Tarefa curta e sensível a latência: esforço baixo.
          output_config: { effort: 'low', format: { type: 'json_schema', schema: FORMATO } },
          // Se o modelo recusar por engano, o próprio servidor da API tenta outro modelo.
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          system: SISTEMA,
          messages: [{ role: 'user', content: `<dados>${JSON.stringify(dados)}</dados>` }],
        },
        // Sem novas tentativas: o limite de 3 s vale para a chamada inteira.
        { timeout: opcoes.tempoLimiteMs, maxRetries: 0, signal: sinal },
      )

      if (resposta.stop_reason === 'refusal') throw new Error('A IA recusou o pedido')
      if (resposta.stop_reason === 'max_tokens') throw new Error('Resposta da IA cortada')
      const bloco = resposta.content.find((b) => b.type === 'text')
      if (!bloco || bloco.type !== 'text') throw new Error('Resposta da IA sem texto')
      return RespostaSchema.parse(JSON.parse(bloco.text))
    },
  }
}

/** Sem chave configurada: a explicação é sempre o texto padrão. */
export const explicadorDesligado: Explicador = {
  disponivel: false,
  async explicar() {
    throw new Error('Explicação por IA desligada (sem ANTHROPIC_API_KEY)')
  },
}
