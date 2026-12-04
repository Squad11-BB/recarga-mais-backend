# Recarga+ · Backend

API do Recarga+ em Node.js + TypeScript, organizada em camadas (seção 4 da Entrega Parcial).
Recomenda o posto de recarga para o carro elétrico:

1. **Regras primeiro:** só entram postos compatíveis com o carro, alcançáveis com a bateria atual
   e fora de manutenção (RN03, RN04, RN05).
2. **Tempo total = deslocamento + espera + recarga** (RN02). A espera é a fila informada pela
   estação × o tempo médio de recarga.
3. **A IA escolhe o mais adequado ao veículo** entre os aprovados. Se ela falhar, a ordem é pelo
   menor tempo total, e em empate vence o dado mais recente (RN07).
4. **A explicação "Por que este posto?"** é escrita por IA (Claude) só com os números do cálculo,
   e é conferida antes de aparecer.
5. **Assistente de voz (ChatGPT):** o navegador transcreve a fala; a API entende se é um destino
   ou um pedido de posto, com um prompt que só trata de rota e de postos. Lugares, postos e tempos
   vêm sempre do Recarga+, nunca da IA.

Os **postos e as filas são simulados**: 18 postos fictícios em Recife e região, com 30 dias de
histórico de uso para as métricas, e mais 177 na rede do Nordeste para o modo viagem (195 no
total). Os destinos são 23 lugares de Recife e 29 cidades do Nordeste, com coordenadas conferidas
no OpenStreetMap.

Os prompts das IAs e o histórico das versões estão em [`prompts/`](prompts/README.md).

## Como rodar

```bash
npm install
npm run dev        # http://localhost:3333/api/v1
```

Sem configurar nada, a API usa o **PGlite** (PostgreSQL embutido, gravado em `./.dados`), cria as
contas e os postos de demonstração e calcula as rotas pela distância em linha reta. Para usar o
PostgreSQL de verdade, defina `DATABASE_URL` no `.env` (veja `.env.example`) ou suba tudo com Docker:

```bash
docker compose up --build   # API em :3333 e PostgreSQL em :5433
```

Para o frontend usar esta API, crie `recarga-mais-frontend/.env` com
`VITE_API_URL=http://localhost:3333`.

| Comando             | O que faz                                                  |
| ------------------- | ---------------------------------------------------------- |
| `npm run dev`       | API com recarga automática                                 |
| `npm test`          | Testes (regras, IA, explicação e a API inteira)            |
| `npm run typecheck` | Confere os tipos                                           |
| `npm run lint`      | Linter (oxlint)                                            |
| `npm run build`     | Gera `dist/` para produção (`npm start`)                   |

## Deploy na Vercel

A API roda como uma função da Vercel (plano Hobby), com o banco no **Neon** (PostgreSQL grátis).
O `npm run dev` e o Docker continuam iguais; só a entrada muda:

| Arquivo          | Papel                                                                          |
| ---------------- | ------------------------------------------------------------------------------ |
| `vercel.json`    | Compila com `npm run build`, manda todas as rotas para a função, região São Paulo (`gru1`) |
| `api/index.js`   | A função: reexporta `dist/vercel.js`                                            |
| `src/vercel.ts`  | Prepara o banco no 1º pedido da instância e entrega os pedidos ao app Express   |
| `public/`        | Única pasta servida como arquivo estático (só um `robots.txt`)                  |

O que muda em relação ao servidor sempre ligado:

- **Simulação de filas:** sem relógio. Ao consultar postos ou recomendar, o passo é dado se o último
  tem mais de 2 minutos (hora guardada no banco, com trava contra passos em dobro).
- **Segundo plano:** o pedido de rotas que continua depois da resposta usa o `waitUntil` da Vercel
  (`infrastructure/segundoPlano.ts`).
- **Conexões:** no máximo 3 por instância. Use a connection string **com `-pooler`** do Neon.
- **Migrações:** rodam com uma trava do PostgreSQL, então instâncias que ligam juntas esperam a vez.
- **Cache de rotas e limite de pedidos:** continuam em memória, por instância.

Passos:

1. No Neon, crie o projeto na região **São Paulo** e copie a connection string com `-pooler`.
2. Na Vercel, importe este repositório (preset *Other*; o `vercel.json` já define o resto).
3. Variáveis: `NODE_ENV=production`, `DATABASE_URL`, `JWT_SECRET` (32+ caracteres),
   `CORS_ORIGENS` (endereço do frontend), `SEMEAR_DEMO=true`, `SIMULAR_FILAS=true`, `ORS_API_KEY`.
4. Teste em `https://<projeto>.vercel.app/api/v1/saude`.
5. No frontend, defina `VITE_API_URL=https://<projeto>.vercel.app` e faça um Redeploy.

## Contas de demonstração

Criadas com `SEMEAR_DEMO=true`. Senha de todas: `recarga123`.

| Papel         | E-mail                      | Onde entra   |
| ------------- | --------------------------- | ------------ |
| Motorista     | `motorista@recarga.app`     | App          |
| Administrador | `admin@estabelecimento.com` | Painel web   |
| Operador      | `operador@rede.com`         | Painel web   |
| Equipe Recarga+ | `equipe@recarga.app`      | Painel web (aprova os pedidos de cadastro) |

O administrador de exemplo cuida de 3 postos: Eletroposto Beira-Mar, Garagem Pina Energia e Hub Imbiribeira.

## Variáveis de ambiente

| Variável            | Padrão                  | Para que serve                                                     |
| ------------------- | ----------------------- | ------------------------------------------------------------------ |
| `DATABASE_URL`      | vazio (PGlite)          | PostgreSQL. Obrigatório em produção                                |
| `JWT_SECRET`        | gerado a cada início    | Assina os logins. Obrigatório em produção (32+ caracteres)         |
| `CORS_ORIGENS`      | `http://localhost:5173` | Quem pode chamar a API                                             |
| `SEMEAR_DEMO`       | `false`                 | Cria contas, postos e histórico simulados                          |
| `SIMULAR_FILAS`     | `false`                 | Muda as filas dos postos simulados a cada 2 minutos (na Vercel, na consulta) |
| `ORS_API_KEY`       | vazio (linha reta)      | Rotas reais pelo OpenRouteService (chave grátis)                   |
| `ANTHROPIC_API_KEY` | vazio (texto padrão)    | Explicação por IA                                                  |
| `ANTHROPIC_MODELO`  | `claude-opus-5-5`       | Modelo da explicação                                               |
| `OPENAI_API_KEY`    | vazio (palavras-chave)  | Assistente de voz pelo ChatGPT                                     |
| `OPENAI_MODELO`     | `gpt-5.5`               | Modelo do assistente de voz                                        |

## Endpoints (`/api/v1`)

| Método e rota                          | Quem               | O que faz                                              |
| -------------------------------------- | ------------------ | ------------------------------------------------------ |
| `GET /saude`                           | Público            | Estado da API, do banco, das rotas e da IA             |
| `POST /auth/login`, `POST /auth/cadastro` | Público         | Login (token com o papel) e cadastro de motorista      |
| `POST /consentimentos/localizacao`     | Público            | Registra o consentimento de quem tem conta (LGPD)      |
| `GET /modelos-veiculo`                 | Público            | Lista de modelos de carro                              |
| `GET /pontos?lat&lng&raioKm`           | Público            | Postos próximos com status e fila                      |
| `POST /recomendacoes`                  | Público            | Recomendação (regras + IA); com `destino`, modo viagem |
| `POST /recomendacoes/:id/explicacao`   | Público            | "Por que este posto?"                                  |
| `POST /recomendacoes/:id/avaliacao`    | Público            | "A recomendação ajudou?" (US39), uma por recomendação  |
| `GET /rotas?origemLat&origemLng&destinoLat&destinoLng` | Público | Rota pelas ruas, com linha e instruções (curvas) |
| `POST /rotas/preparar`                 | Público            | Adianta os tempos até os postos próximos (responde 202) |
| `POST /assistente/interpretar`         | Público            | Entende o texto falado: destino ou pedido de posto     |
| `GET /destinos?q`                      | Público            | Busca de destino                                       |
| `GET/POST /destinos-recentes`          | Com conta          | Os 3 destinos recentes (convidado: vazio)              |
| `POST /pontos/:id/relatos-fila`        | Motorista          | Relato colaborativo de fila                            |
| `POST /solicitacoes-cadastro`          | Público            | Pedido de cadastro do estabelecimento                  |
| `GET /painel/pontos`                   | Administrador      | Os próprios pontos                                     |
| `PATCH /painel/pontos/status`          | Administrador      | Atualiza status e fila (data e hora registradas)       |
| `POST /painel/pontos`, `PUT/DELETE /painel/pontos/:id` | Administrador | Cadastra, edita e desativa pontos e conectores (US22) |
| `GET /painel/pontos/:id/historico`     | Administrador      | Histórico de status do ponto (RF21)                    |
| `GET /painel/metricas?periodo`         | Operador           | Sessões, espera, uso, relatos e "ajudou?"              |
| `GET /painel/rede/postos`              | Operador           | Postos da rede, com os dados velhos primeiro (US37)    |
| `GET /painel/solicitacoes?situacao`    | Equipe Recarga+    | Pedidos de cadastro (pendentes, aprovados, recusados)  |
| `POST /painel/solicitacoes/:id/aprovar` | Equipe Recarga+   | Cria o login do Administrador; devolve a senha temporária uma vez (US36) |
| `POST /painel/solicitacoes/:id/recusar` | Equipe Recarga+   | Recusa com motivo                                      |

Os formatos estão em `src/domain/contratos.ts`, que é uma cópia de
`recarga-mais-frontend/src/services/contratos.ts`: os dois arquivos precisam ficar iguais.

Todo erro sai como `{ codigo, mensagem, rastreio }`. O `rastreio` também vem no cabeçalho
`X-Request-Id` e nos registros, para achar o problema.

## Modo viagem (pedido com destino)

Com `destino` no pedido de recomendação (`src/domain/viagem.ts`):

- **A bateria chega** ao destino com pelo menos 15%: `viagem.chegaSemParar = true`, sem itens. O app segue direto.
- **Não chega**: os itens são as paradas possíveis, ordenadas pelo **menor tempo da viagem inteira**
  (ir até o posto + fila + recarga + resto até o destino). Cada parada diz até quanto carregar
  (`viagem.cargaAtePct`): só o necessário para chegar com reserva, no máximo 80%.
- **Uma parada por vez**: depois de carregar, o app pede de novo e recebe a próxima, com a fila do momento.
- Para não indicar um posto sem saída, o resto da viagem é estimado pela rede de postos
  (Dijkstra a partir do destino, trechos em linha reta × 1,25). Só vale a parada de onde dá para seguir.
- **Sem parada fora de mão**: sai da lista o posto que acrescenta mais de 15 km ao caminho direto
  (até o posto + do posto ao destino − direto), mesmo sem fila. Se nenhum posto cumpre isso
  (bateria quase no fim), vale a lista inteira.
- Nenhuma parada ao alcance: `motivoSemPontos = 'NENHUM_NO_CAMINHO'`.
- **Carregar mesmo assim** (`carregarMesmoAssim: true`, a bateria chega): os itens são os postos perto do
  caminho, com até 15 min de desvio ao volante, carregando até `nivelAlvoPct` e ordenados pelo tempo até o
  destino (ir até o posto + fila + recarga + do posto ao destino). Nenhum: `'NENHUM_PERTO_DO_CAMINHO'`.

`tests/viagem.test.ts` faz viagens inteiras saindo de Recife (Salvador e São Luís, com CCS2 e CHAdeMO), parada por parada.

## Limites de tempo e alternativas

| Situação                                  | O que acontece                                                    |
| ----------------------------------------- | ----------------------------------------------------------------- |
| Serviço de rotas passa de 1,2 s ou falha  | Usa a distância aproximada e avisa (`DESLOCAMENTO_ESTIMADO`)      |
| Rota detalhada (navegação) passa de 4 s   | Devolve a linha reta; o app tenta de novo em 5 s                  |
| IA de adequação falha ou passa de 300 ms  | Ordena pelo menor tempo total e avisa (`IA_INDISPONIVEL`)         |
| IA tenta incluir um posto que as regras tiraram | A resposta da IA é descartada; vale o menor tempo total     |
| Explicação passa de 3 s, falha ou cita número que não existe no cálculo | Texto padrão, sem mensagem de erro |
| Assistente de voz passa de 4 s ou falha   | Entende por palavras-chave                                        |
| Assistente sugere frase com número ou link | Usa a frase padrão (a IA não pode inventar tempo ou distância)   |
| Destino falado não existe no cadastro     | "Não encontrei esse destino" (a IA não cria lugares)              |
| Muitos pedidos seguidos                   | 429 (também protege o custo das APIs pagas)                       |

## Estrutura

```
src/
├── api/              rotas, validação (zod) e middlewares (acesso, erros)
├── application/      MotorRecomendacao, explicação, contas, pontos e as interfaces (portas.ts)
├── domain/           contratos, regras RN01 a RN07, geo e erros
├── infrastructure/
│   ├── banco/        PostgreSQL ou PGlite, migrações, dados simulados e repositórios
│   ├── rotas/        OpenRouteService e a estimativa em linha reta
│   ├── ia/           adequação ao veículo, explicação (Claude), assistente de voz (ChatGPT e palavras-chave)
│   ├── seguranca/    senhas (Argon2id) e tokens (JWT)
│   └── simulacao/    filas que mudam sozinhas (dados simulados)
├── app.ts            Express: segurança, CORS, registros e rotas
└── server.ts         inicia banco, migrações, dados e servidor
tests/                unitários, cálculos feitos à mão e integração da API
```

## Assistente de voz

Fluxo: o navegador transcreve a fala (Web Speech API) → `POST /assistente/interpretar` com o texto →
o ChatGPT classifica em `IR_PARA_DESTINO`, `RECOMENDAR_POSTO`, `FORA_DO_ESCOPO` ou `NAO_ENTENDI` →
a API procura o destino no cadastro e monta a resposta → o app fala com a síntese de voz do navegador.

- **Sem `OPENAI_API_KEY` (modo padrão, sem custo)**, o assistente entende por palavras-chave
  (`src/infrastructure/ia/interpretadorRegras.ts`): "me leva para…", "leva eu no…", "vou pro…",
  "tô indo pra…", "como chego no…", pedidos de posto ("bateria acabando", "onde carrego") e
  assuntos fora de rota e postos. A mesma lógica está no servidor simulado do frontend.
- O prompt do ChatGPT está em `src/infrastructure/ia/interpretadorOpenAI.ts`. A saída é JSON com formato fixo.
- Só o texto transcrito vai para a OpenAI: nada de localização, e-mail ou nome. `store: false`
  pede para a conversa não ficar guardada.
- A resposta falada sobre o posto recomendado é montada pelo app com os números do motor.
- No Chrome, o reconhecimento de voz do navegador envia o áudio ao Google. Isso está na
  política de privacidade do app.

## Observações

- **IA de adequação:** hoje é uma soma ponderada de fatores (`infrastructure/ia/adequacaoPonderada.ts`).
  Um modelo treinado precisa de histórico de recargas, que ainda não existe; quando existir, ele
  entra no lugar implementando a interface `AvaliadorAdequacao`.
- **Rotas:** sem `ORS_API_KEY`, o tempo de viagem é estimado pela linha reta × 1,35 a 28 km/h.
  Com a chave, usa o OpenRouteService no endereço novo (`api.heigit.org`; o antigo foi desligado em
  nov/2026). Daqui ele leva de 1 a 2 s, mais que o limite de 1,2 s da recomendação. Por isso os
  resultados ficam guardados por 15 minutos (`infrastructure/rotas/cacheRotas.ts`), o pedido continua
  em segundo plano quando a recomendação desiste de esperar, e o app chama `/rotas/preparar`
  enquanto o motorista escolhe o destino.
- **Busca de destino:** usa uma lista de lugares de Recife no banco (tabela `lugar`), não um geocodificador.
- **Banco:** o DER da entrega ganhou as tabelas de relato de fila, pedido de cadastro, destinos
  recentes, lugares e sessões de carga, o papel Operador e a nota de adequação.
