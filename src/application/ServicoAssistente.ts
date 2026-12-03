import type { Logger } from 'pino'
import type { Destino, RespostaAssistente } from '../domain/contratos.js'
import type { repositorioDestinos } from '../infrastructure/banco/repositorios.js'
import { interpretarPorRegras, limparDestino } from '../infrastructure/ia/interpretadorRegras.js'
import type { InterpretacaoVoz, InterpretadorVoz } from './portas.js'
import { comTempoLimite } from './tempoLimite.js'

/** O motorista está esperando a resposta falada: acima disso, vale o plano B por palavras-chave. */
export const LIMITE_ASSISTENTE_MS = 4000

export const FRASES = {
  postos: 'Certo, vou procurar o melhor posto para o seu carro.',
  destino: (nome: string) => `Certo, ${nome}. Vou procurar o melhor posto para você.`,
  destinoNaoEncontrado: 'Não encontrei esse destino. Fale de novo ou escolha um atalho.',
  foraDoEscopo: 'Posso ajudar só com rotas e postos de recarga. Diga para onde você vai ou peça um posto.',
  naoEntendi: 'Não entendi. Diga para onde você vai ou peça um posto de recarga.',
}

/**
 * Confere a frase sugerida pela IA antes de falar: curta, sem números (que poderiam ser
 * tempos ou distâncias inventados) e sem links. Se não passar, usa a frase padrão.
 */
export function fraseSegura(sugerida: string | null, padrao: string): string {
  const t = sugerida?.trim() ?? ''
  if (!t || t.length > 160 || /\d/.test(t) || /https?:|www\./i.test(t)) return padrao
  return t
}

export function criarServicoAssistente(dep: {
  interpretador: InterpretadorVoz
  destinos: ReturnType<typeof repositorioDestinos>
  log: Logger
}) {
  async function entender(texto: string, sinal?: AbortSignal): Promise<{ i: InterpretacaoVoz; fonte: 'IA' | 'REGRAS' }> {
    if (!dep.interpretador.disponivel) return { i: interpretarPorRegras(texto), fonte: 'REGRAS' }
    try {
      const i = await comTempoLimite((s) => dep.interpretador.interpretar(texto, s), LIMITE_ASSISTENTE_MS, sinal)
      return { i, fonte: 'IA' }
    } catch (erro) {
      dep.log.warn({ err: erro }, 'Assistente por IA indisponível; usando palavras-chave')
      return { i: interpretarPorRegras(texto), fonte: 'REGRAS' }
    }
  }

  return {
    async interpretar(texto: string, sinal?: AbortSignal): Promise<RespostaAssistente> {
      const { i, fonte } = await entender(texto, sinal)

      switch (i.intencao) {
        case 'RECOMENDAR_POSTO':
          return { intencao: 'RECOMENDAR_POSTO', destinos: [], resposta: FRASES.postos, fonte }

        case 'IR_PARA_DESTINO': {
          // O destino sempre vem do nosso cadastro de lugares, nunca da imaginação da IA.
          const nome = limparDestino(i.destino ?? '')
          const destinos: Destino[] = nome ? await dep.destinos.buscar(nome, null) : []
          if (destinos.length === 0) {
            if (i.seNaoAchar === 'RECOMENDAR_POSTO') {
              return { intencao: 'RECOMENDAR_POSTO', destinos: [], resposta: FRASES.postos, fonte }
            }
            if (i.seNaoAchar === 'FORA_DO_ESCOPO') {
              return { intencao: 'FORA_DO_ESCOPO', destinos: [], resposta: FRASES.foraDoEscopo, fonte }
            }
            return { intencao: 'NAO_ENTENDI', destinos: [], resposta: FRASES.destinoNaoEncontrado, fonte }
          }
          return { intencao: 'IR_PARA_DESTINO', destinos, resposta: FRASES.destino(destinos[0].nome), fonte }
        }

        case 'FORA_DO_ESCOPO':
          return { intencao: 'FORA_DO_ESCOPO', destinos: [], resposta: fraseSegura(i.resposta, FRASES.foraDoEscopo), fonte }

        default:
          return { intencao: 'NAO_ENTENDI', destinos: [], resposta: fraseSegura(i.resposta, FRASES.naoEntendi), fonte }
      }
    },
  }
}
