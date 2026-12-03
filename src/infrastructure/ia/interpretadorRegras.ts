import type { InterpretacaoVoz } from '../../application/portas.js'
import { normalizarBusca } from '../banco/semente.js'

// Assistente de voz sem IA: entende por palavras-chave.
// É o modo padrão (sem OPENAI_API_KEY) e o plano B quando a IA falha ou demora.
// O texto chega sem acento e em minúsculas (normalizarBusca), por isso as expressões não têm acento.

const PEDIDO_DE_POSTO = /\b(carreg\w*|recarg\w*|postos?|eletropostos?|bateria|tomada|plug\w*)\b/

const SAUDACAO = /^(?:por favor|ola|oi|ei|hey|bom dia|boa tarde|boa noite)\s+/

// Jeitos de pedir um destino: "me leva para", "leva eu no", "quero ir pro", "vou para",
// "tô indo pro", "como chego no", "me mostra o caminho até"...
// As opções mais longas vêm antes: "vou ir" precisa ganhar de "vou".
const PREFIXO_DESTINO = new RegExp(
  '^(?:' +
    [
      '(?:me\\s+)?(?:leva|levar|leve)(?:\\s+(?:eu|a gente|nos))?',
      '(?:eu\\s+)?(?:quero|queria|vou|preciso|tenho que|gostaria de)\\s+(?:ir|chegar)',
      '(?:eu\\s+)?(?:to|tou|estou|tamo|estamos)\\s+indo',
      '(?:eu\\s+)?vou',
      'como\\s+(?:eu\\s+)?(?:chego|faco\\s+(?:para|pra)\\s+chegar)',
      'me\\s+(?:guia|guie|mostra o caminho|mostre o caminho)',
      'tra[cç]ar?\\s+(?:a\\s+|uma\\s+)?rota',
      '(?:a\\s+)?rota',
      'caminho',
      'navegar|navega|ir|vamos|bora|partiu|seguir|segue|destino',
    ].join('|') +
    ')(?:\\s+(?:para|pra|pro|pros|pras|ate|ao|a|em|no|na|o))?\\s+',
)

const ARTIGO_INICIAL = /^(?:o|a|os|as|no|na|nos|nas|ao|aos|pro|pra|para|ate)\s+/

// O que vem depois do lugar e não faz parte do nome:
// "o aeroporto MAS PRECISO CARREGAR ANTES", "o marco zero PASSANDO NUM POSTO".
const RESTO_DA_FRASE =
  /\s+(?:mas|porque|pois|que|antes|depois|passando|agora|rapido|urgente|e\s+(?:preciso|quero|tenho|vou|depois|antes)|(?:preciso|tenho que|vou)\s+(?:carregar|recarregar|abastecer)|(?:para|pra)\s+(?:carregar|recarregar))\b.*$/

/** Tira "me leva para", artigos, pontuação e o resto da frase: sobra o nome do lugar. */
export function limparDestino(texto: string): string {
  let t = normalizarBusca(texto)
    .replace(/[.,!?;:"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  t = t.replace(SAUDACAO, '')
  t = t.replace(PREFIXO_DESTINO, '')
  t = t.replace(ARTIGO_INICIAL, '')
  t = t.replace(RESTO_DA_FRASE, '')
  return t.replace(/\s+por favor$/, '').trim()
}

export function interpretarPorRegras(texto: string): InterpretacaoVoz {
  const t = normalizarBusca(texto).replace(/[.,!?;:"']/g, ' ').replace(/\s+/g, ' ').trim()
  if (!t) return { intencao: 'NAO_ENTENDI', destino: null, resposta: null }

  const pedePosto = PEDIDO_DE_POSTO.test(t)
  const pedeDestino = PREFIXO_DESTINO.test(t.replace(SAUDACAO, ''))
  if (pedePosto && !pedeDestino) return { intencao: 'RECOMENDAR_POSTO', destino: null, resposta: null }

  const destino = limparDestino(texto)
  if (!destino) {
    return pedePosto
      ? { intencao: 'RECOMENDAR_POSTO', destino: null, resposta: null }
      : { intencao: 'NAO_ENTENDI', destino: null, resposta: null }
  }
  return {
    intencao: 'IR_PARA_DESTINO',
    destino,
    resposta: null,
    // Se o lugar não estiver no cadastro: quem pediu posto recebe a recomendação; quem não usou
    // nenhum jeito de pedir destino ("me conta uma piada") provavelmente falou de outro assunto.
    seNaoAchar: pedePosto ? 'RECOMENDAR_POSTO' : pedeDestino ? 'DESTINO_NAO_ENCONTRADO' : 'FORA_DO_ESCOPO',
  }
}
