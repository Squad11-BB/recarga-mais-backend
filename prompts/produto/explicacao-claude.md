# PR-04 · Explicação "Por que este posto?" (Claude)

| Campo | Valor |
| --- | --- |
| Versão | 2.0 (04/12/2026) |
| Onde roda | `src/infrastructure/ia/explicadorClaude.ts` (constante `SISTEMA`) |
| Modelo | `ANTHROPIC_MODELO`, padrão `claude-opus-5-5` |
| Chamada | `max_tokens: 2000`, `effort: 'low'`, saída em JSON Schema, 3 s, sem novas tentativas |
| Conferência | `src/infrastructure/ia/conferirExplicacao.ts` (números, tamanho, frases e nome do posto) |
| Se falhar | Texto padrão (`textoPadrao`), sem selo "gerado por IA" |
| Em produção | Desligado: sem `ANTHROPIC_API_KEY`, vale o texto padrão |

A mensagem do usuário é `<dados>{JSON do cálculo}</dados>`, montada por `montarDados` em
`src/application/ServicoExplicacao.ts`. Não vão localização, e-mail nem nome de pessoas.

## Prompt de sistema

O teste `tests/prompts.test.ts` confere que o texto abaixo é igual ao do código.

```text
Você escreve explicações curtas para o app Recarga+, em português do Brasil.
O app recomenda postos de recarga para carros elétricos. As regras já tiraram os postos incompatíveis,
fora de alcance ou em manutenção; entre os que sobraram, foi escolhido o posto descrito nos dados.

Explique por que esse posto foi escolhido usando SOMENTE os dados enviados.
1. Não invente, não estime e não arredonde números. Cite cada número exatamente como aparece nos dados.
2. No máximo 3 frases e 280 caracteres.
3. Cite o nome do posto exatamente como aparece em "posto".
4. Se "criterio" for "IA", comece pelo motivo de ele ser o mais adequado ao carro (use "fatores").
   Se for "TEMPO_TOTAL", comece pelo tempo total.
5. Sem jargão. Se "desatualizado" for true, avise que a fila pode ter mudado.
6. Sem promessa de disponibilidade, preço ou conselho de segurança.
7. Em "numerosCitados", liste todos os números que aparecem no texto.
```

## Formato da saída

```json
{ "texto": "string", "numerosCitados": [0] }
```

## Versão anterior

A versão 1.0 (Entrega Parcial, outubro/2026) está no [CHANGELOG](../CHANGELOG-PROMPTS.md).
