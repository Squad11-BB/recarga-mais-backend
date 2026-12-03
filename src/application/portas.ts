// Interfaces que a aplicação usa e a infraestrutura implementa.
// Assim dá para trocar o serviço de rotas ou a IA sem mexer no motor.

import type {
  Coordenada,
  FonteDeslocamento,
  ItemRecomendacao,
  RotaDetalhada,
  VeiculoInformado,
} from '../domain/contratos.js'
import type { Rota } from '../domain/regras.js'

export interface ServicoRotas {
  readonly fonte: FonteDeslocamento
  /** Distância e duração da origem até cada destino, na mesma ordem (uma chamada só: RNF03). */
  calcularMatriz(origem: Coordenada, destinos: Coordenada[], sinal: AbortSignal): Promise<Rota[]>
  /** Rota pelas ruas, com a linha para desenhar no mapa e as instruções. */
  calcularRota(origem: Coordenada, destino: Coordenada, sinal: AbortSignal): Promise<RotaDetalhada>
}

/** IA que escolhe, entre os postos aprovados pelas regras, o mais adequado ao veículo. */
export interface AvaliadorAdequacao {
  /** Devolve os mesmos itens, com `adequacao` preenchida e na ordem de adequação. Nunca inclui itens novos. */
  ranquear(itens: ItemRecomendacao[], veiculo: VeiculoInformado, nivelAlvoPct: number): Promise<ItemRecomendacao[]>
}

/** Dados do cálculo enviados para a IA escrever a explicação. Nada de dado pessoal. */
export interface DadosExplicacao {
  posto: string
  criterio: 'IA' | 'TEMPO_TOTAL'
  tempoTotalMin: number
  tempoDeslocamentoMin: number
  tempoEsperaMin: number
  tempoRecargaMin: number
  nivelChegadaPct: number
  potenciaEfetivaKW: number | null
  desatualizado: boolean
  notaAdequacao: number | null
  fatores: string[]
  alternativa: { posto: string; tempoTotalMin: number } | null
}

/** O que o assistente de voz entendeu do que o motorista falou. */
export interface InterpretacaoVoz {
  intencao: 'IR_PARA_DESTINO' | 'RECOMENDAR_POSTO' | 'FORA_DO_ESCOPO' | 'NAO_ENTENDI'
  /** Nome do lugar falado, sem "me leva para" etc. Só em IR_PARA_DESTINO. */
  destino: string | null
  /** Frase curta sugerida para falar. É conferida antes de usar. */
  resposta: string | null
  /**
   * Só no modo por palavras-chave, que não sabe se o lugar existe: o que fazer se o destino
   * não estiver no cadastro. Sem isso, vale "Não encontrei esse destino".
   */
  seNaoAchar?: 'RECOMENDAR_POSTO' | 'FORA_DO_ESCOPO' | 'DESTINO_NAO_ENCONTRADO'
}

/** Entende o texto falado. Recebe só o texto: nada de localização, e-mail ou nome. */
export interface InterpretadorVoz {
  readonly disponivel: boolean
  interpretar(texto: string, sinal: AbortSignal): Promise<InterpretacaoVoz>
}

export interface Explicador {
  readonly disponivel: boolean
  /** Texto curto com os números citados. Pode lançar erro ou demorar: quem chama aplica o tempo limite. */
  explicar(dados: DadosExplicacao, sinal: AbortSignal): Promise<{ texto: string; numerosCitados: number[] }>
}
