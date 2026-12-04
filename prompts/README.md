# Prompts do Recarga+

| Pasta ou arquivo | O que tem |
| --- | --- |
| [produto/explicacao-claude.md](produto/explicacao-claude.md) | PR-04: explicação "Por que este posto?" (Claude) |
| [produto/assistente-voz-openai.md](produto/assistente-voz-openai.md) | PR-11: assistente de voz (ChatGPT) |
| [desenvolvimento/](desenvolvimento/README.md) | Prompts usados para construir o app (PR-01 a PR-14) |
| [CHANGELOG-PROMPTS.md](CHANGELOG-PROMPTS.md) | Histórico das versões, com os commits |

Regras:

1. O texto que roda fica no código (`src/infrastructure/ia/`). O teste `tests/prompts.test.ts`
   falha se o arquivo daqui ficar diferente do código.
2. Toda mudança de prompt entra no CHANGELOG, com data, motivo e commit.
3. Nenhum dado pessoal (nome, e-mail, localização) entra em prompt.
