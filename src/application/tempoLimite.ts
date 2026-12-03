export class TempoEsgotado extends Error {
  constructor(ms: number) {
    super(`Passou do tempo limite de ${ms} ms`)
    this.name = 'TempoEsgotado'
  }
}

/**
 * Executa `tarefa` com tempo limite. O sinal passado à tarefa é cancelado quando o tempo
 * acaba (ou quando `sinalExterno` cancela), então a chamada de rede também para.
 */
export async function comTempoLimite<T>(
  tarefa: (sinal: AbortSignal) => Promise<T>,
  ms: number,
  sinalExterno?: AbortSignal,
): Promise<T> {
  const controle = new AbortController()
  const cancelar = () => controle.abort()
  sinalExterno?.addEventListener('abort', cancelar)
  let relogio: NodeJS.Timeout | undefined
  const tempo = new Promise<never>((_, rejeitar) => {
    relogio = setTimeout(() => {
      controle.abort()
      rejeitar(new TempoEsgotado(ms))
    }, ms)
  })
  try {
    return await Promise.race([tarefa(controle.signal), tempo])
  } finally {
    clearTimeout(relogio)
    sinalExterno?.removeEventListener('abort', cancelar)
  }
}
