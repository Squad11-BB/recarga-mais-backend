import { erros } from '../domain/erros.js'
import type { RepositorioRecomendacoes } from '../infrastructure/banco/repositorios.js'

/** US39: "A recomendação ajudou?". A resposta vira métrica para o Operador. */
export function criarServicoAvaliacao(dep: { recomendacoes: RepositorioRecomendacoes }) {
  return {
    async avaliar(recomendacaoId: string, pontoId: string, ajudou: boolean): Promise<void> {
      // Só vale para um posto que apareceu nessa recomendação.
      const rec = await dep.recomendacoes.buscar(recomendacaoId)
      if (!rec || !rec.itens.some((i) => i.ponto.id === pontoId)) throw erros.naoEncontrado('Recomendação')
      await dep.recomendacoes.avaliar(recomendacaoId, pontoId, ajudou)
    },
  }
}
