import type { Coordenada } from './contratos.js'

const RAIO_TERRA_KM = 6371

/** Distância em linha reta entre dois pontos (fórmula de Haversine). */
export function distanciaKm(a: Coordenada, b: Coordenada): number {
  const rad = (g: number) => (g * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * RAIO_TERRA_KM * Math.asin(Math.sqrt(h))
}

/** Retângulo que contém o círculo de raio `raioKm`: filtro rápido no banco antes da conta exata. */
export function caixaEnvolvente(centro: Coordenada, raioKm: number) {
  const dLat = raioKm / 111.32
  const dLng = raioKm / (111.32 * Math.max(0.01, Math.cos((centro.lat * Math.PI) / 180)))
  return {
    latMin: centro.lat - dLat,
    latMax: centro.lat + dLat,
    lngMin: centro.lng - dLng,
    lngMax: centro.lng + dLng,
  }
}
