// Dados iniciais do banco.
// - Catálogo de modelos de carro e lugares para a busca de destino: sempre.
// - Contas, postos, filas e histórico de uso: só com SEMEAR_DEMO (dados simulados).
// Os postos são fictícios: Recife e região metropolitana (aqui) e o resto do Nordeste (nordeste.ts).
// As especificações dos carros são aproximadas.

import type { TipoConector } from '../../domain/contratos.js'
import { gerarHashSenha } from '../seguranca/senhas.js'
import type { Banco, Executor } from './banco.js'
import { LUGARES_NORDESTE, POSTOS_NORDESTE } from './nordeste.js'

const MODELOS = [
  ['byd-dolphin', 'BYD', 'Dolphin', 44.9, 0.146, 7, 60, ['CCS2', 'TIPO2']],
  ['byd-dolphin-mini', 'BYD', 'Dolphin Mini', 38, 0.12, 6.6, 40, ['CCS2', 'TIPO2']],
  ['byd-seal', 'BYD', 'Seal', 82.5, 0.165, 7, 150, ['CCS2', 'TIPO2']],
  ['byd-yuan-plus', 'BYD', 'Yuan Plus', 60.5, 0.165, 7, 88, ['CCS2', 'TIPO2']],
  ['gwm-ora-03', 'GWM', 'Ora 03', 48, 0.15, 6.6, 64, ['CCS2', 'TIPO2']],
  ['renault-kwid-etech', 'Renault', 'Kwid E-Tech', 26.8, 0.13, 7, 30, ['CCS2', 'TIPO2']],
  ['volvo-ex30', 'Volvo', 'EX30', 69, 0.17, 11, 153, ['CCS2', 'TIPO2']],
  ['chevrolet-bolt', 'Chevrolet', 'Bolt EV', 66, 0.16, 7.2, 55, ['CCS2', 'TIPO2']],
  ['nissan-leaf', 'Nissan', 'Leaf', 40, 0.17, 6.6, 50, ['CHADEMO', 'TIPO2']],
] as const

// [id, nome, endereço, lat, lng, apelidos]. Os apelidos só entram na busca ("recife antigo" acha o Marco Zero).
// Lugares públicos conhecidos de Recife e região. Coordenadas conferidas no OpenStreetMap (dez/2026).
const LUGARES: [string, string, string, number, number, string?][] = [
  ['d-marco-zero', 'Marco Zero', 'Praça Rio Branco · Bairro do Recife', -8.0632, -34.8712, 'recife antigo'],
  ['d-jaqueira', 'Parque da Jaqueira', 'Av. Rui Barbosa · Jaqueira', -8.0369, -34.9048],
  ['d-boa-viagem', 'Praia de Boa Viagem', 'Av. Boa Viagem · Boa Viagem', -8.1276, -34.8977],
  ['d-aeroporto', 'Aeroporto do Recife', 'Praça Min. Salgado Filho · Imbiribeira', -8.1257, -34.9243, 'aeroporto internacional gilberto freyre guararapes'],
  ['d-olinda', 'Alto da Sé', 'Largo da Sé · Olinda', -8.0136, -34.8502, 'olinda centro historico'],
  ['d-ufpe', 'UFPE', 'Av. Prof. Moraes Rego · Cidade Universitária', -8.0524, -34.9511, 'universidade federal de pernambuco federal'],
  ['d-porto-digital', 'Porto Digital', 'Rua do Apolo · Bairro do Recife', -8.0613, -34.8722],
  ['d-derby', 'Praça do Derby', 'Derby', -8.0563, -34.8991],
  ['d-casa-amarela', 'Mercado de Casa Amarela', 'Casa Amarela', -8.0267, -34.918],
  ['d-piedade', 'Praia de Piedade', 'Jaboatão dos Guararapes', -8.1734, -34.9154],
  ['d-paulista', 'Praia de Paulista', 'Janga · Paulista', -7.9313, -34.8275],
  ['d-camaragibe', 'Centro de Camaragibe', 'Camaragibe', -8.0214, -34.9811],
  ['d-shopping-recife', 'Shopping Recife', 'Rua Padre Carapuceiro · Boa Viagem', -8.119, -34.9049],
  ['d-riomar', 'Shopping RioMar', 'Av. República do Líbano · Pina', -8.0852, -34.8942, 'rio mar riomar recife'],
  ['d-tacaruna', 'Shopping Tacaruna', 'Av. Gov. Agamenon Magalhães · Santo Amaro', -8.038, -34.8719],
  ['d-plaza', 'Shopping Plaza Casa Forte', 'Rua Dr. João Santos Filho · Parnamirim', -8.037, -34.9125, 'plaza shopping'],
  ['d-shopping-guararapes', 'Shopping Guararapes', 'Av. Barreto de Menezes · Piedade', -8.1669, -34.9168],
  ['d-dona-lindu', 'Parque Dona Lindu', 'Av. Boa Viagem · Boa Viagem', -8.1414, -34.9038],
  ['d-cais-sertao', 'Cais do Sertão', 'Av. Alfredo Lisboa · Bairro do Recife', -8.0612, -34.8705, 'museu'],
  ['d-brennand', 'Instituto Ricardo Brennand', 'Alameda Antônio Brennand · Várzea', -8.0556, -34.959, 'castelo museu brennand'],
  ['d-ilha-retiro', 'Estádio Ilha do Retiro', 'Av. Abdias de Carvalho · Madalena', -8.063, -34.9036, 'sport'],
  ['d-arena', 'Arena de Pernambuco', 'São Lourenço da Mata', -8.0459, -35.0105, 'estadio arena pernambuco'],
  ['d-tip', 'Rodoviária do Recife (TIP)', 'Av. Pref. Antônio Pereira · Várzea', -8.0649, -34.9818, 'terminal integrado de passageiros rodoviaria onibus'],
]

type PostoSemente = {
  nome: string
  endereco: string
  lat: number
  lng: number
  tempoMedio: number
  conectores: [TipoConector, number, boolean][]
  /** Status inicial: situação, fila (null = sem informação) e há quantos minutos. Sem status: null. */
  status: ['LIVRE' | 'OCUPADO' | 'EM_FILA' | 'MANUTENCAO', number | null, number] | null
  doAdmin?: boolean
  /** Postos mais disputados ganham mais espera no histórico simulado. */
  movimentado?: boolean
  /** Máximo de sessões de carga por dia no histórico simulado (padrão: 14). */
  sessoesPorDia?: number
}

const POSTOS: PostoSemente[] = [
  { nome: 'Eletroposto Beira-Mar', endereco: 'Av. Boa Viagem, 3200 · Boa Viagem', lat: -8.1196, lng: -34.8963, tempoMedio: 30, conectores: [['CCS2', 60, true], ['TIPO2', 22, false]], status: ['EM_FILA', 2, 6], doAdmin: true, movimentado: true },
  { nome: 'Recarga Cais do Apolo', endereco: 'Cais do Apolo, 222 · Bairro do Recife', lat: -8.0612, lng: -34.8722, tempoMedio: 32, conectores: [['TIPO2', 22, false], ['TIPO2', 22, false]], status: ['EM_FILA', 1, 4] },
  { nome: 'Ponto Verde Casa Forte', endereco: 'Praça de Casa Forte, 50 · Casa Forte', lat: -8.0365, lng: -34.9196, tempoMedio: 25, conectores: [['CCS2', 100, true]], status: ['LIVRE', 0, 12] },
  { nome: 'Estação Graças', endereco: 'Rua das Graças, 410 · Graças', lat: -8.048, lng: -34.897, tempoMedio: 28, conectores: [['CCS2', 50, true], ['CHADEMO', 50, true]], status: ['OCUPADO', 0, 48] },
  { nome: 'Garagem Pina Energia', endereco: 'Av. Herculano Bandeira, 900 · Pina', lat: -8.0905, lng: -34.884, tempoMedio: 22, conectores: [['CCS2', 120, true]], status: null, doAdmin: true },
  { nome: 'Eletroposto Madalena', endereco: 'Rua Real da Torre, 1200 · Madalena', lat: -8.0545, lng: -34.909, tempoMedio: 30, conectores: [['GBT', 60, true]], status: ['LIVRE', 0, 3] },
  { nome: 'Hub Imbiribeira', endereco: 'Av. Mal. Mascarenhas de Morais, 4500 · Imbiribeira', lat: -8.111, lng: -34.913, tempoMedio: 20, conectores: [['CCS2', 150, true], ['CCS2', 150, true]], status: ['MANUTENCAO', 0, 20], doAdmin: true },
  { nome: 'Estação Boa Vista', endereco: 'Rua da Aurora, 700 · Boa Vista', lat: -8.059, lng: -34.882, tempoMedio: 60, conectores: [['TIPO2', 11, false]], status: ['LIVRE', 0, 9] },
  { nome: 'Recarga Olinda Alta', endereco: 'Av. Sigismundo Gonçalves, 300 · Olinda', lat: -8.013, lng: -34.853, tempoMedio: 30, conectores: [['CCS2', 60, true]], status: ['EM_FILA', 3, 15], movimentado: true },
  { nome: 'Eletroposto Piedade', endereco: 'Av. Bernardo Vieira de Melo, 2100 · Piedade', lat: -8.172, lng: -34.916, tempoMedio: 30, conectores: [['CCS2', 60, true]], status: ['LIVRE', 0, 7] },
  { nome: 'Estação Derby', endereco: 'Av. Agamenon Magalhães, 1500 · Derby', lat: -8.0571, lng: -34.8995, tempoMedio: 35, conectores: [['TIPO2', 22, false], ['CCS2', 50, true]], status: ['OCUPADO', 0, 5] },
  { nome: 'Eletroposto Afogados', endereco: 'Rua Imperial, 3000 · Afogados', lat: -8.0745, lng: -34.907, tempoMedio: 30, conectores: [['CCS2', 60, true]], status: ['EM_FILA', 1, 10] },
  { nome: 'Ponto Verde Jaqueira', endereco: 'Rua do Futuro, 80 · Jaqueira', lat: -8.0372, lng: -34.903, tempoMedio: 45, conectores: [['TIPO2', 22, false]], status: ['LIVRE', 0, 25] },
  { nome: 'Recarga Cidade Universitária', endereco: 'Av. Prof. Moraes Rego, 1235 · Cidade Universitária', lat: -8.051, lng: -34.948, tempoMedio: 30, conectores: [['CCS2', 50, true], ['CHADEMO', 50, true]], status: ['LIVRE', 0, 14] },
  { nome: 'Hub Aeroporto', endereco: 'Praça Min. Salgado Filho, 10 · Imbiribeira', lat: -8.124, lng: -34.92, tempoMedio: 20, conectores: [['CCS2', 150, true], ['CCS2', 150, true]], status: ['EM_FILA', 2, 8], movimentado: true },
  { nome: 'Estação Paulista', endereco: 'Av. Pres. Getúlio Vargas, 900 · Paulista', lat: -7.94, lng: -34.873, tempoMedio: 30, conectores: [['CCS2', 60, true]], status: ['LIVRE', 0, 30] },
  { nome: 'Eletroposto Camaragibe', endereco: 'Av. Belmino Correia, 2000 · Camaragibe', lat: -8.023, lng: -34.979, tempoMedio: 50, conectores: [['TIPO2', 22, false]], status: ['LIVRE', null, 90] },
  { nome: 'Recarga Jaboatão Centro', endereco: 'Av. Barreto de Menezes, 500 · Jaboatão', lat: -8.113, lng: -35.015, tempoMedio: 30, conectores: [['CCS2', 50, true]], status: ['OCUPADO', 1, 18] },
]

export const CONTAS_DEMO = {
  motorista: { nome: 'Carla Souza', email: 'motorista@recarga.app' },
  administrador: { nome: 'Helena Lima', email: 'admin@estabelecimento.com' },
  operador: { nome: 'Paulo Rocha', email: 'operador@rede.com' },
  equipe: { nome: 'Equipe Recarga+', email: 'equipe@recarga.app' },
  senha: 'recarga123',
}

export function normalizarBusca(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
}

async function semearCatalogo(tx: Executor) {
  for (const [id, fabricante, nome, cap, consumo, ac, dc, conectores] of MODELOS) {
    await tx.consultar(
      `INSERT INTO modelo_veiculo (id, fabricante, nome, capacidade_bateria_kwh, consumo_kwh_km, potencia_max_ac_kw, potencia_max_dc_kw, conectores)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (id) DO NOTHING`,
      [id, fabricante, nome, cap, consumo, ac, dc, [...conectores]],
    )
  }
  // Atualiza os lugares que já existem: bancos criados antes ganham os apelidos novos.
  for (const [id, nome, endereco, lat, lng, apelidos = ''] of [...LUGARES, ...LUGARES_NORDESTE]) {
    await tx.consultar(
      `INSERT INTO lugar (id, nome, endereco, latitude, longitude, busca) VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (id) DO UPDATE SET nome = EXCLUDED.nome, endereco = EXCLUDED.endereco,
         latitude = EXCLUDED.latitude, longitude = EXCLUDED.longitude, busca = EXCLUDED.busca`,
      [id, nome, endereco, lat, lng, normalizarBusca(`${nome} ${endereco} ${apelidos}`)],
    )
  }
}

async function garantirContasNovas(tx: Executor) {
  const [existe] = await tx.consultar('SELECT 1 FROM usuario WHERE email = $1', [CONTAS_DEMO.equipe.email])
  if (existe) return
  await tx.consultar(
    `INSERT INTO usuario (nome, email, senha_hash, papel) VALUES ($1, $2, $3, 'EQUIPE') ON CONFLICT (email) DO NOTHING`,
    [CONTAS_DEMO.equipe.nome, CONTAS_DEMO.equipe.email, await gerarHashSenha(CONTAS_DEMO.senha)],
  )
}

async function semearDemo(tx: Executor) {
  const senhaHash = await gerarHashSenha(CONTAS_DEMO.senha)
  const criarConta = async (conta: { nome: string; email: string }, papel: string) => {
    const [linha] = await tx.consultar<{ id: string }>(
      'INSERT INTO usuario (nome, email, senha_hash, papel) VALUES ($1, $2, $3, $4) RETURNING id',
      [conta.nome, conta.email, senhaHash, papel],
    )
    return linha.id
  }
  const motoristaId = await criarConta(CONTAS_DEMO.motorista, 'MOTORISTA')
  const adminId = await criarConta(CONTAS_DEMO.administrador, 'ADMINISTRADOR')
  await criarConta(CONTAS_DEMO.operador, 'OPERADOR')

  for (const p of [...POSTOS, ...POSTOS_NORDESTE]) {
    await inserirPosto(tx, p, 'doAdmin' in p && p.doAdmin ? adminId : null, motoristaId)
  }
}

/**
 * Bancos semeados antes da lista do Nordeste ganham os postos que faltam (pelo nome),
 * sem mexer nos que já existem.
 */
async function garantirPostosNovos(tx: Executor) {
  const existentes = new Set(
    (await tx.consultar<{ nome: string }>('SELECT nome FROM ponto_recarga')).map((l) => l.nome),
  )
  const faltando = POSTOS_NORDESTE.filter((p) => !existentes.has(p.nome))
  if (faltando.length === 0) return
  const [motorista] = await tx.consultar<{ id: string }>('SELECT id FROM usuario WHERE email = $1', [
    CONTAS_DEMO.motorista.email,
  ])
  for (const p of faltando) await inserirPosto(tx, p, null, motorista?.id ?? null)
}

async function inserirPosto(tx: Executor, p: PostoSemente, adminId: string | null, motoristaId: string | null) {
  const [ponto] = await tx.consultar<{ id: string }>(
    `INSERT INTO ponto_recarga (administrador_id, nome, endereco, latitude, longitude, horario_funcionamento, tempo_medio_recarga_min)
     VALUES ($1, $2, $3, $4, $5, '24 horas', $6) RETURNING id`,
    [adminId, p.nome, p.endereco, p.lat, p.lng, p.tempoMedio],
  )
  for (const [tipo, potencia, dc] of p.conectores) {
    await tx.consultar('INSERT INTO conector (ponto_id, tipo, potencia_kw, corrente_dc) VALUES ($1, $2, $3, $4)', [
      ponto.id,
      tipo,
      potencia,
      dc,
    ])
  }
  if (p.status) {
    const [situacao, fila, haMin] = p.status
    await tx.consultar(
      `INSERT INTO status_ponto_recarga (ponto_id, situacao, veiculos_na_fila, origem, atualizado_em)
       VALUES ($1, $2, $3, 'SIMULACAO', now() - make_interval(mins => $4::int))`,
      [ponto.id, situacao, fila, haMin],
    )
  }
  // Histórico simulado de 30 dias: mais uso no fim da tarde e aos sábados.
  await tx.consultar(
    `INSERT INTO sessao_carga (ponto_id, inicio, duracao_min, espera_min)
     SELECT ponto_id, inicio, duracao_min, espera_min FROM (
       SELECT $1::uuid AS ponto_id,
              -- Dia no horário de Recife, das 6h às 22h.
              (dia + make_interval(hours => 6 + floor(random() * 16)::int, mins => floor(random() * 60)::int))
                AT TIME ZONE 'America/Recife' AS inicio,
              20 + floor(random() * 30)::int AS duracao_min,
              floor(random() * $2::int)::int AS espera_min
       FROM generate_series(date_trunc('day', now() AT TIME ZONE 'America/Recife') - interval '29 days',
                            date_trunc('day', now() AT TIME ZONE 'America/Recife'), interval '1 day') AS dia,
            generate_series(1, $3::int) AS n
       WHERE random() < CASE extract(dow FROM dia) WHEN 6 THEN 0.95 WHEN 0 THEN 0.35 ELSE 0.6 END
     ) s
     -- Nada no futuro: hoje só até agora.
     WHERE inicio <= now()`,
    [ponto.id, p.movimentado ? 45 : 20, p.sessoesPorDia ?? 14],
  )
  if (!motoristaId) return
  await tx.consultar(
    `INSERT INTO relato_fila (ponto_id, usuario_id, veiculos_na_fila, criado_em)
     SELECT $1, $2, floor(random() * 4)::int, now() - make_interval(hours => floor(random() * 720)::int)
     FROM generate_series(1, $3::int)`,
    [ponto.id, motoristaId, p.movimentado ? 12 : 3],
  )
}

/** Semeia o catálogo e, se pedido e o banco estiver vazio, os dados de demonstração. */
export async function semear(banco: Banco, comDemo: boolean): Promise<{ demoCriada: boolean }> {
  return banco.transacao(async (tx) => {
    await semearCatalogo(tx)
    if (!comDemo) return { demoCriada: false }
    const [{ total }] = await tx.consultar<{ total: number }>('SELECT count(*)::int AS total FROM usuario')
    // Contas que chegaram depois (bancos já semeados também ganham): só cria se não existir.
    await garantirContasNovas(tx)
    if (total > 0) {
      await garantirPostosNovos(tx)
      return { demoCriada: false }
    }
    await semearDemo(tx)
    return { demoCriada: true }
  })
}
