// Contratos da API /api/v1. Este arquivo é uma cópia de
// recarga-mais-frontend/src/services/contratos.ts: mantenha os dois iguais.


export type TipoConector = 'CCS2' | 'TIPO2' | 'CHADEMO' | 'GBT'
export type SituacaoPonto = 'LIVRE' | 'OCUPADO' | 'EM_FILA' | 'MANUTENCAO'
/** EQUIPE: equipe do Recarga+, que aprova os pedidos de cadastro dos estabelecimentos (US36). */
export type Papel = 'MOTORISTA' | 'ADMINISTRADOR' | 'OPERADOR' | 'EQUIPE'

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
  /**
   * Com destino e bateria suficiente, o motorista quer carregar mesmo assim: as opções são os postos
   * perto do caminho, carregando até nivelAlvoPct, pelo menor tempo até o destino.
   */
  carregarMesmoAssim?: boolean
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
  /** Só no modo viagem (pedido com destino): o posto como parada a caminho do destino. */
  viagem?: TrechoViagem | null
}

/** O posto como parada da viagem: quanto carregar e o que falta depois dele. */
export interface TrechoViagem {
  /** Carregar até este nível: o necessário para chegar ao destino com reserva, no máximo 80%. */
  cargaAtePct: number
  distanciaAteDestinoKm: number
  tempoAteDestinoMin: number
  /** Bateria ao chegar ao destino. Nulo quando a viagem ainda vai precisar de outra parada. */
  nivelChegadaDestinoPct: number | null
  /** Paradas que ainda faltarão depois desta (estimativa). */
  paradasExtras: number
  /** Viagem inteira: até o posto + espera + recarga + até o destino (+ estimativa das paradas seguintes). */
  tempoViagemMin: number
}

/** Resumo da viagem até o destino, saindo agora com a bateria atual. */
export interface PlanoViagem {
  destino: string
  distanciaKm: number
  duracaoMin: number
  /** Bateria ao chegar sem parar (0 quando não chega). */
  nivelChegadaPct: number
  /** Chega com pelo menos 15% de bateria: segue direto, sem recarga. */
  chegaSemParar: boolean
  /** Paradas que a viagem toda deve precisar (estimativa; 0 quando chega sem parar). */
  paradasEstimadas: number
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
  /**
   * Preenchido quando nenhum ponto é alcançável. NENHUM_NO_CAMINHO: modo viagem, a bateria não chega
   * ao destino e nenhum posto compatível no caminho está ao alcance.
   * NENHUM_PERTO_DO_CAMINHO: carregar mesmo assim, e nenhum posto compatível fica a até 15 min de desvio.
   */
  motivoSemPontos: 'NENHUM_ALCANCAVEL' | 'NENHUM_COMPATIVEL' | 'NENHUM_PROXIMO' | 'NENHUM_NO_CAMINHO' | 'NENHUM_PERTO_DO_CAMINHO' | null
  /**
   * Só no modo viagem (pedido com destino). Se `chegaSemParar`, não há itens: o motorista segue direto.
   * Se não, os itens são as paradas no caminho, ordenadas pelo menor tempo da viagem inteira.
   */
  viagem?: PlanoViagem | null
}

/** US39: resposta do motorista a "A recomendação ajudou?". */
export interface AvaliacaoRecomendacao {
  pontoId: string
  ajudou: boolean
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

/** Conector informado pelo administrador ao cadastrar ou editar um ponto. */
export interface ConectorInformado {
  tipo: TipoConector
  potenciaKW: number
  /** Tipo 2 é sempre AC; CCS2 e CHAdeMO são sempre DC; GB/T pode ser um ou outro. */
  correnteDC: boolean
}

/** Dados de um ponto de recarga no painel do administrador (US22). */
export interface DadosPonto {
  nome: string
  endereco: string
  localizacao: Coordenada
  tempoMedioRecargaMin: number
  conectores: ConectorInformado[]
}

export type SituacaoSolicitacao = 'PENDENTE' | 'APROVADA' | 'RECUSADA'

/** US36: pedido de cadastro como a equipe do Recarga+ vê. */
export interface SolicitacaoRecebida extends SolicitacaoCadastroEstabelecimento {
  id: string
  situacao: SituacaoSolicitacao
  criadaEm: string
  analisadaEm: string | null
  motivoRecusa: string | null
}

/** US36: login criado na aprovação. A senha temporária aparece só nesta resposta. */
export interface ResultadoAprovacao {
  email: string
  senhaTemporaria: string
}

export interface AtualizacaoStatus {
  pontoId: string
  situacao: SituacaoPonto
  veiculosNaFila: number
}

/** Quem registrou o status: a estação (painel), um motorista (relato) ou a simulação. */
export type OrigemStatus = 'ESTACAO' | 'MOTORISTA' | 'SIMULACAO'

/** Um registro do histórico de status de um ponto (RF21), do mais recente para o mais antigo. */
export interface RegistroStatus {
  situacao: SituacaoPonto
  veiculosNaFila: number | null
  origem: OrigemStatus
  atualizadoEm: string
  /** Nome de quem atualizou. Nulo na simulação. */
  autor: string | null
}

/** US37: posto da rede visto pelo Operador, com a idade do dado. */
export interface PostoDaRede {
  id: string
  nome: string
  endereco: string
  situacao: SituacaoPonto
  veiculosNaFila: number | null
  atualizadoEm: string | null
  atualizadoHaMin: number | null
  /** Mais de 30 min sem atualização (RN06), ou nunca atualizado. */
  desatualizado: boolean
}

export type PeriodoMetricas = 'HOJE' | '7_DIAS' | '30_DIAS'

export interface Metricas {
  sessoesDeCarga: number
  esperaMediaMin: number
  usoDosPontosPct: number
  relatosDeFila: number
  usoPorDia: { rotulo: string; sessoes: number }[]
  postosComMaiorFila: { nome: string; esperaMin: number }[]
  /** US39: respostas a "A recomendação ajudou?" no período. */
  avaliacoes: { ajudou: number; naoAjudou: number }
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
