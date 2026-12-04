# Prompts de desenvolvimento

Prompts usados para construir o Recarga+, e não pelo app. PR-01 a PR-10 vêm da Entrega Parcial
(outubro/2026); PR-01 a PR-03 foram reescritos depois, a partir dos documentos, porque o texto
original se perdeu. PR-12 em diante são do desenvolvimento do MVP com o Claude Code
(novembro e dezembro/2026); os trechos entre aspas foram encurtados.

| ID | Ferramenta | Objetivo | Resultado e ajuste |
| --- | --- | --- | --- |
| PR-01 | Claude | Pesquisar PlugShare, EVgo, ChargePoint e Electrify America | A IA disse "verde = disponível" em todas; só vale para duas. Passamos a exigir fonte oficial |
| PR-02 | Claude | Benchmark com 7 concorrentes e SWOT | A imagem precisou ser refeita em alta resolução |
| PR-03 | Claude | 6 diagramas UML em PlantUML | Uma nota citava o requisito errado; corrigida |
| PR-04 | Claude | Explicação "Por que este posto?" | Virou o prompt do produto: [explicacao-claude.md](../produto/explicacao-claude.md) |
| PR-05 | Claude | Agente-persona para ensaiar entrevistas | Concordava com tudo; passamos a exigir 2 objeções e 1 contradição |
| PR-06 | Claude | Pacote dos 5 entregáveis | Primeira versão formal e longa demais; reescrita |
| PR-07 | Claude | 12 cenários de teste de ouro do motor | A IA erra conta: cada resultado foi refeito à mão antes de virar teste |
| PR-08 | Claude (canvas) | Telas, fluxos e design system | Primeira versão escura e com login por perfil; refeita |
| PR-09 | Claude | Cruzar requisitos e telas | Apontou a divergência Node.js × ASP.NET; o squad escolheu Node.js |
| PR-10 | Gemini Pro | Revisar a entrega contra o modelo | Tabela Atende / Atende em parte / Não atende |
| PR-11 | — | Assistente de voz (prompt do produto) | [assistente-voz-openai.md](../produto/assistente-voz-openai.md) |
| PR-12 | Claude Code | Modo viagem: "se o carro tiver autonomia, segue; senão, recomenda o posto mais rápido" | Falhou: a 1ª versão escolhia a parada só pela próxima etapa e deixava o carro sem saída no sertão. Os testes pegaram; ajustado com busca em rede (Dijkstra) |
| PR-13 | Claude Code | "Carregar mesmo assim" com destino definido | Falhou: recomendou o Cabo de Santo Agostinho, na direção contrária. Ajustado em duas etapas (ver CHANGELOG, v2.1 e v2.2) |
| PR-14 | Claude Code | Coordenadas dos 52 destinos | Falhou: o Parque Dona Lindu caiu no mar e Paulista ficou a 6 km. Conferido um a um no OpenStreetMap |

Os casos PR-12 a PR-14 estão detalhados no item 1.5 da Entrega Final.
