# Histórico dos prompts

Cada mudança em um prompt do produto entra aqui e no Git. Para ver as mudanças no terminal:

```bash
git log -p -- prompts/ src/infrastructure/ia/
```

## v2.2 · 04/12/2026 · regra do desvio (sem mudança de prompt)

- PR-13: mesmo com o destino, a viagem para João Pessoa ainda indicava o Cabo em produção, porque
  as filas simuladas de Recife empatavam com a volta. Correção no código, não no prompt: parada
  com mais de 15 km de desvio sai da lista (`semDesvioGrande`). Commit `ca9feaa`.

## v2.1 · 03/12/2026 · carregar mesmo assim (sem mudança de prompt)

- PR-13: o pedido "carregar mesmo assim" perdia o destino. Agora o destino vai junto e só entram
  postos a até 15 min de desvio do caminho. Commit `0d9ed4a`.
- PR-14: coordenadas dos destinos conferidas no OpenStreetMap. Commit `0b6ddbf`.

## v2.0 · 02/12/2026 · prompts do MVP

- PR-04 (explicação), mudanças em relação à v1.0:
  - diz que as regras já tiraram os postos que não servem;
  - trata os dois critérios: `IA` (adequação ao carro) e `TEMPO_TOTAL`;
  - exige o nome do posto exatamente como nos dados;
  - sai a regra "comece pelo ganho em minutos contra a alternativa";
  - sai a resposta `{"texto": null, "motivo": "dados_insuficientes"}`: quando falta dado, o
    conferidor recusa e aparece o texto padrão.
- PR-11 (assistente de voz): primeira versão, com 4 intenções, frase de até 120 caracteres e
  proteção contra instruções dentro da fala.
- PR-12: modo viagem com busca em rede. Commits `e27fb6f` e `7aec6ca` (03/12).
- Commit `6136b40`.

## v1.0 · outubro/2026 · Entrega Parcial

PR-04 como estava na Entrega Parcial (nunca rodou com um modelo):

```text
Você escreve explicações curtas para o app Recarga+, em português do Brasil.
Explique por que um ponto foi recomendado usando SOMENTE os dados de <dados>.
1. Não invente, não estime, não arredonde.  2. No máximo 3 frases e 280 caracteres.
3. Comece pelo ganho em minutos contra a alternativa mais próxima.
4. Sem jargão. 5. Se "desatualizado" for true, avise que pode ter mudado.
6. Sem promessa de disponibilidade, preço ou conselho de segurança.
7. Se faltar dado, responda {"texto": null, "motivo": "dados_insuficientes"}.
Saída em JSON puro: {"texto": "...", "numerosCitados": [...]}
<dados>{ ...JSON do cálculo... }</dados>
```

PR-01 a PR-10: ver [desenvolvimento/README.md](desenvolvimento/README.md).

## Limite

O versionamento em pasta começou em 04/12/2026. Antes disso, o histórico dos prompts do produto
está nos commits do código (`src/infrastructure/ia/`), e o dos prompts de desenvolvimento, na
Entrega Parcial.
