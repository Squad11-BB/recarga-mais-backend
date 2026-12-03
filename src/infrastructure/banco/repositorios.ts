// Acesso a dados. Cada função devolve objetos no formato dos contratos da API.

import type {
  Conector,
  Coordenada,
  DadosPonto,
  Destino,
  ItemRecomendacao,
  Metricas,
  ModeloVeiculo,
  Papel,
  OrigemStatus,
  PeriodoMetricas,
  PontoRecarga,
  PostoDaRede,
  Recomendacao,
  RegistroStatus,
  SituacaoPonto,
  SituacaoSolicitacao,
  SolicitacaoCadastroEstabelecimento,
  SolicitacaoRecebida,
  SolicitacaoRecomendacao,
  Usuario,
} from '../../domain/contratos.js'
import { caixaEnvolvente, distanciaKm } from '../../domain/geo.js'
import { LIMITE_DESATUALIZADO_MIN, minutosDesde } from '../../domain/regras.js'
import type { Banco, Executor } from './banco.js'
import { normalizarBusca } from './semente.js'

const iso = (d: Date | string | null) => (d ? new Date(d).toISOString() : null)

// ---------------------------------------------------------------------------
// Pontos de recarga

interface LinhaPonto {
  id: string
  nome: string
  endereco: string
  latitude: number
  longitude: number
  tempo_medio_recarga_min: number
  situacao: SituacaoPonto | null
  veiculos_na_fila: number | null
  atualizado_em: Date | null
  conectores: Conector[]
}

// Status atual = registro mais recente do histórico.
const SELECT_PONTOS = `
  SELECT p.id, p.nome, p.endereco, p.latitude, p.longitude, p.tempo_medio_recarga_min,
         s.situacao, s.veiculos_na_fila, s.atualizado_em,
         COALESCE((SELECT json_agg(json_build_object('id', c.id, 'tipo', c.tipo, 'potenciaKW', c.potencia_kw,
                                                     'correnteDC', c.corrente_dc) ORDER BY c.potencia_kw DESC)
                   FROM conector c WHERE c.ponto_id = p.id), '[]'::json) AS conectores
  FROM ponto_recarga p
  LEFT JOIN LATERAL (
    SELECT situacao, veiculos_na_fila, atualizado_em FROM status_ponto_recarga sp
    WHERE sp.ponto_id = p.id ORDER BY atualizado_em DESC LIMIT 1
  ) s ON true`

function paraPonto(l: LinhaPonto): PontoRecarga {
  return {
    id: l.id,
    nome: l.nome,
    endereco: l.endereco,
    localizacao: { lat: l.latitude, lng: l.longitude },
    conectores: l.conectores,
    // Sem nenhum status registrado, o ponto conta como livre e sem informação de fila.
    situacao: l.situacao ?? 'LIVRE',
    veiculosNaFila: l.situacao ? l.veiculos_na_fila : null,
    tempoMedioRecargaMin: l.tempo_medio_recarga_min,
    atualizadoEm: iso(l.atualizado_em),
  }
}

async function gravarConectores(tx: Executor, pontoId: string, dados: DadosPonto): Promise<void> {
  for (const c of dados.conectores) {
    await tx.consultar('INSERT INTO conector (ponto_id, tipo, potencia_kw, corrente_dc) VALUES ($1, $2, $3, $4)', [
      pontoId,
      c.tipo,
      c.potenciaKW,
      c.correnteDC,
    ])
  }
}

export function repositorioPontos(banco: Banco) {
  return {
    /** Pontos ativos dentro do raio, do mais perto para o mais longe (em linha reta). */
    async buscarProximos(origem: Coordenada, raioKm: number): Promise<PontoRecarga[]> {
      const c = caixaEnvolvente(origem, raioKm)
      const linhas = await banco.consultar<LinhaPonto>(
        `${SELECT_PONTOS} WHERE p.ativo AND p.latitude BETWEEN $1 AND $2 AND p.longitude BETWEEN $3 AND $4`,
        [c.latMin, c.latMax, c.lngMin, c.lngMax],
      )
      return linhas
        .map(paraPonto)
        .map((p) => ({ p, d: distanciaKm(origem, p.localizacao) }))
        .filter(({ d }) => d <= raioKm)
        .sort((a, b) => a.d - b.d)
        .map(({ p }) => p)
    },

    async listarDoAdministrador(administradorId: string): Promise<PontoRecarga[]> {
      const linhas = await banco.consultar<LinhaPonto>(`${SELECT_PONTOS} WHERE p.administrador_id = $1 AND p.ativo ORDER BY p.nome`, [
        administradorId,
      ])
      return linhas.map(paraPonto)
    },

    async existe(pontoId: string): Promise<boolean> {
      const linhas = await banco.consultar('SELECT 1 FROM ponto_recarga WHERE id = $1 AND ativo', [pontoId])
      return linhas.length > 0
    },

    async idsDoAdministrador(tx: Executor, administradorId: string): Promise<Set<string>> {
      const linhas = await tx.consultar<{ id: string }>('SELECT id FROM ponto_recarga WHERE administrador_id = $1 AND ativo', [
        administradorId,
      ])
      return new Set(linhas.map((l) => l.id))
    },

    async situacaoAtual(tx: Executor, pontoId: string): Promise<SituacaoPonto | null> {
      const [linha] = await tx.consultar<{ situacao: SituacaoPonto }>(
        'SELECT situacao FROM status_ponto_recarga WHERE ponto_id = $1 ORDER BY atualizado_em DESC LIMIT 1',
        [pontoId],
      )
      return linha?.situacao ?? null
    },

    /** Grava um novo status no histórico (a data e a hora ficam registradas: RF21). */
    async registrarStatus(
      tx: Executor,
      dados: {
        pontoId: string
        situacao: SituacaoPonto
        veiculosNaFila: number | null
        usuarioId: string | null
        origem: 'ESTACAO' | 'MOTORISTA' | 'SIMULACAO'
      },
    ): Promise<void> {
      await tx.consultar(
        `INSERT INTO status_ponto_recarga (ponto_id, situacao, veiculos_na_fila, atualizado_por, origem)
         VALUES ($1, $2, $3, $4, $5)`,
        [dados.pontoId, dados.situacao, dados.veiculosNaFila, dados.usuarioId, dados.origem],
      )
    },

    /** US22: novo ponto do administrador, com os conectores. Devolve o id. */
    async criar(tx: Executor, administradorId: string, dados: DadosPonto): Promise<string> {
      const [{ id }] = await tx.consultar<{ id: string }>(
        `INSERT INTO ponto_recarga (administrador_id, nome, endereco, latitude, longitude, tempo_medio_recarga_min)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [administradorId, dados.nome, dados.endereco, dados.localizacao.lat, dados.localizacao.lng, dados.tempoMedioRecargaMin],
      )
      await gravarConectores(tx, id, dados)
      return id
    },

    /** US22: troca os dados e os conectores do ponto. O histórico de status continua. */
    async atualizar(tx: Executor, pontoId: string, dados: DadosPonto): Promise<void> {
      await tx.consultar(
        `UPDATE ponto_recarga SET nome = $2, endereco = $3, latitude = $4, longitude = $5, tempo_medio_recarga_min = $6
         WHERE id = $1`,
        [pontoId, dados.nome, dados.endereco, dados.localizacao.lat, dados.localizacao.lng, dados.tempoMedioRecargaMin],
      )
      await tx.consultar('DELETE FROM conector WHERE ponto_id = $1', [pontoId])
      await gravarConectores(tx, pontoId, dados)
    },

    /** Tira o ponto do app e do painel. Não apaga: o histórico e as métricas continuam valendo. */
    async desativar(tx: Executor, pontoId: string): Promise<void> {
      await tx.consultar('UPDATE ponto_recarga SET ativo = false WHERE id = $1', [pontoId])
    },

    /** RF21: histórico de status do ponto, do mais recente para o mais antigo. */
    async historico(pontoId: string, limite = 30): Promise<RegistroStatus[]> {
      const linhas = await banco.consultar<{
        situacao: SituacaoPonto
        veiculos_na_fila: number | null
        origem: OrigemStatus
        atualizado_em: Date
        autor: string | null
      }>(
        `SELECT s.situacao, s.veiculos_na_fila, s.origem, s.atualizado_em, u.nome AS autor
         FROM status_ponto_recarga s LEFT JOIN usuario u ON u.id = s.atualizado_por
         WHERE s.ponto_id = $1 ORDER BY s.atualizado_em DESC LIMIT $2`,
        [pontoId, limite],
      )
      return linhas.map((l) => ({
        situacao: l.situacao,
        veiculosNaFila: l.veiculos_na_fila,
        origem: l.origem,
        atualizadoEm: iso(l.atualizado_em)!,
        autor: l.autor,
      }))
    },

    /** US37: todos os postos ativos da rede, com os dados mais velhos primeiro. */
    async listarRede(agora = new Date()): Promise<PostoDaRede[]> {
      const linhas = await banco.consultar<LinhaPonto>(`${SELECT_PONTOS} WHERE p.ativo`)
      return linhas
        .map(paraPonto)
        .map((p) => {
          const haMin = minutosDesde(p.atualizadoEm, agora)
          return {
            id: p.id,
            nome: p.nome,
            endereco: p.endereco,
            situacao: p.situacao,
            veiculosNaFila: p.veiculosNaFila,
            atualizadoEm: p.atualizadoEm,
            atualizadoHaMin: haMin,
            desatualizado: haMin === null || haMin > LIMITE_DESATUALIZADO_MIN,
          }
        })
        .sort((a, b) => (b.atualizadoHaMin ?? Infinity) - (a.atualizadoHaMin ?? Infinity) || a.nome.localeCompare(b.nome))
    },

    async buscarPorId(pontoId: string): Promise<PontoRecarga | null> {
      const [linha] = await banco.consultar<LinhaPonto>(`${SELECT_PONTOS} WHERE p.id = $1`, [pontoId])
      return linha ? paraPonto(linha) : null
    },

    async registrarRelato(tx: Executor, pontoId: string, usuarioId: string, veiculosNaFila: number): Promise<void> {
      await tx.consultar('INSERT INTO relato_fila (ponto_id, usuario_id, veiculos_na_fila) VALUES ($1, $2, $3)', [
        pontoId,
        usuarioId,
        veiculosNaFila,
      ])
    },
  }
}

// ---------------------------------------------------------------------------
// Usuários

interface LinhaUsuario {
  id: string
  nome: string
  email: string
  papel: Papel
  senha_hash: string
}

export function repositorioUsuarios(banco: Banco) {
  return {
    async buscarPorEmail(email: string): Promise<(Usuario & { senhaHash: string }) | null> {
      const [l] = await banco.consultar<LinhaUsuario>(
        'SELECT id, nome, email, papel, senha_hash FROM usuario WHERE lower(email) = lower($1)',
        [email.trim()],
      )
      return l ? { id: l.id, nome: l.nome, email: l.email, papel: l.papel, senhaHash: l.senha_hash } : null
    },

    async criarMotorista(nome: string, email: string, senhaHash: string): Promise<Usuario> {
      const [l] = await banco.consultar<LinhaUsuario>(
        `INSERT INTO usuario (nome, email, senha_hash, papel) VALUES ($1, $2, $3, 'MOTORISTA')
         RETURNING id, nome, email, papel`,
        [nome, email.trim().toLowerCase(), senhaHash],
      )
      return { id: l.id, nome: l.nome, email: l.email, papel: l.papel }
    },

    /** US36: login do Administrador criado na aprovação do pedido de cadastro. */
    async criarAdministrador(tx: Executor, nome: string, email: string, senhaHash: string): Promise<string> {
      const [l] = await tx.consultar<{ id: string }>(
        `INSERT INTO usuario (nome, email, senha_hash, papel) VALUES ($1, $2, $3, 'ADMINISTRADOR') RETURNING id`,
        [nome, email, senhaHash],
      )
      return l.id
    },

    async emailEmUso(tx: Executor, email: string): Promise<boolean> {
      const linhas = await tx.consultar('SELECT 1 FROM usuario WHERE lower(email) = lower($1)', [email])
      return linhas.length > 0
    },

    async registrarConsentimento(usuarioId: string, concedido: boolean): Promise<void> {
      await banco.consultar('UPDATE usuario SET consentimento_geo = $2, consentimento_em = now() WHERE id = $1', [
        usuarioId,
        concedido,
      ])
    },
  }
}

// ---------------------------------------------------------------------------
// Modelos de veículo

export function repositorioModelos(banco: Banco) {
  return {
    async listar(): Promise<ModeloVeiculo[]> {
      const linhas = await banco.consultar<{
        id: string
        fabricante: string
        nome: string
        capacidade_bateria_kwh: number
        consumo_kwh_km: number
        potencia_max_ac_kw: number
        potencia_max_dc_kw: number
        conectores: ModeloVeiculo['conectores']
      }>('SELECT * FROM modelo_veiculo ORDER BY fabricante, nome')
      return linhas.map((l) => ({
        id: l.id,
        fabricante: l.fabricante,
        nome: l.nome,
        capacidadeBateriaKWh: l.capacidade_bateria_kwh,
        consumoKWhPorKm: l.consumo_kwh_km,
        potenciaMaxACkW: l.potencia_max_ac_kw,
        potenciaMaxDCkW: l.potencia_max_dc_kw,
        conectores: l.conectores,
      }))
    },

    async existe(id: string): Promise<boolean> {
      return (await banco.consultar('SELECT 1 FROM modelo_veiculo WHERE id = $1', [id])).length > 0
    },
  }
}

// ---------------------------------------------------------------------------
// Recomendações

export function repositorioRecomendacoes(banco: Banco) {
  return {
    /** US39: guarda (ou troca) a resposta a "A recomendação ajudou?". */
    async avaliar(recomendacaoId: string, pontoId: string, ajudou: boolean): Promise<void> {
      await banco.consultar(
        `INSERT INTO avaliacao_recomendacao (recomendacao_id, ponto_id, ajudou) VALUES ($1, $2, $3)
         ON CONFLICT (recomendacao_id) DO UPDATE SET ponto_id = $2, ajudou = $3, criada_em = now()`,
        [recomendacaoId, pontoId, ajudou],
      )
    },

    async salvar(
      pedido: SolicitacaoRecomendacao,
      usuarioId: string | null,
      dados: Omit<Recomendacao, 'id' | 'geradaEm'>,
    ): Promise<{ id: string; geradaEm: string }> {
      return banco.transacao(async (tx) => {
        const modeloId = pedido.veiculo.modeloId
        const modeloValido =
          modeloId !== null && (await tx.consultar('SELECT 1 FROM modelo_veiculo WHERE id = $1', [modeloId])).length > 0
        const [rec] = await tx.consultar<{ id: string; gerada_em: Date }>(
          `INSERT INTO recomendacao (usuario_id, modelo_id, origem_lat, origem_lng, nivel_bateria, nivel_alvo, criterio, fonte_deslocamento)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id, gerada_em`,
          [
            usuarioId,
            modeloValido ? modeloId : null,
            pedido.origem.lat,
            pedido.origem.lng,
            Math.round(pedido.veiculo.nivelBateriaPct),
            Math.round(pedido.nivelAlvoPct),
            dados.criterio,
            dados.fonteDeslocamento,
          ],
        )
        for (const item of dados.itens) {
          await tx.consultar(
            `INSERT INTO item_recomendacao (recomendacao_id, ponto_id, posicao, tempo_deslocamento_min, tempo_espera_min,
                                            tempo_recarga_min, tempo_total_min, adequacao_nota, dados)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
            [
              rec.id,
              item.ponto.id,
              item.posicao,
              item.tempoDeslocamentoMin,
              item.tempoEsperaMin,
              item.tempoRecargaMin,
              item.tempoTotalMin,
              item.adequacao?.nota ?? null,
              JSON.stringify(item),
            ],
          )
        }
        return { id: rec.id, geradaEm: new Date(rec.gerada_em).toISOString() }
      })
    },

    /** Itens de uma recomendação, na ordem em que foram mostrados. */
    async buscar(id: string): Promise<{ criterio: Recomendacao['criterio']; itens: ItemRecomendacao[] } | null> {
      const [rec] = await banco.consultar<{ criterio: Recomendacao['criterio'] }>(
        'SELECT criterio FROM recomendacao WHERE id = $1',
        [id],
      )
      if (!rec) return null
      const itens = await banco.consultar<{ dados: ItemRecomendacao }>(
        'SELECT dados FROM item_recomendacao WHERE recomendacao_id = $1 ORDER BY posicao',
        [id],
      )
      return { criterio: rec.criterio, itens: itens.map((i) => i.dados) }
    },
  }
}

// ---------------------------------------------------------------------------
// Destinos

interface LinhaDestino {
  id: string
  nome: string
  endereco: string
  latitude: number
  longitude: number
}

/** Palavras que não ajudam a achar um lugar. */
const PALAVRAS_VAZIAS = new Set(['da', 'de', 'do', 'das', 'dos', 'em', 'no', 'na', 'ao', 'um', 'uma', 'por', 'favor'])

const paraDestino = (l: LinhaDestino): Destino => ({
  id: l.id,
  nome: l.nome,
  endereco: l.endereco,
  localizacao: { lat: l.latitude, lng: l.longitude },
})

export function repositorioDestinos(banco: Banco) {
  return {
    /**
     * Busca nos lugares cadastrados, sem acento e sem diferenciar maiúsculas.
     * Cada palavra relevante precisa aparecer, em qualquer ordem ("jaqueira parque" acha "Parque da Jaqueira").
     */
    async buscar(texto: string, perto: Coordenada | null): Promise<Destino[]> {
      const palavras = normalizarBusca(texto)
        .replace(/[%_\\.,!?;:"']/g, ' ')
        .split(/\s+/)
        .filter((p) => p.length >= 2 && !PALAVRAS_VAZIAS.has(p))
        .slice(0, 6)
      if (palavras.length === 0) return []
      const condicoes = palavras.map((_, i) => `busca LIKE $${i + 1}`).join(' AND ')
      const linhas = await banco.consultar<LinhaDestino>(
        `SELECT id, nome, endereco, latitude, longitude FROM lugar WHERE ${condicoes} LIMIT 20`,
        palavras.map((p) => `%${p}%`),
      )
      // Primeiro quem tem as palavras no nome ("shopping recife" → Shopping Recife, não o RioMar),
      // depois o mais perto.
      const pontuar = (d: Destino) => {
        const nome = normalizarBusca(d.nome)
        return palavras.filter((p) => nome.includes(p)).length
      }
      const destinos = linhas.map(paraDestino)
      destinos.sort(
        (a, b) => pontuar(b) - pontuar(a) || (perto ? distanciaKm(perto, a.localizacao) - distanciaKm(perto, b.localizacao) : 0),
      )
      return destinos.slice(0, 6)
    },

    async listarRecentes(usuarioId: string): Promise<Destino[]> {
      const linhas = await banco.consultar<LinhaDestino>(
        `SELECT destino_id AS id, nome, endereco, latitude, longitude FROM destino_recente
         WHERE usuario_id = $1 ORDER BY usado_em DESC LIMIT 3`,
        [usuarioId],
      )
      return linhas.map(paraDestino)
    },

    async salvarRecente(usuarioId: string, destino: Destino): Promise<void> {
      await banco.consultar(
        `INSERT INTO destino_recente (usuario_id, destino_id, nome, endereco, latitude, longitude, usado_em)
         VALUES ($1, $2, $3, $4, $5, $6, now())
         ON CONFLICT (usuario_id, destino_id) DO UPDATE SET usado_em = now(), nome = EXCLUDED.nome,
           endereco = EXCLUDED.endereco, latitude = EXCLUDED.latitude, longitude = EXCLUDED.longitude`,
        [usuarioId, destino.id, destino.nome, destino.endereco, destino.localizacao.lat, destino.localizacao.lng],
      )
    },
  }
}

// ---------------------------------------------------------------------------
// Pedidos de cadastro de estabelecimento

interface LinhaSolicitacao {
  id: string
  nome_estabelecimento: string
  cnpj: string
  telefone: string
  endereco: string
  nome_responsavel: string
  email_responsavel: string
  quantidade_pontos: number
  conectores: SolicitacaoRecebida['conectores']
  situacao: SituacaoSolicitacao
  criada_em: Date
  analisada_em: Date | null
  motivo_recusa: string | null
}

const paraSolicitacao = (l: LinhaSolicitacao): SolicitacaoRecebida => ({
  id: l.id,
  nomeEstabelecimento: l.nome_estabelecimento,
  cnpj: l.cnpj,
  telefone: l.telefone,
  endereco: l.endereco,
  nomeResponsavel: l.nome_responsavel,
  emailResponsavel: l.email_responsavel,
  quantidadePontos: l.quantidade_pontos,
  conectores: l.conectores,
  situacao: l.situacao,
  criadaEm: iso(l.criada_em)!,
  analisadaEm: iso(l.analisada_em),
  motivoRecusa: l.motivo_recusa,
})

export function repositorioSolicitacoes(banco: Banco) {
  return {
    /** US36: pedidos por situação. Pendentes: o mais antigo primeiro (fila de análise). */
    async listar(situacao: SituacaoSolicitacao): Promise<SolicitacaoRecebida[]> {
      const ordem = situacao === 'PENDENTE' ? 'criada_em ASC' : 'analisada_em DESC'
      const linhas = await banco.consultar<LinhaSolicitacao>(
        `SELECT * FROM solicitacao_cadastro WHERE situacao = $1 ORDER BY ${ordem} LIMIT 200`,
        [situacao],
      )
      return linhas.map(paraSolicitacao)
    },

    /** Trava o pedido até o fim da transação: duas pessoas da equipe não analisam o mesmo ao mesmo tempo. */
    async travar(tx: Executor, id: string): Promise<SolicitacaoRecebida | null> {
      const [l] = await tx.consultar<LinhaSolicitacao>('SELECT * FROM solicitacao_cadastro WHERE id = $1 FOR UPDATE', [id])
      return l ? paraSolicitacao(l) : null
    },

    async concluir(
      tx: Executor,
      id: string,
      dados: { situacao: 'APROVADA' | 'RECUSADA'; analisadaPor: string; motivo?: string; administradorId?: string },
    ): Promise<void> {
      await tx.consultar(
        `UPDATE solicitacao_cadastro SET situacao = $2, analisada_em = now(), analisada_por = $3,
           motivo_recusa = $4, administrador_id = $5 WHERE id = $1`,
        [id, dados.situacao, dados.analisadaPor, dados.motivo ?? null, dados.administradorId ?? null],
      )
    },

    async criar(d: SolicitacaoCadastroEstabelecimento): Promise<string> {
      const [l] = await banco.consultar<{ id: string }>(
        `INSERT INTO solicitacao_cadastro (nome_estabelecimento, cnpj, telefone, endereco, nome_responsavel,
                                           email_responsavel, quantidade_pontos, conectores)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [
          d.nomeEstabelecimento,
          d.cnpj,
          d.telefone,
          d.endereco,
          d.nomeResponsavel,
          d.emailResponsavel,
          d.quantidadePontos,
          d.conectores,
        ],
      )
      return l.id
    },
  }
}

// ---------------------------------------------------------------------------
// Métricas do Operador

const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
const FUSO = 'America/Recife'

export function repositorioMetricas(banco: Banco) {
  return {
    async obter(periodo: PeriodoMetricas): Promise<Metricas> {
      const desde =
        periodo === 'HOJE'
          ? `date_trunc('day', now() AT TIME ZONE '${FUSO}') AT TIME ZONE '${FUSO}'`
          : `now() - interval '${periodo === '7_DIAS' ? 7 : 30} days'`
      const minutosPeriodo = `GREATEST(1, extract(epoch FROM now() - (${desde})) / 60)`

      const [resumo] = await banco.consultar<{ sessoes: number; espera: number | null; uso: number | null }>(
        `SELECT count(*)::int AS sessoes,
                round(avg(espera_min))::int AS espera,
                round(100 * sum(duracao_min) / ((SELECT count(*) FROM ponto_recarga WHERE ativo) * ${minutosPeriodo}))::int AS uso
         FROM sessao_carga WHERE inicio >= ${desde}`,
      )
      const [relatos] = await banco.consultar<{ n: number }>(
        `SELECT count(*)::int AS n FROM relato_fila WHERE criado_em >= ${desde}`,
      )
      const [avaliacoes] = await banco.consultar<{ ajudou: number; nao_ajudou: number }>(
        `SELECT count(*) FILTER (WHERE ajudou)::int AS ajudou, count(*) FILTER (WHERE NOT ajudou)::int AS nao_ajudou
         FROM avaliacao_recomendacao WHERE criada_em >= ${desde}`,
      )

      let usoPorDia: Metricas['usoPorDia']
      if (periodo === 'HOJE') {
        // Faixas de 3 horas, das 6h às 21h.
        const linhas = await banco.consultar<{ faixa: number; n: number }>(
          `SELECT (floor(extract(hour FROM inicio AT TIME ZONE '${FUSO}') / 3) * 3)::int AS faixa, count(*)::int AS n
           FROM sessao_carga WHERE inicio >= ${desde} GROUP BY 1`,
        )
        const porFaixa = new Map(linhas.map((l) => [l.faixa, l.n]))
        usoPorDia = [6, 9, 12, 15, 18, 21].map((h) => ({ rotulo: `${h}h`, sessoes: porFaixa.get(h) ?? 0 }))
      } else {
        const linhas = await banco.consultar<{ dow: number; n: number }>(
          `SELECT extract(dow FROM inicio AT TIME ZONE '${FUSO}')::int AS dow, count(*)::int AS n
           FROM sessao_carga WHERE inicio >= ${desde} GROUP BY 1`,
        )
        const porDia = new Map(linhas.map((l) => [l.dow, l.n]))
        // Começa na segunda-feira, como no painel.
        usoPorDia = [1, 2, 3, 4, 5, 6, 0].map((d) => ({ rotulo: DIAS_SEMANA[d], sessoes: porDia.get(d) ?? 0 }))
      }

      const maiorFila = await banco.consultar<{ nome: string; espera: number }>(
        `SELECT p.nome, round(avg(s.espera_min))::int AS espera
         FROM sessao_carga s JOIN ponto_recarga p ON p.id = s.ponto_id
         WHERE s.inicio >= ${desde} GROUP BY p.nome ORDER BY espera DESC LIMIT 5`,
      )

      return {
        sessoesDeCarga: resumo.sessoes,
        esperaMediaMin: resumo.espera ?? 0,
        usoDosPontosPct: Math.min(100, resumo.uso ?? 0),
        relatosDeFila: relatos.n,
        usoPorDia,
        postosComMaiorFila: maiorFila.map((l) => ({ nome: l.nome, esperaMin: l.espera })),
        avaliacoes: { ajudou: avaliacoes.ajudou, naoAjudou: avaliacoes.nao_ajudou },
      }
    },
  }
}

export type RepositorioPontos = ReturnType<typeof repositorioPontos>
export type RepositorioRecomendacoes = ReturnType<typeof repositorioRecomendacoes>
