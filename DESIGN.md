# Kito — sistema visual

## Conceito

O Kito segue a gramática dos apps da Apple (macOS Sonoma, Ajustes, Lembretes, Wallet): superfícies calmas, hierarquia por tipografia e espaço, materiais translúcidos só onde ajudam (barra lateral, barra de ferramentas, Spotlight) e controles que o usuário já conhece. A personalidade vem de uma assinatura: **cada módulo e cada categoria tem um ícone de linha dentro de um bloco colorido**, como nos Ajustes do sistema. O símbolo do Kito (gato-terminal) aparece na barra lateral e nos ícones do aplicativo.

Superfície em modo **Operate**: o usuário vem cumprir tarefas. A clareza vence a expressão.

## Aparência e cor de destaque

São duas escolhas independentes em **Configurações → Geral**, gravadas no `localStorage` (`kito.appearance`, `kito.accent`) e aplicadas como `data-theme` e `data-accent` no `<html>`.

- **Aparência:** `auto` (padrão, segue `prefers-color-scheme`), `light`, `dark`.
- **Destaque:** `kito` (padrão, lima da marca), `blue`, `purple`, `orange`, `graphite`.
- Versões anteriores gravavam `kito.theme` (`original`, `light`, `midnight`, `graphite`); o app converte uma vez para o par aparência/destaque.

## Tokens (`public/kito.css`, `:root`)

| Grupo | Claro | Escuro | Uso |
| --- | --- | --- | --- |
| `--bg` | `#f2f2f7` | `#161618` | Fundo da janela |
| `--surface` | `#ffffff` | `#222224` | Painéis e listas agrupadas |
| `--surface-2` | `#f5f5f8` | `#2a2a2d` | Áreas internas, campos secundários |
| `--surface-raised` | `#ffffff` | `#2c2c2e` | Sheets e confirmações |
| `--label` | `#1d1d1f` | `#f5f5f7` | Texto principal |
| `--label-2` | `#6e6e73` | `#a1a1a6` | Metadados (≥ 4,5:1) |
| `--label-3` | `#737378` | `#98989d` | Apoio não essencial |
| `--separator` | `rgba(60,60,67,.14)` | `rgba(255,255,255,.09)` | Linhas de 0,5 px |
| `--sidebar` / `--toolbar` / `--material` | translúcidos com `backdrop-filter` | idem | Materiais |

Destaque: `--accent` (preenchimento), `--accent-ink` (texto sobre o preenchimento), `--accent-text` (texto e links sobre superfícies, AA), `--accent-soft`, `--focus`. O lima da marca usa tinta escura; azul, roxo e grafite usam tinta branca.

Cores do sistema (com variante escura): `--red --orange --yellow --green --mint --teal --cyan --blue --indigo --purple --pink --brown --gray`, cada uma com `--*-text` para texto AA. Entradas usam verde, saídas usam laranja e atrasos usam vermelho, sempre com rótulo junto.

Forma: raios `--r-xs 5` · `--r-sm 7` (botões, campos) · `--r-md 10` · `--r-lg 14` (painéis) · `--r-xl 18` (sheets) · `--r-pill`. Sombras `--shadow-1` (painel), `--shadow-2` (hover), `--shadow-pop` (sheet, Spotlight).

## Tipografia

- `--font`: `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI Variable Text", "Segoe UI", system-ui`. `--font-display` usa as variantes Display. No Windows, isso resolve para Segoe UI Variable, a fonte nativa da plataforma.
- Título grande 30–32 px / 700 / −0,024 em · título de painel 17 px / 600 · corpo 14 px · metadados 12,5–13 px · mínimo 12 px.
- Valores monetários e contagens usam `font-variant-numeric: tabular-nums`.
- Sem rótulos em caixa alta acima de títulos (eyebrows). Datas em português, com só a primeira letra maiúscula.

## Medidas e layout

- Trilho lateral de 96 px com seis áreas (Hoje, Saúde, Trabalho, Organizar, Dinheiro, Mais), ícone de 22 px sobre o rótulo. Barra de ferramentas de 52 px com as abas da área (ou o título da página), data, busca (Ctrl K), avisos e atualizar. Controles de janela do Windows à direita no app desktop.
- Conteúdo com largura máxima de 1180 px e margem de 32 px (16 px no celular).
- Painéis agrupados: fundo `--surface`, raio de 14 px e linhas internas separadas por fios de 0,5 px que começam após o ícone.
- Abaixo de 1040 px o Hoje empilha as colunas. Abaixo de 740 px a barra lateral vira gaveta, os diálogos viram sheets que sobem da borda inferior e os grids ficam em duas colunas.

Configurações mostra um assunto por vez (Geral, Conta e celular, Vagas, Sobre): lista de seções à esquerda e painéis à direita, como em Ajustes. O que é raro fica recolhido (`.settings-more`); estado vazio que não pede ação não ganha painel.

## Componentes reutilizáveis (`public/app.js`)

| Helper | Saída | Classes |
| --- | --- | --- |
| `iconTile(icon, tone, {size, round})` | Ícone em bloco colorido | `.icon-tile .tone-*` (`sm` 22 px, `lg` 40 px, `round`) |
| `categoryVisual(nome)` / `categoryTile(nome, opções)` | Ícone e tom por categoria financeira | mapa `categoryVisuals` |
| `metricCard({icon, tone, label, value, detail, trend})` | Card de métrica com tendência | `.metric-card`, `.trend.up/down/flat`, grade `.metric-grid` |
| `meter(valor, máx, {tone, label, compact})` | `<progress>` com tom | `.meter .tone-*` |
| `ringMeter(%, {tone, size, stroke, text})` | Anel SVG | `.ring` |
| `barChart(items, {height, format, label})` | Colunas SVG `[{label, value, tone}]` | `.chart` |
| `donutChart(segments, {size, stroke, format, center})` | Rosca SVG com legenda | `.donut`, `.donut-legend` |
| `segmented(opções, selecionado, ação, rótulo)` | Controle segmentado (`data-action`, `data-value`) | `.segmented` |
| `chips(opções, selecionado, ação, rótulo)` | Chips de filtro | `.chip-row .chip` |

Também existem `.list-group` / `.list-row` (lista agrupada), `.group-title`, `.status-*` (estados de candidatura), `.custom-check` (círculo dos Lembretes) e `.switch-input + .switch-ui` (interruptor dos Ajustes). Os gráficos usam atributos SVG, nunca `style=""` no HTML, porque a CSP bloqueia estilos inline.

## Movimento

- Curvas: `--ease-out cubic-bezier(.23,1,.32,1)`, `--ease-sheet cubic-bezier(.32,.72,0,1)`.
- Botões e linhas: `scale(.97)` ao pressionar (140 ms). Hover apenas com `(hover: hover) and (pointer: fine)`.
- Troca de página: entrada de 260 ms (opacidade + 6 px), só quando a página muda; atualizações silenciosas não animam.
- Sheets: 240 ms; no celular sobem da borda inferior (320 ms). Toast em pílula na base, 260 ms.
- Spotlight (Ctrl K) **não anima**, porque é usado o tempo todo.
- `prefers-reduced-motion` reduz tudo a esmaecimentos curtos. `prefers-reduced-transparency` troca os materiais por superfícies sólidas.

## Ícones

Traço de 1,7 em grade 24, pontas e junções arredondadas, no espírito do SF Symbols. O conjunto está em `paths` (`app.js`). Módulos: Hoje (`today`, azul), Vagas (`briefcase`, índigo), Correio (`mail`, ciano), Tarefas (`checklist`, laranja), Rotina (`repeat`, verde-azulado), Finanças (`wallet`, verde), Espaços (`folder`, roxo), Meu PC (`monitor`, cinza), Atalhos (`link`, rosa), Configurações (`gear`, cinza). Finanças: `fork tv cloud house car heart book bag receipt dots transfer income expense coins trendUp trendDown chart pie card bank target`.

## Tom de voz

Frases curtas e humanas em português do Brasil. Os verbos das ações são concretos. Os erros dizem o que houve e como tentar de novo. Nada de jargão ou texto decorativo.

## Implementação

Todo o visual está em `public/kito.css`. `style.css`, `liquid.css` e `professional.css` continuam no servidor apenas como arquivos vazios (o mapa de arquivos estáticos ainda os publica) e não são carregados pelo `index.html`. Em telas novas, use os tokens e helpers acima em vez de cores fixas.

## Finanças e Vagas (Fase 2)

- **Finanças** lê `GET /api/finance/overview?month=` (mês atual em `state.financeCurrent`, mês navegado em `state.financeOverview`). Estrutura: barra de mês (‹ mês ›) + controle segmentado Mês/6 meses → resumo (resultado, barra de fluxo, Entrou/Saiu/Ainda a pagar com tendência) → grade de duas colunas (Para onde foi o dinheiro + Orçamentos | Ritmo do mês ou Últimos 6 meses + De onde veio + Maiores gastos) → Contas a pagar | Recorrências → Lançamentos do mês (manual + banco, filtráveis pela categoria tocada) → Bancos (conexões, contas e extrato).
- Helpers novos em `app.js`: `finTile(entrada)` (ícone/cor do catálogo do backend via `financeIcons`), `trendChip({direction, mood})` (`mood:'bad'` deixa um aumento de gasto vermelho), `monthTrend()`, `pairChart(history)` (entradas x saídas por mês), `dailyChart(daily)` (gasto por dia + linha do saldo acumulado), `compactMoney()`.
- `categoryVisual()` consulta primeiro o catálogo do backend; o mapa local é só reserva.
- **Vagas**: linha da vaga com destaques (`jobHighlights` lê `match_reason`), selo de aderência com anel (`.job-score`), detalhe com "Por que combina" (`.job-why`), resultado da busca por fonte (`searchResultDialog`) e confirmação obrigatória de destinatário e anexo antes de aprovar envio por e-mail (`confirmEmailApplication`).
- Larguras proporcionais usam `data-flow` + `--flow` aplicados por JS (a CSP proíbe `style=""` no HTML gerado).
- Em janela sem moldura os controles da janela nunca somem; abaixo de 740 px o botão Atualizar cede o espaço.

## App móvel (mobile/)

- Usa os mesmos tokens, tons e catálogo de categorias do desktop; padrões iOS (título grande, abas, sheets, alvos de 44 px).
- Wordmark "Kito", títulos e tendências no mesmo formato do desktop (`+26,7% vs. mês anterior`); a página de preferências se chama "Configurações".
- **Vagas é acompanhamento manual (adaptação intencional):** o mobile não faz busca automática, triagem nem envio. Os estados são de acompanhamento, com rótulos e tons alinhados aos `.status-*` do desktop: Para revisar (azul), Candidatura enviada (verde), Entrevista (laranja), Aprovada (índigo), Encerrada (cinza). Aderência (0–100) e "Por que combina" são campos opcionais digitados pelo usuário, exibidos com anel de 28 px (`scoreRing`: ≥80 verde, 60–79 destaque, abaixo cinza) e uma linha de motivo.
- Backup continua `version: 1`; `match_score`/`match_reason` são opcionais e validados em `normalizeData`.

## Fase 3 — ajustes da revisão final

- **Material Mica (Windows 11, build 22621+):** a janela Electron usa `backgroundMaterial: 'mica'` com fundo transparente e a página recebe `html.desktop-mica`. Só a barra lateral deixa o material aparecer (`--sidebar-mica`); o conteúdo segue sobre `--bg` sólido. Com `prefers-reduced-transparency`, em telas estreitas, no navegador ou em Windows anterior, a superfície volta a ser sólida. `KITO_DISABLE_MICA=1` desliga.
- **Seleção segue o destaque:** filtros e chips selecionados usam `--accent`/`--accent-ink`; o contador interno inverte as cores.
- **`companyTile(nome)`:** inicial da empresa num bloco suave com tom estável (hash do nome), usado em Vagas e Hoje.
- **Menu de linha (`details.row-menu`):** ações secundárias de uma linha ficam num botão "…" com menu (fecha com clique fora ou Esc). Ações destrutivas usam `.is-destructive`.
- **`plural(n, um, vários)`:** contagens sempre com singular/plural corretos.
- **`.list-more`:** listas longas mostram as primeiras linhas e um botão "Mostrar todos". Finanças mostra 12 lançamentos do mês; o extrato dos bancos fica recolhido, filtrado pelo mês e limitado a 10 linhas, com "Ver extrato completo".
- **Gráficos:** o ritmo do mês tem escala de gasto por dia e o saldo final rotulado no último ponto; meses abreviados com inicial maiúscula; médias explicadas ("Médias calculadas com os 5 meses anteriores").
- **Recorrências:** o valor principal é o total mensal; o que ainda falta cobrar aparece como detalhe.
- **Subtipos de conta:** `CHECKING_ACCOUNT`, `CREDIT_CARD` etc. aparecem em português (`accountSubtype`).
