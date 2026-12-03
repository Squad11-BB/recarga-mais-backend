import type { ServicoRotas } from '../../application/portas.js'
import type { Coordenada, RotaDetalhada } from '../../domain/contratos.js'
import { distanciaKm } from '../../domain/geo.js'

/** Ruas não são retas: a distância real fica, em média, uns 35% acima da linha reta. */
export const FATOR_SINUOSIDADE = 1.35
/** Velocidade média urbana usada na estimativa. */
export const VELOCIDADE_MEDIA_KMH = 28

/**
 * Alternativa sem serviço externo: distância em linha reta × fator de sinuosidade.
 * Usada quando não há chave do serviço de rotas ou quando ele passa de 1,2 s.
 */
export function criarRotasEstimadas(): ServicoRotas {
  const estimar = (a: Coordenada, b: Coordenada) => {
    const km = distanciaKm(a, b) * FATOR_SINUOSIDADE
    return { distanciaKm: km, duracaoMin: (km / VELOCIDADE_MEDIA_KMH) * 60 }
  }
  return {
    fonte: 'ESTIMADO',
    async calcularMatriz(origem, destinos) {
      return destinos.map((d) => estimar(origem, d))
    },
    async calcularRota(origem, destino): Promise<RotaDetalhada> {
      const { distanciaKm: km, duracaoMin } = estimar(origem, destino)
      return {
        distanciaKm: Math.round(km * 10) / 10,
        duracaoMin: Math.round(duracaoMin),
        geometria: [
          [origem.lat, origem.lng],
          [destino.lat, destino.lng],
        ],
        passos: [],
        fonte: 'ESTIMADO',
      }
    },
  }
}
