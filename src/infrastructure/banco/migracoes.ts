import { type Banco, executarScript } from './banco.js'

/**
 * Migrações do banco, em ordem. Nunca altere uma migração já aplicada:
 * crie uma nova no fim da lista.
 *
 * Diferenças em relação ao DER da Entrega Parcial: papel OPERADOR, pedido de
 * cadastro, relato de fila, destinos recentes, lugares (busca de destino),
 * sessões de carga (métricas) e a nota de adequação da IA nos itens.
 */
const MIGRACOES: { nome: string; sql: string }[] = [
  {
    nome: '001_inicial',
    sql: `
CREATE TABLE usuario (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  email text NOT NULL UNIQUE,
  senha_hash text NOT NULL,
  papel text NOT NULL CHECK (papel IN ('MOTORISTA', 'ADMINISTRADOR', 'OPERADOR')),
  consentimento_geo boolean,
  consentimento_em timestamptz,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE modelo_veiculo (
  id text PRIMARY KEY,
  fabricante text NOT NULL,
  nome text NOT NULL,
  capacidade_bateria_kwh double precision NOT NULL,
  consumo_kwh_km double precision NOT NULL,
  potencia_max_ac_kw double precision NOT NULL,
  potencia_max_dc_kw double precision NOT NULL,
  conectores text[] NOT NULL
);

CREATE TABLE ponto_recarga (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  administrador_id uuid REFERENCES usuario (id),
  nome text NOT NULL,
  endereco text NOT NULL,
  latitude double precision NOT NULL,
  longitude double precision NOT NULL,
  horario_funcionamento text,
  tempo_medio_recarga_min integer NOT NULL DEFAULT 30,
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now()
);

-- Busca por região: filtro pela caixa de latitude/longitude e conta exata na aplicação.
CREATE INDEX ponto_recarga_local ON ponto_recarga (latitude, longitude);

CREATE TABLE conector (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ponto_id uuid NOT NULL REFERENCES ponto_recarga (id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('CCS2', 'TIPO2', 'CHADEMO', 'GBT')),
  potencia_kw double precision NOT NULL,
  corrente_dc boolean NOT NULL
);

CREATE INDEX conector_ponto ON conector (ponto_id);

-- Histórico de status (RF21): o status atual é o registro mais recente.
CREATE TABLE status_ponto_recarga (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ponto_id uuid NOT NULL REFERENCES ponto_recarga (id) ON DELETE CASCADE,
  situacao text NOT NULL CHECK (situacao IN ('LIVRE', 'OCUPADO', 'EM_FILA', 'MANUTENCAO')),
  veiculos_na_fila integer CHECK (veiculos_na_fila >= 0),
  atualizado_por uuid REFERENCES usuario (id),
  origem text NOT NULL CHECK (origem IN ('ESTACAO', 'MOTORISTA', 'SIMULACAO')),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX status_ponto_recente ON status_ponto_recarga (ponto_id, atualizado_em DESC);

CREATE TABLE relato_fila (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ponto_id uuid NOT NULL REFERENCES ponto_recarga (id) ON DELETE CASCADE,
  usuario_id uuid NOT NULL REFERENCES usuario (id),
  veiculos_na_fila integer NOT NULL CHECK (veiculos_na_fila >= 0),
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE recomendacao (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid REFERENCES usuario (id),
  modelo_id text REFERENCES modelo_veiculo (id),
  origem_lat double precision NOT NULL,
  origem_lng double precision NOT NULL,
  nivel_bateria integer NOT NULL,
  nivel_alvo integer NOT NULL,
  criterio text NOT NULL CHECK (criterio IN ('IA', 'TEMPO_TOTAL')),
  fonte_deslocamento text NOT NULL CHECK (fonte_deslocamento IN ('SERVICO_ROTAS', 'ESTIMADO')),
  gerada_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE item_recomendacao (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recomendacao_id uuid NOT NULL REFERENCES recomendacao (id) ON DELETE CASCADE,
  ponto_id uuid NOT NULL REFERENCES ponto_recarga (id),
  posicao integer NOT NULL,
  tempo_deslocamento_min integer NOT NULL,
  tempo_espera_min integer NOT NULL,
  tempo_recarga_min integer NOT NULL,
  tempo_total_min integer NOT NULL,
  adequacao_nota integer,
  -- O item completo, como foi mostrado ao motorista (usado na explicação).
  dados jsonb NOT NULL
);

CREATE INDEX item_recomendacao_rec ON item_recomendacao (recomendacao_id);

CREATE TABLE lugar (
  id text PRIMARY KEY,
  nome text NOT NULL,
  endereco text NOT NULL,
  latitude double precision NOT NULL,
  longitude double precision NOT NULL,
  -- Nome e endereço sem acentos e em minúsculas, para a busca.
  busca text NOT NULL
);

CREATE TABLE destino_recente (
  usuario_id uuid NOT NULL REFERENCES usuario (id) ON DELETE CASCADE,
  destino_id text NOT NULL,
  nome text NOT NULL,
  endereco text NOT NULL,
  latitude double precision NOT NULL,
  longitude double precision NOT NULL,
  usado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_id, destino_id)
);

CREATE TABLE solicitacao_cadastro (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome_estabelecimento text NOT NULL,
  cnpj text NOT NULL,
  telefone text NOT NULL,
  endereco text NOT NULL,
  nome_responsavel text NOT NULL,
  email_responsavel text NOT NULL,
  quantidade_pontos integer NOT NULL,
  conectores text[] NOT NULL,
  situacao text NOT NULL DEFAULT 'PENDENTE' CHECK (situacao IN ('PENDENTE', 'APROVADA', 'RECUSADA')),
  criada_em timestamptz NOT NULL DEFAULT now()
);

-- Sessões de carga (base das métricas do Operador). Hoje vêm da simulação.
CREATE TABLE sessao_carga (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ponto_id uuid NOT NULL REFERENCES ponto_recarga (id) ON DELETE CASCADE,
  inicio timestamptz NOT NULL,
  duracao_min integer NOT NULL,
  espera_min integer NOT NULL
);

CREATE INDEX sessao_carga_inicio ON sessao_carga (inicio)
`,
  },
  {
    // US39: "A recomendação ajudou?". Uma resposta por recomendação (a última vale).
    nome: '002_avaliacao_recomendacao',
    sql: `
CREATE TABLE avaliacao_recomendacao (
  recomendacao_id uuid PRIMARY KEY REFERENCES recomendacao (id) ON DELETE CASCADE,
  ponto_id uuid NOT NULL REFERENCES ponto_recarga (id),
  ajudou boolean NOT NULL,
  criada_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX avaliacao_recomendacao_criada ON avaliacao_recomendacao (criada_em)
`,
  },
  {
    // US36: papel da equipe do Recarga+ e a análise dos pedidos de cadastro.
    nome: '003_equipe_aprova_cadastro',
    sql: `
ALTER TABLE usuario DROP CONSTRAINT usuario_papel_check;

ALTER TABLE usuario ADD CONSTRAINT usuario_papel_check
  CHECK (papel IN ('MOTORISTA', 'ADMINISTRADOR', 'OPERADOR', 'EQUIPE'));

ALTER TABLE solicitacao_cadastro
  ADD COLUMN analisada_em timestamptz,
  ADD COLUMN analisada_por uuid REFERENCES usuario (id),
  ADD COLUMN motivo_recusa text,
  ADD COLUMN administrador_id uuid REFERENCES usuario (id);

CREATE INDEX solicitacao_cadastro_situacao ON solicitacao_cadastro (situacao, criada_em)
`,
  },
]

export async function migrar(banco: Banco): Promise<string[]> {
  await banco.consultar(
    'CREATE TABLE IF NOT EXISTS migracao (nome text PRIMARY KEY, aplicada_em timestamptz NOT NULL DEFAULT now())',
  )
  const aplicadas = new Set(
    (await banco.consultar<{ nome: string }>('SELECT nome FROM migracao')).map((m) => m.nome),
  )
  const novas: string[] = []
  for (const migracao of MIGRACOES) {
    if (aplicadas.has(migracao.nome)) continue
    await banco.transacao(async (tx) => {
      await executarScript(tx, migracao.sql)
      await tx.consultar('INSERT INTO migracao (nome) VALUES ($1)', [migracao.nome])
    })
    novas.push(migracao.nome)
  }
  return novas
}
