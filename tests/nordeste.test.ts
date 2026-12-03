import { describe, expect, it } from 'vitest'
import type { Coordenada, TipoConector } from '../src/domain/contratos.js'
import { distanciaKm } from '../src/domain/geo.js'
import { conectar } from '../src/infrastructure/banco/banco.js'
import { migrar } from '../src/infrastructure/banco/migracoes.js'
import { LUGARES_NORDESTE, POSTOS_NORDESTE } from '../src/infrastructure/banco/nordeste.js'
import { semear } from '../src/infrastructure/banco/semente.js'

const RECIFE: Coordenada = { lat: -8.063, lng: -34.871 }
/**
 * Maior trecho, em linha reta, entre dois carregadores rápidos seguidos. Pela estrada fica ~30% maior:
 * ~145 km, dentro do que o carro de menor alcance da lista (Kwid, ~165 km com 80%) faz com folga.
 */
const TRECHO_MAXIMO_KM = 110

/** Para cada ponto, o menor "maior trecho" de um caminho até ele saindo de Recife (Dijkstra de gargalo). */
function gargaloDesdeRecife(tipo: TipoConector) {
  const nos = [
    RECIFE,
    ...POSTOS_NORDESTE.filter((p) => p.conectores.some(([t, kw, dc]) => t === tipo && dc && kw >= 50)).map((p) => ({
      lat: p.lat,
      lng: p.lng,
    })),
  ]
  const melhor = nos.map(() => Infinity)
  const feito = nos.map(() => false)
  melhor[0] = 0
  for (let k = 0; k < nos.length; k++) {
    let u = -1
    for (let i = 0; i < nos.length; i++) if (!feito[i] && (u < 0 || melhor[i] < melhor[u])) u = i
    feito[u] = true
    for (let v = 0; v < nos.length; v++) {
      if (!feito[v]) melhor[v] = Math.min(melhor[v], Math.max(melhor[u], distanciaKm(nos[u], nos[v])))
    }
  }
  return (destino: Coordenada) =>
    Math.min(...nos.map((n, i) => Math.max(melhor[i], distanciaKm(n, destino))))
}

describe('postos simulados do Nordeste (viagens longas)', () => {
  it.each(['CCS2', 'CHADEMO'] as const)('todo destino é alcançável a partir de Recife com trechos de até 110 km (%s)', (tipo) => {
    const gargalo = gargaloDesdeRecife(tipo)
    const longe = LUGARES_NORDESTE.map(([, nome, , lat, lng]) => ({ nome, km: Math.round(gargalo({ lat, lng })) })).filter(
      (d) => d.km > TRECHO_MAXIMO_KM,
    )
    expect(longe).toEqual([])
  })

  it('chaves e nomes únicos (o banco usa o nome para não duplicar)', () => {
    expect(new Set(POSTOS_NORDESTE.map((p) => p.chave)).size).toBe(POSTOS_NORDESTE.length)
    expect(new Set(POSTOS_NORDESTE.map((p) => p.nome)).size).toBe(POSTOS_NORDESTE.length)
  })

  it('todos dentro do Nordeste e paradas de rodovia nunca em manutenção', () => {
    for (const p of POSTOS_NORDESTE) {
      expect(p.lat, p.nome).toBeGreaterThan(-18.5)
      expect(p.lat, p.nome).toBeLessThan(-1)
      expect(p.lng, p.nome).toBeGreaterThan(-48.8)
      expect(p.lng, p.nome).toBeLessThan(-34.7)
      if (p.nome.startsWith('Parada Elétrica')) expect(p.status[0], p.nome).not.toBe('MANUTENCAO')
    }
  })
})

describe('carga dos postos do Nordeste no banco', () => {
  it('banco novo recebe tudo; banco já semeado ganha só os que faltam, sem duplicar', async () => {
    const banco = await conectar(undefined, null)
    await migrar(banco)
    await semear(banco, true)
    const contar = async () =>
      (await banco.consultar<{ n: number }>('SELECT count(*)::int AS n FROM ponto_recarga'))[0].n
    const total = await contar()
    expect(total).toBe(18 + POSTOS_NORDESTE.length)

    // Como o banco de produção: semeado antes da lista do Nordeste.
    await banco.consultar(`DELETE FROM ponto_recarga WHERE nome LIKE 'Parada Elétrica BR-101%'`)
    expect(await contar()).toBeLessThan(total)
    await semear(banco, true)
    expect(await contar()).toBe(total)
    await semear(banco, true)
    expect(await contar()).toBe(total)

    const [{ n }] = await banco.consultar<{ n: number }>(
      `SELECT count(*)::int AS n FROM lugar WHERE nome IN ('Salvador', 'Fortaleza', 'São Luís')`,
    )
    expect(n).toBe(3)
    await banco.fechar()
  }, 60_000)
})
