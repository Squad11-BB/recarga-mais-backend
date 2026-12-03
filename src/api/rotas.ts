import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import type { Contexto } from '../contexto.js'
import { emSegundoPlano } from '../infrastructure/segundoPlano.js'
import * as esquemas from './esquemas.js'
import { exigir, sinalDoPedido, validar } from './middlewares.js'

/** Limite de pedidos por IP. Também protege o custo dos serviços de rotas e de IA. */
function limitar(maximo: number, janelaMs = 60_000) {
  return rateLimit({
    windowMs: janelaMs,
    limit: maximo,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) =>
      res.status(429).json({ codigo: 'API-429', mensagem: 'Muitos pedidos seguidos. Espere um pouco e tente de novo.' }),
  })
}

/** Rotas /api/v1, as mesmas que o frontend usa (services/api.ts). */
export function criarRotas(ctx: Contexto, opcoes: { limitar: boolean }): Router {
  const r = Router()
  const lim = (maximo: number) => (opcoes.limitar ? limitar(maximo) : (_q: unknown, _s: unknown, n: () => void) => n())

  r.get('/saude', async (_req, res) => {
    const banco = await ctx.banco.verificar().catch(() => false)
    res.status(banco ? 200 : 503).json({
      status: banco ? 'ok' : 'falha',
      banco: banco ? ctx.banco.tipo : 'indisponivel',
      rotas: ctx.rotas.fonte,
      explicacaoIA: ctx.explicador.disponivel,
      assistenteIA: ctx.interpretador.disponivel,
    })
  })

  // Conta -------------------------------------------------------------------
  r.post('/auth/login', lim(10), async (req, res) => {
    const { email, senha } = validar(esquemas.login, req.body)
    res.json(await ctx.contas.entrar(email, senha))
  })

  r.post('/auth/cadastro', lim(5), async (req, res) => {
    const { nome, email, senha } = validar(esquemas.cadastro, req.body)
    res.status(201).json(await ctx.contas.cadastrar(nome, email, senha))
  })

  // LGPD: o consentimento do convidado fica no aparelho; o de quem tem conta fica registrado aqui.
  r.post('/consentimentos/localizacao', async (req, res) => {
    const { concedido } = validar(esquemas.consentimento, req.body)
    if (req.usuario) await ctx.contas.registrarConsentimento(req.usuario.id, concedido)
    res.status(204).end()
  })

  // Veículos e pontos ---------------------------------------------------------
  r.get('/modelos-veiculo', async (_req, res) => {
    res.set('Cache-Control', 'public, max-age=3600').json(await ctx.modelos.listar())
  })

  r.get('/pontos', async (req, res) => {
    const { lat, lng, raioKm } = validar(esquemas.buscaPontos, req.query)
    // Simulação de filas (Vercel): roda em segundo plano, sem atrasar a resposta.
    emSegundoPlano(ctx.simulacao.aoConsultar())
    res.json(await ctx.pontos.buscarProximos({ lat, lng }, raioKm))
  })

  r.post('/pontos/:id/relatos-fila', exigir('MOTORISTA'), lim(10), async (req, res) => {
    const { veiculosNaFila } = validar(esquemas.relatoFila, req.body)
    const id = validar(esquemas.explicacao.shape.pontoId, req.params.id)
    await ctx.servicoPontos.reportarFila(id, req.usuario!.id, veiculosNaFila)
    res.status(204).end()
  })

  // Recomendação --------------------------------------------------------------
  r.post('/recomendacoes', lim(30), async (req, res) => {
    const pedido = validar(esquemas.solicitacaoRecomendacao, req.body)
    // Simulação de filas (Vercel): roda em segundo plano, sem atrasar a resposta.
    emSegundoPlano(ctx.simulacao.aoConsultar())
    res.json(await ctx.motor.recomendar(pedido, req.usuario?.id ?? null, sinalDoPedido(res)))
  })

  r.post('/recomendacoes/:id/explicacao', lim(30), async (req, res) => {
    const { pontoId } = validar(esquemas.explicacao, req.body)
    const id = validar(esquemas.explicacao.shape.pontoId, req.params.id)
    res.json(await ctx.explicacao.explicar(id, pontoId, sinalDoPedido(res)))
  })

  // US39: "A recomendação ajudou?" (vale também para convidado).
  r.post('/recomendacoes/:id/avaliacao', lim(10), async (req, res) => {
    const { pontoId, ajudou } = validar(esquemas.avaliacao, req.body)
    const id = validar(esquemas.idPonto, req.params.id)
    await ctx.avaliacao.avaliar(id, pontoId, ajudou)
    res.status(204).end()
  })

  r.get('/rotas', lim(30), async (req, res) => {
    const q = validar(esquemas.buscaRota, req.query)
    res.json(
      await ctx.motor.rota(
        { lat: q.origemLat, lng: q.origemLng },
        { lat: q.destinoLat, lng: q.destinoLng },
        sinalDoPedido(res),
      ),
    )
  })

  // Adianta os tempos de viagem até os postos próximos enquanto o motorista escolhe o destino.
  // Responde na hora (202); o cálculo segue em segundo plano e fica guardado por 15 minutos.
  r.post('/rotas/preparar', lim(30), async (req, res) => {
    const { origem } = validar(esquemas.prepararRotas, req.body)
    emSegundoPlano(
      ctx.motor.prepararRotas(origem).catch((erro) => ctx.log.warn({ err: erro }, 'Falha ao preparar rotas')),
    )
    res.status(202).end()
  })

  // Assistente de voz: entende pedidos de rota e de posto (ChatGPT, com plano B por palavras-chave).
  r.post('/assistente/interpretar', lim(20), async (req, res) => {
    const { texto } = validar(esquemas.assistente, req.body)
    res.json(await ctx.assistente.interpretar(texto, sinalDoPedido(res)))
  })

  // Destinos ------------------------------------------------------------------
  r.get('/destinos', async (req, res) => {
    const { q, lat, lng } = validar(esquemas.buscaDestinos, req.query)
    res.json(await ctx.destinos.buscar(q, lat !== undefined && lng !== undefined ? { lat, lng } : null))
  })

  // Convidado não tem recentes no servidor: o app guarda no aparelho.
  r.get('/destinos-recentes', async (req, res) => {
    res.json(req.usuario ? await ctx.destinos.listarRecentes(req.usuario.id) : [])
  })

  r.post('/destinos-recentes', async (req, res) => {
    const destino = validar(esquemas.destino, req.body)
    if (req.usuario) await ctx.destinos.salvarRecente(req.usuario.id, destino)
    res.status(204).end()
  })

  // Estabelecimentos e painel web ----------------------------------------------
  r.post('/solicitacoes-cadastro', lim(5), async (req, res) => {
    const dados = validar(esquemas.solicitacaoCadastro, req.body)
    const id = await ctx.solicitacoes.criar(dados)
    ctx.log.info({ solicitacao: id }, 'Novo pedido de cadastro de estabelecimento')
    res.status(201).json({ id })
  })

  r.get('/painel/pontos', exigir('ADMINISTRADOR'), async (req, res) => {
    res.json(await ctx.servicoPontos.listarDoAdministrador(req.usuario!.id))
  })

  r.patch('/painel/pontos/status', exigir('ADMINISTRADOR'), async (req, res) => {
    const { atualizacoes } = validar(esquemas.atualizacaoStatus, req.body)
    res.json(await ctx.servicoPontos.atualizarStatus(req.usuario!.id, atualizacoes))
  })

  // US22: cadastro e edição dos pontos e conectores pelo administrador.
  r.post('/painel/pontos', exigir('ADMINISTRADOR'), lim(20), async (req, res) => {
    const dados = validar(esquemas.dadosPonto, req.body)
    res.status(201).json(await ctx.servicoPontos.criar(req.usuario!.id, dados))
  })

  r.put('/painel/pontos/:id', exigir('ADMINISTRADOR'), lim(30), async (req, res) => {
    const id = validar(esquemas.idPonto, req.params.id)
    const dados = validar(esquemas.dadosPonto, req.body)
    res.json(await ctx.servicoPontos.atualizar(req.usuario!.id, id, dados))
  })

  r.delete('/painel/pontos/:id', exigir('ADMINISTRADOR'), lim(20), async (req, res) => {
    const id = validar(esquemas.idPonto, req.params.id)
    await ctx.servicoPontos.desativar(req.usuario!.id, id)
    res.status(204).end()
  })

  r.get('/painel/pontos/:id/historico', exigir('ADMINISTRADOR'), async (req, res) => {
    const id = validar(esquemas.idPonto, req.params.id)
    res.json(await ctx.servicoPontos.historico(req.usuario!.id, id))
  })

  // US37: o Operador vê todos os postos da rede, com os dados velhos primeiro.
  r.get('/painel/rede/postos', exigir('OPERADOR'), async (_req, res) => {
    res.json(await ctx.servicoPontos.listarRede())
  })

  // US36: equipe do Recarga+ analisa os pedidos de cadastro.
  r.get('/painel/solicitacoes', exigir('EQUIPE'), async (req, res) => {
    const { situacao } = validar(esquemas.situacaoSolicitacao, req.query)
    res.json(await ctx.servicoSolicitacoes.listar(situacao))
  })

  r.post('/painel/solicitacoes/:id/aprovar', exigir('EQUIPE'), lim(20), async (req, res) => {
    const id = validar(esquemas.idPonto, req.params.id)
    const resultado = await ctx.servicoSolicitacoes.aprovar(req.usuario!.id, id)
    ctx.log.info({ solicitacao: id }, 'Pedido de cadastro aprovado: login do Administrador criado')
    // A senha temporária vai só nesta resposta: nada de cache.
    res.status(201).set('Cache-Control', 'no-store').json(resultado)
  })

  r.post('/painel/solicitacoes/:id/recusar', exigir('EQUIPE'), lim(20), async (req, res) => {
    const id = validar(esquemas.idPonto, req.params.id)
    const { motivo } = validar(esquemas.recusa, req.body)
    await ctx.servicoSolicitacoes.recusar(req.usuario!.id, id, motivo)
    res.status(204).end()
  })

  r.get('/painel/metricas', exigir('OPERADOR'), async (req, res) => {
    const { periodo } = validar(esquemas.periodoMetricas, req.query)
    res.json(await ctx.metricas.obter(periodo))
  })

  return r
}
