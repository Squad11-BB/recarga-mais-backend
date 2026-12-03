import type { Logger } from 'pino'
import { criarMotorRecomendacao } from './application/MotorRecomendacao.js'
import type { AvaliadorAdequacao, Explicador, InterpretadorVoz, ServicoRotas } from './application/portas.js'
import { LIMITE_ASSISTENTE_MS, criarServicoAssistente } from './application/ServicoAssistente.js'
import { criarServicoAvaliacao } from './application/ServicoAvaliacao.js'
import { criarServicoContas } from './application/ServicoContas.js'
import { criarServicoExplicacao } from './application/ServicoExplicacao.js'
import { criarServicoPontos } from './application/ServicoPontos.js'
import { criarServicoSolicitacoes } from './application/ServicoSolicitacoes.js'
import type { Config } from './config.js'
import type { Banco } from './infrastructure/banco/banco.js'
import {
  repositorioDestinos,
  repositorioMetricas,
  repositorioModelos,
  repositorioPontos,
  repositorioRecomendacoes,
  repositorioSolicitacoes,
  repositorioUsuarios,
} from './infrastructure/banco/repositorios.js'
import { criarAvaliadorPonderado } from './infrastructure/ia/adequacaoPonderada.js'
import { criarExplicadorClaude, explicadorDesligado } from './infrastructure/ia/explicadorClaude.js'
import { criarInterpretadorOpenAI, interpretadorDesligado } from './infrastructure/ia/interpretadorOpenAI.js'
import { comCache } from './infrastructure/rotas/cacheRotas.js'
import { criarOpenRouteService } from './infrastructure/rotas/openRouteService.js'
import { criarRotasEstimadas } from './infrastructure/rotas/rotasEstimadas.js'
import { criarServicoTokens } from './infrastructure/seguranca/tokens.js'
import { type SimulacaoFilas, simulacaoDesligada } from './infrastructure/simulacao/simuladorFilas.js'
import { LIMITE_EXPLICACAO_MS } from './application/ServicoExplicacao.js'

/** Peças que podem ser trocadas nos testes (por exemplo, um serviço de rotas lento). */
export interface Substituicoes {
  rotas?: ServicoRotas
  adequacao?: AvaliadorAdequacao
  explicador?: Explicador
  interpretador?: InterpretadorVoz
  /** Na Vercel, a simulação de filas acontece na consulta (veja simuladorFilas.ts). */
  simulacao?: SimulacaoFilas
}

/** Monta repositórios e serviços: um lugar só para ligar as camadas. */
export function criarContexto(config: Config, banco: Banco, log: Logger, subs: Substituicoes = {}) {
  const pontos = repositorioPontos(banco)
  const recomendacoes = repositorioRecomendacoes(banco)
  const usuarios = repositorioUsuarios(banco)
  const tokens = criarServicoTokens(config.JWT_SECRET)

  const rotasReserva = criarRotasEstimadas()
  const rotas = subs.rotas ?? (config.ORS_API_KEY ? comCache(criarOpenRouteService(config.ORS_API_KEY), log) : rotasReserva)
  const explicador =
    subs.explicador ??
    (config.ANTHROPIC_API_KEY
      ? criarExplicadorClaude({ chave: config.ANTHROPIC_API_KEY, modelo: config.ANTHROPIC_MODELO, tempoLimiteMs: LIMITE_EXPLICACAO_MS })
      : explicadorDesligado)

  const interpretador =
    subs.interpretador ??
    (config.OPENAI_API_KEY
      ? criarInterpretadorOpenAI({ chave: config.OPENAI_API_KEY, modelo: config.OPENAI_MODELO, tempoLimiteMs: LIMITE_ASSISTENTE_MS })
      : interpretadorDesligado)
  const destinos = repositorioDestinos(banco)

  return {
    config,
    banco,
    log,
    tokens,
    rotas,
    explicador,
    interpretador,
    simulacao: subs.simulacao ?? simulacaoDesligada,
    modelos: repositorioModelos(banco),
    destinos,
    assistente: criarServicoAssistente({ interpretador, destinos, log }),
    solicitacoes: repositorioSolicitacoes(banco),
    servicoSolicitacoes: criarServicoSolicitacoes({ banco, solicitacoes: repositorioSolicitacoes(banco), usuarios }),
    metricas: repositorioMetricas(banco),
    contas: criarServicoContas({ usuarios, tokens }),
    servicoPontos: criarServicoPontos({ banco, pontos }),
    pontos,
    motor: criarMotorRecomendacao({
      pontos,
      recomendacoes,
      rotas,
      rotasReserva,
      adequacao: subs.adequacao ?? criarAvaliadorPonderado(),
      log,
    }),
    explicacao: criarServicoExplicacao({ recomendacoes, explicador, log }),
    avaliacao: criarServicoAvaliacao({ recomendacoes }),
  }
}

export type Contexto = ReturnType<typeof criarContexto>
