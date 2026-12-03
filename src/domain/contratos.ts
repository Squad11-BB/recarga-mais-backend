// Contratos da API /api/v1. Este arquivo é uma cópia de
// recarga-mais-frontend/src/services/contratos.ts: mantenha os dois iguais.


export type TipoConector = 'CCS2' | 'TIPO2' | 'CHADEMO' | 'GBT'
export type SituacaoPonto = 'LIVRE' | 'OCUPADO' | 'EM_FILA' | 'MANUTENCAO'
export type Papel = 'MOTORISTA' | 'ADMINISTRADOR' | 'OPERADOR'

export interface Coordenada {
  lat: number
  lng: number
}

export interface Usuario {
  id: string
  nome: string
  email: string
  papel: Papel
}

export interface RespostaLogin {
  token: string
  usuario: Usuario
}

export interface ModeloVeiculo {
  id: string
  fabricante: string
  nome: string
  capacidadeBateriaKWh: number
  consumoKWhPorKm: number
  potenciaMaxACkW: number
  potenciaMaxDCkW: number
  conectores: TipoConector[]
}

export interface Conector {
  id: string
  tipo: TipoConector
  potenciaKW: number
  correnteDC: boolean
}

export interface PontoRecarga {
  id: string
  nome: string
  endereco: string
  localizacao: Coordenada
  conectores: Conector[]
  situacao: SituacaoPonto
  veiculosNaFila: number | null
  tempoMedioRecargaMin: number
  atualizadoEm: string | null
}

/** Veículo usado no cálculo: vem do modelo escolhido ou do cadastro manual. */
export interface VeiculoInformado {
  modeloId: string | null
  capacidadeBateriaKWh: number
  consumoKWhPorKm: number
  potenciaMaxACkW: number
  potenciaMaxDCkW: number
  conectores: TipoConector[]
  nivelBateriaPct: number
}

export interface SolicitacaoRecomendacao {
  origem: Coordenada
  veiculo: VeiculoInformado
  nivelAlvoPct: number
  raioBuscaKm: number
  destino?: { nome: string; localizacao: Coordenada }
}

/** A espera vem sempre da fila informada pela estação (RN02). */
export type FonteEspera = 'INFORMADA' | 'SEM_INFORMACAO'
/** SERVICO_ROTAS: rota real pelas ruas. ESTIMADO: linha reta × fator (sem serviço ou acima de 1,2 s). */
export type FonteDeslocamento = 'SERVICO_ROTAS' | 'ESTIMADO'

export type MotivoInvalidez = 'INCOMPATIVEL' | 'FORA_DE_ALCANCE' | 'MANUTENCAO'

/** Fator que pesou na avaliação de adequação feita pela IA. */
export interface FatorAdequacao {
  codigo: 'POTENCIA' | 'TEMPO_TOTAL' | 'MARGEM_BATERIA' | 'TIPO_RECARGA' | 'DADO_RECENTE'
  /** Frase curta para a tela, por exemplo "Usa os 60 kW que o seu carro aceita". */
  texto: string
  impacto: 'POSITIVO' | 'NEUTRO' | 'NEGATIVO'
}

/**
 * Avaliação da IA sobre o quanto o posto combina com o veículo
 * (potência aceita × potência do carregador, curva de carga, bateria e tempo total).
 */
export interface Adequacao {
  /** De 0 a 100. */
  nota: number
  fatores: FatorAdequacao[]
}

export interface ItemRecomendacao {
  posicao: number
  ponto: {
    id: string
    nome: string
    endereco: string
    localizacao: Coordenada
  }
  conector: { tipo: TipoConector; potenciaKW: number; correnteDC: boolean } | null
  /** Potência que o carro realmente usa nesse conector: o menor entre carregador e carro. */
  potenciaEfetivaKW: number | null
  distanciaKm: number
  tempoDeslocamentoMin: number
  tempoEsperaMin: number
  tempoRecargaMin: number
  tempoTotalMin: number
  nivelChegadaPct: number
  fonteEspera: FonteEspera
  veiculosNaFila: number | null
  atualizadoHaMin: number | null
  desatualizado: boolean
  valido: boolean
  motivoInvalidez: MotivoInvalidez | null
  /** Nulo quando a IA não avaliou (falha ou baixa confiança). */
  adequacao: Adequacao | null
}

export type AvisoRecomendacao = 'IA_INDISPONIVEL' | 'DESLOCAMENTO_ESTIMADO'

/**
 * Como os itens foram ordenados. IA: o posto mais adequado ao veículo, escolhido
 * entre os que passaram nas regras. TEMPO_TOTAL: alternativa quando a IA falha.
 */
export type CriterioRecomendacao = 'IA' | 'TEMPO_TOTAL'

export interface Recomendacao {
  id: string
  geradaEm: string
  fonteDeslocamento: FonteDeslocamento
  criterio: CriterioRecomendacao
  avisos: AvisoRecomendacao[]
  /** Itens válidos, já na ordem do critério (o primeiro é a melhor opção). */
  itens: ItemRecomendacao[]
  /** Preenchido quando nenhum ponto é alcançável. */
  motivoSemPontos: 'NENHUM_ALCANCAVEL' | 'NENHUM_COMPATIVEL' | 'NENHUM_PROXIMO' | null
}

export interface Explicacao {
  texto: string
  geradoPorIA: boolean
}

export interface Destino {
  id: string
  nome: string
  endereco: string
  localizacao: Coordenada
}

/** Assistente de voz: só entende pedidos de rota e de posto de recarga. */
export type IntencaoVoz = 'IR_PARA_DESTINO' | 'RECOMENDAR_POSTO' | 'FORA_DO_ESCOPO' | 'NAO_ENTENDI'

export interface RespostaAssistente {
  intencao: IntencaoVoz
  /** Lugares encontrados para o destino falado (o primeiro é o mais provável). */
  destinos: Destino[]
  /** Frase curta para o app falar em voz alta. Nunca traz números inventados. */
  resposta: string
  /** IA: entendido pelo ChatGPT. REGRAS: entendido por palavras-chave (sem IA ou com falha). */
  fonte: 'IA' | 'REGRAS'
}

export interface SolicitacaoCadastroEstabelecimento {
  nomeEstabelecimento: string
  cnpj: string
  telefone: string
  endereco: string
  nomeResponsavel: string
  emailResponsavel: string
  quantidadePontos: number
  conectores: TipoConector[]
}

export interface AtualizacaoStatus {
  pontoId: string
  situacao: SituacaoPonto
  veiculosNaFila: number
}

export type PeriodoMetricas = 'HOJE' | '7_DIAS' | '30_DIAS'

export interface Metricas {
  sessoesDeCarga: number
  esperaMediaMin: number
  usoDosPontosPct: number
  relatosDeFila: number
  usoPorDia: { rotulo: string; sessoes: number }[]
  postosComMaiorFila: { nome: string; esperaMin: number }[]
}

/** Erro padronizado da API. `codigo` permite rastrear o problema nos registros. */
export interface ErroApi {
  codigo: string
  mensagem: string
}

/** Rota detalhada até um posto (GET /rotas). */
export interface RotaDetalhada {
  distanciaKm: number
  duracaoMin: number
  /** Pontos [lat, lng] da linha da rota, na ordem do trajeto. */
  geometria: [number, number][]
  /** Instruções em ordem. Vazio quando a rota é estimada (linha reta). */
  passos: PassoRota[]
  fonte: FonteDeslocamento
}

export type Manobra =
  | 'SIGA'
  | 'ESQUERDA'
  | 'DIREITA'
  | 'LEVE_ESQUERDA'
  | 'LEVE_DIREITA'
  | 'ROTATORIA'
  | 'RETORNO'
  | 'CHEGADA'

export interface PassoRota {
  instrucao: string
  distanciaM: number
  rua: string | null
  manobra: Manobra
  /** Posição, em `geometria`, onde esta manobra acontece. */
  inicio: number
}
