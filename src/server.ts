import { pino } from 'pino'
import { criarApp } from './app.js'
import { carregarArquivoEnv, lerConfig } from './config.js'
import { criarContexto } from './contexto.js'
import { conectar } from './infrastructure/banco/banco.js'
import { migrar } from './infrastructure/banco/migracoes.js'
import { CONTAS_DEMO, semear } from './infrastructure/banco/semente.js'
import { iniciarSimuladorFilas } from './infrastructure/simulacao/simuladorFilas.js'

carregarArquivoEnv()
const config = lerConfig()
const log = pino({ level: config.LOG_NIVEL })

const banco = await conectar(config.DATABASE_URL, config.PASTA_PGLITE)
const novas = await migrar(banco)
if (novas.length > 0) log.info({ migracoes: novas }, 'Migrações aplicadas')
const { demoCriada } = await semear(banco, config.SEMEAR_DEMO)
if (demoCriada) {
  log.info(
    { contas: [CONTAS_DEMO.motorista.email, CONTAS_DEMO.administrador.email, CONTAS_DEMO.operador.email] },
    'Dados de demonstração criados (senha das contas no README)',
  )
}

const ctx = criarContexto(config, banco, log)
const pararSimulacao = config.SIMULAR_FILAS ? iniciarSimuladorFilas(banco, log) : () => {}

if (config.jwtGerado) log.warn('JWT_SECRET não definido: usando um segredo temporário (os logins caem ao reiniciar).')
log.info(
  {
    banco: banco.tipo === 'pglite' ? `PGlite em ${config.PASTA_PGLITE}` : 'PostgreSQL',
    rotas: ctx.rotas.fonte === 'ESTIMADO' ? 'estimadas (sem ORS_API_KEY)' : 'OpenRouteService',
    explicacaoIA: ctx.explicador.disponivel ? config.ANTHROPIC_MODELO : 'texto padrão (sem ANTHROPIC_API_KEY)',
    assistenteVoz: ctx.interpretador.disponivel ? config.OPENAI_MODELO : 'palavras-chave (sem OPENAI_API_KEY)',
    simulacaoFilas: config.SIMULAR_FILAS,
  },
  'Configuração',
)

const servidor = criarApp(ctx).listen(config.PORTA, () => {
  log.info(`API do Recarga+ em http://localhost:${config.PORTA}/api/v1`)
})

async function encerrar(sinal: string) {
  log.info({ sinal }, 'Encerrando')
  pararSimulacao()
  servidor.close()
  await banco.fechar()
  process.exit(0)
}
process.on('SIGINT', () => void encerrar('SIGINT'))
process.on('SIGTERM', () => void encerrar('SIGTERM'))
