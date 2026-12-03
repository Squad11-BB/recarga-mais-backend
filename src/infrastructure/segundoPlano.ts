/**
 * Trabalho que continua depois da resposta (rotas adiantadas, pedidos abandonados ao serviço de rotas).
 *
 * Num servidor comum (npm run dev, Docker), a promessa segue rodando sozinha.
 * Na Vercel, a função é congelada quando a resposta sai: a entrada da Vercel (src/vercel.ts)
 * troca o "manter vivo" pelo waitUntil, que segura a função até a promessa terminar.
 */
type ManterVivo = (promessa: Promise<unknown>) => void

let manterVivo: ManterVivo = () => {}

export function definirManterVivo(fn: ManterVivo): void {
  manterVivo = fn
}

/** Registra a promessa para terminar em segundo plano. O erro é engolido: ninguém mais espera por ela. */
export function emSegundoPlano(promessa: Promise<unknown>): void {
  manterVivo(promessa.catch(() => {}))
}
