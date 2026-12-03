import { pino } from 'pino'
import request from 'supertest'
import { criarApp } from '../src/app.js'
import { lerConfig } from '../src/config.js'
import { type Substituicoes, criarContexto } from '../src/contexto.js'
import { conectar } from '../src/infrastructure/banco/banco.js'
import { migrar } from '../src/infrastructure/banco/migracoes.js'
import { CONTAS_DEMO, semear } from '../src/infrastructure/banco/semente.js'

/** Sobe a API inteira com um PGlite em memória e os dados simulados. */
export async function criarApiDeTeste(subs: Substituicoes = {}) {
  const config = lerConfig({ NODE_ENV: 'test', JWT_SECRET: 'segredo-de-teste-com-mais-de-32-caracteres' })
  const banco = await conectar(undefined, null)
  await migrar(banco)
  await semear(banco, true)
  const log = pino({ level: 'silent' })
  const ctx = criarContexto(config, banco, log, subs)
  const app = criarApp(ctx, { limitar: false })
  const api = request(app)

  async function entrar(email: string) {
    const resposta = await api.post('/api/v1/auth/login').send({ email, senha: CONTAS_DEMO.senha })
    return resposta.body.token as string
  }

  return {
    api,
    banco,
    ctx,
    tokens: {
      motorista: () => entrar(CONTAS_DEMO.motorista.email),
      administrador: () => entrar(CONTAS_DEMO.administrador.email),
      operador: () => entrar(CONTAS_DEMO.operador.email),
      equipe: () => entrar(CONTAS_DEMO.equipe.email),
    },
    fechar: () => banco.fechar(),
  }
}

/** Pedido de recomendação perto do Pina, em Recife, com um BYD Dolphin. */
export function pedidoRecomendacao(ajustes: { nivelBateriaPct?: number; conectores?: string[] } = {}) {
  return {
    origem: { lat: -8.0985, lng: -34.8905 },
    veiculo: {
      modeloId: 'byd-dolphin',
      capacidadeBateriaKWh: 44.9,
      consumoKWhPorKm: 0.146,
      potenciaMaxACkW: 7,
      potenciaMaxDCkW: 60,
      conectores: ajustes.conectores ?? ['CCS2', 'TIPO2'],
      nivelBateriaPct: ajustes.nivelBateriaPct ?? 35,
    },
    nivelAlvoPct: 80,
    raioBuscaKm: 25,
  }
}

export const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms))
