import type { Logger } from 'pino'
import type { Explicacao, ItemRecomendacao, Recomendacao } from '../domain/contratos.js'
import { erros } from '../domain/erros.js'
import type { RepositorioRecomendacoes } from '../infrastructure/banco/repositorios.js'
import { conferirExplicacao, textoPadrao } from '../infrastructure/ia/conferirExplicacao.js'
import type { DadosExplicacao, Explicador } from './portas.js'
import { comTempoLimite } from './tempoLimite.js'

/** Se a IA de texto demorar mais de 3 s, aparece o texto padrão (seção 4 do documento). */
export const LIMITE_EXPLICACAO_MS = 3000

export function montarDados(
  item: ItemRecomendacao,
  criterio: Recomendacao['criterio'],
  alternativa: ItemRecomendacao | undefined,
): DadosExplicacao {
  return {
    posto: item.ponto.nome,
    criterio: criterio === 'IA' && item.adequacao ? 'IA' : 'TEMPO_TOTAL',
    tempoTotalMin: item.tempoTotalMin,
    tempoDeslocamentoMin: item.tempoDeslocamentoMin,
    tempoEsperaMin: item.tempoEsperaMin,
    tempoRecargaMin: item.tempoRecargaMin,
    nivelChegadaPct: item.nivelChegadaPct,
    potenciaEfetivaKW: item.potenciaEfetivaKW,
    desatualizado: item.desatualizado,
    notaAdequacao: item.adequacao?.nota ?? null,
    fatores: (item.adequacao?.fatores ?? []).filter((f) => f.impacto !== 'NEUTRO').map((f) => f.texto),
    alternativa: alternativa ? { posto: alternativa.ponto.nome, tempoTotalMin: alternativa.tempoTotalMin } : null,
  }
}

export function criarServicoExplicacao(dep: {
  recomendacoes: RepositorioRecomendacoes
  explicador: Explicador
  log: Logger
}) {
  return {
    async explicar(recomendacaoId: string, pontoId: string, sinal?: AbortSignal): Promise<Explicacao> {
      const recomendacao = await dep.recomendacoes.buscar(recomendacaoId)
      const item = recomendacao?.itens.find((i) => i.ponto.id === pontoId)
      if (!recomendacao || !item) throw erros.naoEncontrado('Recomendação')

      const alternativa = recomendacao.itens.find((i) => i.ponto.id !== pontoId)
      const dados = montarDados(item, recomendacao.criterio, alternativa)
      const padrao: Explicacao = { texto: textoPadrao(dados), geradoPorIA: false }
      if (!dep.explicador.disponivel) return padrao

      try {
        const resposta = await comTempoLimite((s) => dep.explicador.explicar(dados, s), LIMITE_EXPLICACAO_MS, sinal)
        const problema = conferirExplicacao(resposta.texto, resposta.numerosCitados, dados)
        if (problema) {
          // Texto descartado: aparece o padrão, sem mensagem de erro para o motorista.
          dep.log.warn({ problema, recomendacaoId }, 'Explicação da IA descartada pelo conferidor')
          return padrao
        }
        return { texto: resposta.texto.trim(), geradoPorIA: true }
      } catch (erro) {
        dep.log.warn({ err: erro, recomendacaoId }, 'Explicação por IA indisponível; usando texto padrão')
        return padrao
      }
    },
  }
}
