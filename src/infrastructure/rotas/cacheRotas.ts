import type { Logger } from 'pino'
import type { ServicoRotas } from '../../application/portas.js'
import type { Coordenada, RotaDetalhada } from '../../domain/contratos.js'
import type { Rota } from '../../domain/regras.js'
import { emSegundoPlano } from '../segundoPlano.js'

/** Quanto tempo um resultado vale. As ruas não mudam; o que muda é a posição do motorista. */
const VALIDADE_MS = 15 * 60_000
/** Tempo máximo do pedido em segundo plano ao serviço de rotas. */
const LIMITE_FUNDO_MS = 10_000
const MAX_ITENS = 5_000

// A origem é arredondada em ~110 m: quem está no mesmo quarteirão aproveita o mesmo cálculo.
const chaveOrigem = (c: Coordenada) => `${c.lat.toFixed(3)},${c.lng.toFixed(3)}`
const chaveDestino = (c: Coordenada) => `${c.lat.toFixed(5)},${c.lng.toFixed(5)}`

class Memoria<T> {
  private itens = new Map<string, { valor: T; ate: number }>()
  ler(chave: string): T | undefined {
    const item = this.itens.get(chave)
    if (!item) return undefined
    if (item.ate < Date.now()) {
      this.itens.delete(chave)
      return undefined
    }
    return item.valor
  }
  gravar(chave: string, valor: T) {
    if (this.itens.size >= MAX_ITENS) this.itens.delete(this.itens.keys().next().value as string)
    this.itens.set(chave, { valor, ate: Date.now() + VALIDADE_MS })
  }
}

/** Espera a promessa, mas desiste quando o sinal de quem pediu é cancelado. A promessa segue rodando. */
function esperarAte<T>(promessa: Promise<T>, sinal: AbortSignal): Promise<T> {
  if (sinal.aborted) return Promise.reject(sinal.reason)
  return new Promise<T>((resolver, rejeitar) => {
    const desistir = () => rejeitar(sinal.reason)
    sinal.addEventListener('abort', desistir, { once: true })
    promessa.then(
      (v) => {
        sinal.removeEventListener('abort', desistir)
        resolver(v)
      },
      (e) => {
        sinal.removeEventListener('abort', desistir)
        rejeitar(e)
      },
    )
  })
}

/**
 * Guarda as respostas do serviço de rotas por 15 minutos.
 *
 * O serviço gratuito (OpenRouteService, na Alemanha) leva de 1 a 2 s para responder daqui,
 * e a recomendação só espera 1,2 s. Por isso, quando quem pediu desiste, o pedido continua em
 * segundo plano e o resultado fica guardado: o próximo cálculo no mesmo lugar já sai com as
 * rotas reais. `/rotas/preparar` usa isso para adiantar o cálculo enquanto o motorista escolhe
 * o destino.
 */
export function comCache(servico: ServicoRotas, log: Logger): ServicoRotas {
  const trechos = new Memoria<Rota>()
  const rotas = new Memoria<RotaDetalhada>()
  const emAndamento = new Map<string, Promise<unknown>>()

  function umaVez<T>(chave: string, pedir: () => Promise<T>): Promise<T> {
    const atual = emAndamento.get(chave) as Promise<T> | undefined
    if (atual) return atual
    const nova = pedir().finally(() => emAndamento.delete(chave))
    emAndamento.set(chave, nova)
    // Ninguém mais pode estar esperando: o erro não pode derrubar o processo.
    nova.catch((erro) => log.debug({ err: erro }, 'Pedido de rotas em segundo plano falhou'))
    // Na Vercel, segura a função até o pedido terminar, mesmo que a resposta já tenha saído.
    emSegundoPlano(nova)
    return nova
  }

  return {
    fonte: servico.fonte,

    async calcularMatriz(origem, destinos, sinal) {
      const o = chaveOrigem(origem)
      const chaves = destinos.map((d) => `${o}>${chaveDestino(d)}`)
      const faltando = destinos.filter((_, i) => !trechos.ler(chaves[i]))
      if (faltando.length > 0) {
        const chaveLote = `matriz:${o}:${faltando.map(chaveDestino).join('|')}`
        const pedido = umaVez(chaveLote, async () => {
          const resultado = await servico.calcularMatriz(origem, faltando, AbortSignal.timeout(LIMITE_FUNDO_MS))
          faltando.forEach((d, i) => trechos.gravar(`${o}>${chaveDestino(d)}`, resultado[i]))
        })
        await esperarAte(pedido, sinal)
      }
      return chaves.map((c) => {
        const trecho = trechos.ler(c)
        if (!trecho) throw new Error('Rota não encontrada para um dos postos')
        return trecho
      })
    },

    async calcularRota(origem, destino, sinal) {
      const chave = `${chaveOrigem(origem)}>${chaveDestino(destino)}`
      const guardada = rotas.ler(chave)
      if (guardada) return guardada
      const pedido = umaVez(`rota:${chave}`, async () => {
        const rota = await servico.calcularRota(origem, destino, AbortSignal.timeout(LIMITE_FUNDO_MS))
        rotas.gravar(chave, rota)
        return rota
      })
      return esperarAte(pedido, sinal)
    },
  }
}
