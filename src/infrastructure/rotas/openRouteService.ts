import type { ServicoRotas } from '../../application/portas.js'
import type { Coordenada, Manobra, RotaDetalhada } from '../../domain/contratos.js'

// Endereço novo (HeiGIT). O antigo, api.openrouteservice.org, tem só 10% da cota desde 27/08/2026
// e será desligado em novembro de 2026. A mesma chave vale nos dois.
const BASE = 'https://api.heigit.org/openrouteservice/v2'

// Códigos de manobra do OpenRouteService (campo "type" de cada passo).
const MANOBRAS: Record<number, Manobra> = {
  0: 'ESQUERDA',
  1: 'DIREITA',
  2: 'ESQUERDA',
  3: 'DIREITA',
  4: 'LEVE_ESQUERDA',
  5: 'LEVE_DIREITA',
  6: 'SIGA',
  7: 'ROTATORIA',
  8: 'ROTATORIA',
  9: 'RETORNO',
  10: 'CHEGADA',
  11: 'SIGA',
  12: 'LEVE_ESQUERDA',
  13: 'LEVE_DIREITA',
}

// O OpenRouteService usa [longitude, latitude].
const lngLat = (c: Coordenada) => [c.lng, c.lat]

async function postar<T>(chave: string, caminho: string, corpo: unknown, sinal: AbortSignal): Promise<T> {
  const resposta = await fetch(`${BASE}${caminho}`, {
    method: 'POST',
    // A rota em GeoJSON só responde com application/geo+json; sem ele, o serviço devolve 406.
    headers: { Authorization: chave, 'Content-Type': 'application/json', Accept: 'application/json, application/geo+json' },
    body: JSON.stringify(corpo),
    signal: sinal,
  })
  if (!resposta.ok) throw new Error(`OpenRouteService respondeu ${resposta.status}`)
  return (await resposta.json()) as T
}

/**
 * Rotas reais pelas ruas, com dados do OpenStreetMap (sem trânsito em tempo real).
 * A chave fica só no servidor.
 */
export function criarOpenRouteService(chave: string): ServicoRotas {
  return {
    fonte: 'SERVICO_ROTAS',

    async calcularMatriz(origem, destinos, sinal) {
      if (destinos.length === 0) return []
      const resposta = await postar<{ distances: number[][]; durations: number[][] }>(
        chave,
        '/matrix/driving-car',
        {
          locations: [lngLat(origem), ...destinos.map(lngLat)],
          sources: [0],
          destinations: destinos.map((_, i) => i + 1),
          metrics: ['distance', 'duration'],
          units: 'km',
        },
        sinal,
      )
      return destinos.map((_, i) => {
        const km = resposta.distances[0][i]
        const segundos = resposta.durations[0][i]
        if (km == null || segundos == null) throw new Error('Rota não encontrada para um dos postos')
        return { distanciaKm: km, duracaoMin: segundos / 60 }
      })
    },

    async calcularRota(origem, destino, sinal): Promise<RotaDetalhada> {
      const resposta = await postar<{
        features: {
          geometry: { coordinates: [number, number][] }
          properties: {
            summary: { distance: number; duration: number }
            segments: { steps: { instruction: string; distance: number; name: string; type: number; way_points: [number, number] }[] }[]
          }
        }[]
      }>(
        chave,
        '/directions/driving-car/geojson',
        { coordinates: [lngLat(origem), lngLat(destino)], language: 'pt', instructions: true },
        sinal,
      )
      const rota = resposta.features[0]
      if (!rota) throw new Error('Rota não encontrada')
      return {
        distanciaKm: Math.round((rota.properties.summary.distance / 1000) * 10) / 10,
        duracaoMin: Math.round(rota.properties.summary.duration / 60),
        geometria: rota.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
        passos: rota.properties.segments.flatMap((s) =>
          s.steps.map((p) => ({
            instrucao: p.instruction,
            distanciaM: Math.round(p.distance),
            rua: p.name && p.name !== '-' ? p.name : null,
            manobra: MANOBRAS[p.type] ?? 'SIGA',
            inicio: p.way_points[0],
          })),
        ),
        fonte: 'SERVICO_ROTAS',
      }
    },
  }
}
