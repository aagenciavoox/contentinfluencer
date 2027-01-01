# Design System

Content OS uses a token-based design system. Pages compose with shared UI primitives and CSS variables from `src/styles/index.css`.

## Core components

| Component | Path | Use for |
|-----------|------|---------|
| **Text** | `src/components/ui/Text.tsx` | All typography — see hierarchy below |
| **EmptyState** | `src/components/ui/EmptyState.tsx` | Empty lists — use `compact` on mobile |
| **Skeleton** | `src/components/ui/Skeleton.tsx` | Loading placeholders — `SkeletonList`, `SkeletonCard`, `SkeletonRow` |
| **Surface** | `src/components/ui/Surface.tsx` | Cards and panels — see elevation rules below |
| **Card** | `src/components/ui/Card.tsx` | Thin wrapper over Surface (prefer Surface directly) |
| **Badge** | `src/components/ui/Badge.tsx` | Status pills, tags, neutral chips — pass `status` prop with pipeline label for tinted status |
| **AppButton** | `src/components/ui/AppButton.tsx` | Buttons — `variant="primary" \| "secondary" \| "ghost"`. `ghost` só vale com `iconOnly`; com texto, vira `secondary` |
| **ToggleSwitch / ToggleRow** | `src/components/ui/ToggleSwitch.tsx` | A única chave de liga e desliga. `ToggleRow` faz a linha inteira (nome e descrição) ligar a chave |
| **DisclosureButton** | `src/components/ui/DisclosureButton.tsx` | Cabeçalho de seção que abre e fecha: faixa inteira clicável, seta à direita |
| **CollapsibleSectionHeader** | `src/components/ui/CollapsibleSectionHeader.tsx` | Cabeçalho recolhível padronizado (44–48px, ícone na cor da marca, contador discreto, chevron e ações independentes; variantes `standalone` e `card`) |
| **Ajuda** | `src/components/ui/Ajuda.tsx` | Divulgação progressiva acessível por clique, toque e teclado (`Escape` devolve foco ao acionador) |
| **MoreMenu** | `src/components/ui/MoreMenu.tsx` | Menu "⋯". `md` em cabeçalhos (altura de controle, com borda); `sm` em cards e linhas (32px, sem borda). Sempre visível |
| **OperationalList** | `src/components/ui/OperationalList.tsx` | Eyebrow + list + “ver tudo” footer (dashboard-style lists) |
| **ContentRow** | `src/components/ui/ContentRow.tsx` | Título + meta + seta para linhas clicáveis em listas operacionais |
| **Section** | `src/components/ui/Section.tsx` | Seção com `sectionTitle`, descrição opcional e ação à direita |
| **PaginationBar** | `src/components/ui/PaginationBar.tsx` | Paginação — `variant="full"` (numerada) ou `simple` (mobile) |
| **ToolbarSearchInput** | `src/components/ui/ToolbarSearchInput.tsx` | Campo de busca em toolbars e `FilterBar` |
| **SegmentTabs** | `src/components/ui/SegmentTabs.tsx` | O único seletor de aba e de vista (abas da página, Grade/Lista/Kanban, Mês/Semana, redes). Aceita `icon` e `count`; setas trocam a aba. Uma fileira por tela |
| **ChoiceChips** | `src/components/ui/ChoiceChips.tsx` | Escolha única de um valor (Roteiro/Ideia, modo do período). Clicar de novo limpa. Nunca para aba nem filtro |
| **FilterChips** | `src/components/ui/FilterChips.tsx` | Filtro de uma escolha só (Todas/Ativas/Inativas). Chips `.filter-chip` com contagem; nunca `SegmentTabs` |
| **SelectField** | `src/components/ui/SelectField.tsx` | Escolha única que não fica vazia (etapa, rede de referência, conta dos horários). Aceita ícone e prefixo ("Etapa: Roteiro"). Valor que pode ficar vazio ou ser vários usa `TagSelect` |
| **TimeField** | `src/components/ui/TimeField.tsx` | Campo de hora nativo estilizado, com foco e tema claro/escuro |
| **ValorVazio** | `src/components/ui/ValorVazio.tsx` | Valor ausente em células: “—” visual e “sem valor” para leitor de tela, uma vez só |
| **TextCount** | `src/components/ui/TextCount.tsx` | Contagem de caracteres ou palavras alinhada à direita; perto do limite fica mais forte e acima dele vira aviso |
| **PageToolbar** | `src/components/ui/PageToolbar.tsx` | Barra padrão de página, na ordem: abas → busca → chips → filtros → ordenar → vista à direita; cada slot é opcional |
| **PlatformIcon / PlatformTile** | `src/components/ui/PlatformIcon.tsx` | Ícone da rede; `colored` usa a cor da marca (`--platform-*`). `PlatformTile` é o quadrado colorido das listas de contas. Sempre com o nome da conta ao lado |
| **MediaCard** | `src/components/ui/MediaCard.tsx` | Capa/thumbnail para grids de catálogo |
| **MobileSectionHeader** | `src/mobile/components/MobileSectionHeader.tsx` | Cabeçalho in-card em telas mobile |
| **MobileBottomNav** | `src/mobile/components/MobileBottomNav.tsx` | A única navegação do celular: Criação · Biblioteca · [+] · Gravação · Menu. Cinco colunas iguais, ícone de 24px, rótulo de 12px, traço de 2px na aba ativa. Sempre uma aba marcada; o que não é das outras abas marca Menu |
| **MenuMobileScreen** | `src/mobile/screens/menu/MenuMobileScreen.tsx` | Tela `/menu` (aba ☰): perfil, as seções do menu do desktop sem as abas da barra (`buildMobileMenuSections()`), Configurações, tema e sair. Tela nova no menu do desktop aparece aqui sozinha. O cabeçalho do celular não tem ☰: nas abas fica vazio à esquerda, nas outras telas é Voltar |

### Surface elevation (cards, borders, shadows)

Strict elevation ladder — do not mix ad-hoc shadows/borders on feature cards:

| Variant | Use for | Border | Shadow |
|---------|---------|--------|--------|
| `outlined` | Default neutral cards / panels that hold controls (forms, lists) | `1px solid var(--border-color)` | **none** |
| `interactive` | Clickable cards | same border (unchanged on hover) | `--shadow-card-hover` on `:hover` |
| `info` | Read-only cards: numbers, previews, summaries | **none** (fundo `--surface-subtle`) | **none**, sem hover |
| `elevated` | Floating overlays only (menus, dropdowns, popovers) | `1px solid var(--border-color)` | `--shadow-dropdown` |
| `plain` | Flush surfaces without chrome | none | none |

Radius: `--radius-card` (12px). Transition: `--surface-transition` (0.2s).

**Separators:** avoid `border-b` / `<hr>` between small groups inside a card — use `gap` (12–16px). Use `.surface-separator` (`1px solid var(--border-subtle)`) only between major blocks (page header ↔ content, modal body ↔ footer).

**Card reading order:** (1) badge/status top-left — max 1 visible tag, overflow as `+N`; (2) title + secondary description ≤2 lines; (3) meta footer; the "⋯" menu top-right, **always visible**. Extra row actions (excluir, mover) may use `.card-actions` (hover **and** `:focus-within`; always visible on touch).

**Do not** change border color on card hover, stack `shadow-sm`/`shadow-lg` on flat cards, or lift cards with `translate-y`.

### Spacing & layout utilities

Prefer stack/grid classes (backed by `--space-*`) over ad-hoc `gap-5` / `space-y-5`:

| Utility | Gap | Use for |
|---------|-----|---------|
| `stack-sm` … `stack-2xl` | 8–32px | Seções verticais |
| `inline-stack-sm/md` | 8–12px | Linhas de toolbar |
| `grid-content` | 1→4 cols | Cards de conteúdo |
| `grid-catalog` | 3→7 cols | Capas da biblioteca |
| `grid-form` | 1→2 cols | Campos de formulário |
| `grid-metrics` | 2 cols | Métricas do dashboard |

Layout widths via `PageLayout contentWidth`: `narrow`, `wide`, `book`, and `full` all use the same column, `--layout-max` (1440px), with `--layout-gutter` (32px) on desktop. The prop does not change the max width.

Vertical rhythm via `PageLayout contentStack` (auto by variant if omitted):
- `operational` → `stack-2xl` (32px) — default for list/dashboard pages
- `settings` → `stack-xl` (24px) — auto when `variant="settings"`
- `dense` → `stack-lg` (16px) — detail pages (ProjectDetail, BookDetail)
- `none` — full-bleed (Calendar, Programação)

| Utility | Gap / layout | Use for |
|---------|----------------|---------|
| `grid-dashboard` | 3 cols xl | Dashboard operational lists |
| `grid-cards-row` | 2→3 cols | Deadline cards, compact rows |
| `grid-book-hero` | sidebar + content | Book detail hero |
| `grid-metrics-3` | 3 cols | Mobile 3-up metrics |

Control heights: `--control-height` 40px desktop, `--control-height-mobile` 44px.

Do **not** use raw `<h1>`/`<h2>`/`<h3>`, `notion-title`, `button-primary`, or arbitrary Tailwind sizes like `text-[13px]`.

### Typography hierarchy

Use `Text` variants in this order of visual weight (highest → lowest):

| Variant | Mobile | Desktop | Use for |
|---------|--------|---------|---------|
| `display` | Title 2 · 22pt | 40px | Hero de página (Inter bold; ex.: Dashboard) |
| `pageTitle` | Title 2 · 22pt | 24px | Título de página e título do roteiro |
| `spotlightTitle` | Title 2 · 22pt | 32px | Destaque em cards (ex.: bloco “Próximo passo”) |
| `sectionTitle` | Body · 17pt | Title 3 · 20pt | Cabeçalho de seção dentro da página |
| `itemTitle` | Callout · 15pt | 15px | Título de item em listas e cards |
| `body` / `bodyStrong` | Callout · 15pt | 15px | Parágrafos de UI |
| `secondary` / `meta` | Footnote 13 / Caption 12 | 13 / 12 | Texto auxiliar |
| `eyebrow` | 11px | 11px | Rótulo de zona (uppercase) — acima de grupos |
| `label` | Caption · 12pt | 12px | Labels de formulário e navegação secundária |

Long-form (editor de roteiro) usa **Body 17pt**. Mobile **não** usa Large Title 34pt nem Title 1 28pt no chrome — esses tamanhos inflavam sheets e headers.

**Regra:** `eyebrow` nomeia a *categoria*; `sectionTitle` nomeia a *seção*; `itemTitle` nomeia cada *item*. Inputs editáveis de título podem usar a classe `t-page-title` diretamente (exceção no lint).

### Interactive affordances

All clickable primitives must include keyboard focus:

```tsx
focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]
```

Applies to `AppButton`, `Surface` (interactive), `ListItem`, `IconButton`, and raw `<button>`/`<a>` in feature code. Never nest `<button>` inside `<button>`.

`--focus-ring` is a 2px gap in `--bg-elevated` plus a solid 2px ring in `--focus-ring-color` (blue). It stays ≥ 3:1 on every page background, including around the pink primary button. `--focus-ring-brand` is an alias of the same blue ring, kept only so old call sites keep working.

## Busca e recuperação de resultados

Quando a busca termina sem resultados, explicitar o recorte que está ativo. Usar
`ExpandSearchAction` em `QueryViewState.emptyAction` ou `EmptyState.action`.
A ação secundária mantém o termo, altera apenas o recorte anunciado e volta à
primeira página. Na Biblioteca, ao iniciar uma busca a partir da seleção padrão
(`Em andamento`), o filtro amplia automaticamente para `Todos` preservando os
demais filtros e restaura a aba anterior ao apagar a pesquisa; o usuário ainda
pode restringir por status durante a busca. Nas demais listas, não ampliar
automaticamente uma busca local. Reservar o estado de lista vazia para uma
coleção realmente vazia e manter carregamento e erro separados. Só prometer um
número de correspondências que a consulta atual consegue confirmar.

| Superfície | Recorte | Saída |
| --- | --- | --- |
| Biblioteca | Status | Amplia automaticamente de `Em andamento` para `Todos` ao digitar e restaura ao limpar; se o usuário restringir por status, oferece buscar em todos os status mantendo os demais filtros |
| Criação | Etapa | Buscar em todas as etapas ativas, sem abrir lixeira ou arquivo |
| Séries e quadros | Tipo | Mostrar a alternativa com a contagem filtrada se houver correspondência |
| Editorial | Total por tema | Abrir Criação em Todos com o tema aplicado |

No desktop, colocar a busca e os filtros antes da vista em `PageToolbar`.
Diagnósticos vão logo abaixo, somente quando aplicáveis. No celular, manter a
busca no cabeçalho existente e a ação de ampliação junto à mensagem. A paleta
global prioriza títulos exatos e distingue obra, roteiro, série, quadro, família
e temporada. Identificar a série de origem das temporadas homônimas.

Para cabeçalhos de seções recolhíveis (`CollapsibleSectionHeader`), usar barra
clicável de 44–48px com fundo levemente contrastante com a superfície da página,
ícone identificador na cor da marca (`--brand-accent-text`), título semibold,
contador discreto ao lado do título, chevron alinhado à direita, hover
perceptível e diferenciação sutil entre aberto e fechado nos temas claro e
escuro, mantendo ações independentes fora do botão de alternância.

## Clicabilidade

O que clica tem que parecer clicável, e o que não clica não pode parecer. Auditoria de 14/10/2026 com as regras abaixo.

1. **Tudo que clica mostra a mãozinha.** Regra global em `index.css` (`@layer base`), nunca `cursor-pointer` classe por classe.
2. **Botão tem moldura.** Principal cheio, secundário com borda. Sem moldura, só botão de ícone (`AppButton iconOnly`). O `AppButton` transforma `ghost` com texto em `secondary`.
3. **Card clicável abre em qualquer ponto.** Um `<button class="absolute inset-0">` cobre o card; título e textos ficam com `pointer-events-none`; a chave e o "⋯" ficam por cima (`relative z-[2]`). Referências: `CreationGridCard`, `SettingsGridCard`, card de template.
4. **Card que só informa não parece botão.** `Surface variant="info"`: sem borda, fundo rebaixado, sem hover.
5. **Selo não é chip.** `Badge` informa: fundo suave, sem borda. Pílula com borda (`.filter-chip`) só para filtrar; etiqueta com "×" (`TagPill`) só para remover.
6. **Escolher uma opção tem três componentes.** `SegmentTabs` para aba e vista; `FilterChips` para filtrar uma lista; `ChoiceChips` (`src/components/ui/ChoiceChips.tsx`) para valor. Seleção sempre em `--text-primary` (preto/branco), nunca no rosa da marca.
7. **Uma chave só** (`ToggleSwitch`), e o texto da opção também liga (`ToggleRow` ou `<label htmlFor>`).
8. **Ação não fica escondida.** O "⋯" fica sempre visível. O que aparece no hover aparece também no foco do teclado e no toque. Exceção: as ações de cada dia em grades de calendário, que aparecem no hover e quando o dia recebe foco.
9. **Nada de `div` com clique.** Se clica, é `button` ou `a`. Quando não pode ser (um dia de calendário com botões dentro), use `role="gridcell"` com `tabIndex` ou `keyboardActivation()` (`src/lib/a11y/keyboardActivation.ts`), com Enter e Espaço.
10. **Toque mínimo de 44px no celular** (`pointer-coarse:`), mesmo que o desenho seja menor; o `AppButton xs` e o `MoreMenu` já fazem isso. Exceção: dentro da grade do mês (eventos e ações do dia), onde 44px não cabem na coluna; ali o mínimo é 24px (WCAG 2.5.8).
11. **Seção que abre e fecha** usa `DisclosureButton` (ou o `summary` com seta à direita e a faixa inteira clicável).
12. **Inativo não usa opacidade.** Card inativo ganha fundo rebaixado (`.is-dimmed`) e um selo; o texto mantém contraste AA.
13. **Aba não fica dentro de aba.** Uma tela tem no máximo uma fileira de `SegmentTabs`. Dentro de uma aba, filtro é `FilterChips` e período é o seletor ‹ título › com o modo num menu (`PeriodoEditorialControl`). Cada número mora num lugar só: as contas de um período ficam na aba Período, não repetidas nos cards de pilar e série.

## Leitura, números e acesso

Regras tiradas da auditoria de 15/10/2026 (`AUDIT-UX-2026-10-15.md`). Cada uma corrige um defeito medido nas telas. As de contraste estão travadas em `src/styles/tokenContrast.test.ts`.

**Contraste**

1. **Texto tem 4,5:1 sobre todo fundo onde aparece.** Não só `--bg-primary`, `--bg-secondary` e `--bg-elevated`: também `--surface-subtle` (fundo do `Surface variant="info"`) e `--bg-hover` (linha em hover, dia atual). O teste cobre os cinco fundos.
2. **Texto tingido nunca usa a cor pura.** Sobre o próprio fundo claro, o tom puro fica abaixo de 4,5:1 (status "Ideia" dava 2,40:1). O texto mistura o tom com `--text-primary`:
   - cores do sistema (status, acentos): `color-mix(in srgb, <cor> var(--tint-text-share), var(--text-primary))`;
   - cores que a pessoa escolhe (pilar, série, projeto): `--user-tint-text-share`, mais escuro, porque a paleta tem tons quase brancos.
   Já fazem isso: `.status-pill-*`, `.status-calendar-*`, `getEntityTagStyle()`, `calendarPillStyles.ts` e o helper `tintedTextColor()` (`src/lib/utils.ts`). O fundo pode continuar com o tom (12% a 22%).
3. **Cor sozinha não identifica nada.** O ponto colorido de pilar ou série é decorativo (`aria-hidden`) e sempre vem com o nome ao lado: 49 das 88 cores da paleta ficam abaixo de 3:1 sobre o card branco.
4. **Foco é um anel sólido e azul.** `--focus-ring` (folga de 2px + anel de 2px em `--focus-ring-color`), ≥ 3:1 sobre qualquer fundo de página. Halo translúcido não serve (o antigo dava 1,33:1).

**Nome e estrutura**

5. **Todo campo tem nome programático.** `<label htmlFor>` ou `aria-label`. Placeholder não é rótulo: o leitor de tela anunciava o campo Nome do pilar como "Ex.: Humor". Texto de ajuda vai em `aria-describedby`, não dentro do `<label>`.
6. **Select sem rótulo visível ganha `aria-label`.** A ordenação do `FilterBar` se chama "Ordenar"; os selects de filtro usam o rótulo do próprio filtro.
7. **Botão só com ícone tem `aria-label`** (fechar painel, trocar capa). Um atalho de toque que repete um botão vizinho com nome sai da ordem de foco (`tabIndex={-1}` + `aria-hidden`).
8. **Uma `h1` por tela, também no celular.** Número grande com cara de título usa `Text variant="sectionTitle" as="p"`: número não entra na navegação por títulos.
9. **Link dentro de frase é sublinhado.** Mesma cor e mesmo peso do texto em volta, sem sublinhado, não dizem que é link (WCAG 1.4.1).
10. **Diálogo se anuncia como diálogo.** Sobreposição modal tem `role="dialog"`, `aria-modal="true"` e nome (a busca global é "Buscar no app").

**Números**

11. **Um número, uma definição.** "N roteiros" conta só roteiros ativos: ideia, arquivado e lixeira ficam fora, e ideia conta à parte (R1). Duas telas não mostram a mesma contagem com nomes ou fórmulas diferentes.
12. **Percentual divide pelo universo real.** Num ranking cortado (top 5), a soma das barras não é o total: "14 de 45 anotações" é 31%, não 37%. Use `percentageData(entries, total)`.
13. **Valor ausente não vira texto.** Nunca "de null", "0 de" sem denominador ou "--". Sem meta, mostre só o que existe ("3 previstos") e não pinte tom de alerta contra uma meta que não existe. Valor vazio é "—".
14. **Regra que mudou leva a tela junto.** Se um número deixou de valer (o ritmo do pilar depois da Fase 4), ele sai da tela; não fica exibido com uma nota dizendo que não vale.

**Estados**

15. **Busca vazia não é conta vazia.** Busca ou filtro sem resultado diz o que foi buscado e oferece **Limpar busca e filtro** (secundário). "Crie o primeiro" fica só para quando não existe nada.
16. **Lista que depende de dois dados espera os dois.** A fila "Sem bloco" exclui o que já está em bloco; antes dos blocos carregarem, mostra esqueleto, não a fila (`useDomainsReady`). Senão o mesmo roteiro vai para dois blocos.

**Texto**

17. **"Ex.:" só em placeholder.** Num conteúdo real, o prefixo faz o texto parecer campo vazio.
18. **Rede social sempre pela grafia oficial.** Rótulo de plataforma passa por `platformDisplayName()` (`TikTok`, `YouTube`), nunca o nome cru salvo no banco.
19. **Os nomes do glossário valem em toda parte**, inclusive na busca global e nas configurações: "Hoje" (não "dashboard"), "Criação" (não "Central de criação"), "roteiro" e nunca "conteúdo" como item.
20. **A busca global leva aos mesmos destinos do menu.** A lista vem de `buildSidebarSections()`, então tela nova no menu aparece na busca sem outra edição.

### Hierarquia da informação e divulgação progressiva

1. **O título dá o contexto.** Quando o título já indica o período, apresente o valor e a unidade uma única vez. Em “Meta semanal”, use “11 posts”. Evite repetir “Postagens por semana” e “por semana”.
2. **O total e as partes têm pesos diferentes.** Dê destaque ao número principal, mantenha os limites perto dele e alinhe os valores dos formatos à direita. Números comparáveis usam algarismos tabulares.
3. **Agrupe com espaço e divisórias.** Uma linha fina separa grupos relacionados. Evite empilhar explicações abaixo das métricas ou criar um cartão para cada número. Quando o texto não couber, permita que o bloco inteiro mude de linha.
4. **A ajuda explica o cálculo.** Informações de referência, como regras de inclusão e origem de percentuais, ficam na ajuda acessível por clique, toque e teclado. Erros, limites excedidos, pausas ativas, mudanças de vigência relevantes e informações que exigem decisão continuam visíveis.
5. **Ações independentes.** O cabeçalho recolhe ou expande o conteúdo. Editar e abrir ajuda são ações separadas. Use nomes acessíveis específicos, foco visível e alvos de toque de ao menos 44 px. Fechar a ajuda devolve o foco ao acionador.
6. **Dados reais determinam o texto.** Zero é um valor. Ausência de valor, carregamento e falha são estados diferentes. Não invente totais, formatos, vínculos ou datas para preencher espaço.

## Key tokens

### Surfaces & text
- `--bg-primary`, `--bg-secondary`, `--bg-elevated`, `--bg-hover`, `--surface-subtle`
- `--text-primary`, `--text-secondary`, `--text-tertiary`
- `--border-color`, `--border-strong`, `--border-subtle` (major separators only)

### Elevation shadows
- `--shadow-card` — none (flat cards)
- `--shadow-card-hover` — light lift for interactive cards
- `--shadow-dropdown` / `--shadow-modal` — floating overlays only
- `--surface-transition` — shared 0.2s ease-in-out for border/shadow/bg

### Radius
- `--radius-sm` (8px), `--radius-md` (12px), `--radius-card`, `--radius-input`, `--radius-pill`

### Typography (CSS classes)
- `.t-page-title`, `.t-section-title`, `.t-item-title`, `.t-body`, `.t-meta`, `.t-label`

### Focus & motion
- `--focus-ring` — unified focus shadow (buttons, inputs): 2px gap in `--bg-elevated` + 2px solid `--focus-ring-color`
- `--focus-ring-color` — the ring color (`--accent-blue`); ≥ 3:1 on every page background
- `--focus-ring-brand` — alias of `--focus-ring` (focus is always blue)
- `prefers-reduced-motion` — CSS transitions disabled globally; `MotionConfig reducedMotion="user"` in `AppProviders`

### Accent rules
- **Primary action:** `--brand-accent-strong` (`#E0185A`) — AppButton `primary` fill/border. At most one per screen. `--brand-on-accent` on this fill is ≥ 4.5:1 in both themes.
- **Decorative brand:** `--brand-accent` (`#FF2D6F`) — nav mark, login, progress. Not for primary buttons.
- **Selection:** `--accent` (black in light, white in dark) — active tab, on toggle, current day.
- **Focus ring only:** blue (`--focus-ring` / `--accent-blue`). Do not use blue for selection or primary actions.

### Semantic colors
- `--accent`, `--success`, `--warning`, `--danger`, `--info`
- `--platform-instagram`, `--platform-youtube`, `--platform-tiktok` — só no ícone da rede, nunca em texto
- `--accent-blue`, `--accent-purple`, `--accent-pink`, `--accent-orange`, `--accent-green`
- `--brand-accent`, `--brand-accent-strong`, `--brand-on-accent`

### Content pipeline status
- Tokens: `--status-idea`, `--status-writing`, `--status-ready`, `--status-recorded`, `--status-editing`, `--status-edited`, `--status-scheduled`, `--status-posted`
- CSS classes: `.status-pill-{token}`, `.status-calendar-{token}` (text mixed by `--tint-text-share`, see "Leitura, números e acesso" rule 2)
- Helpers: `getStatusClassName()`, `getStatusChipClass()` in `src/lib/statusClasses.ts`

### Tinted text
- `--tint-text-share` — share of a system color (status, accent) in tinted text; the rest is `--text-primary` (55% light, 72% dark)
- `--user-tint-text-share` — same for colors the person picks (pillar, series, project) (36% light, 50% dark)
- `tintedTextColor(color)` in `src/lib/utils.ts` picks the right share (`var(--…)` → system, hex → user)

## Glossário

Use sempre o mesmo termo para a mesma coisa. Trocar o nome é só apresentação: IDs e valores salvos não mudam.

| Termo na tela | O que é | Evite |
| --- | --- | --- |
| Post-it | Espaço no Planejamento, vazio ou ligado a um conteúdo | pauta, card |
| Roteiro | Conteúdo na etapa de roteiro (ou além, quando puxado) | script |
| Sem data | Post-its e roteiros que ainda não têm dia | pilha, backlog |
| Puxar roteiro | Colocar um conteúdo existente num post-it, sem mudar etapa nem data | importar |
| Previstos / Publicados | Conteúdos com dia no período / já postados | agendados |
| Limite do período | Quantos conteúdos cabem na semana ou no período | capacidade |
| Proporção | Percentual salvo por objetivo; a meta é proporção × limite | divisão (exceto "Usar divisão igual") |
| Reserva desejada / Reserva pronta | Quantos prontos você quer ter / quantos estão prontos agora | estoque |
| Meta do pilar | Quantos conteúdos prontos para postar o pilar pede | meta do ciclo |
| Repost | Nova rodada de publicação do mesmo conteúdo | ciclo |
| Conta de referência | Conta que põe a publicação na grade | rede base |

Contagens vão num selo (`CountBadge` ou `count` do `AppButton`), nunca entre parênteses.

## Salvamento

- Campo independente salva ao sair e confirma com “Salvo”, sem ponto final.
- Valores que dependem uns dos outros usam um editor com Salvar, como Ritmo e Proporção.
- `CampoTexto` grava ao sair e usa o aviso do AppContext (`notifySaveFeedback`).
- Erro técnico fica no log. A tela mostra uma frase compreensível e uma ação possível.
- Repetir a tentativa se chama “Tentar novamente”. O editor diz “Não salvou”. Contas, sem rede, diz “Sem conexão”.
- Restaurar, excluir, limpar a lixeira, mover e baixar também orientam a tentar de novo.
- Confirmação curta não leva ponto. “Salvo” vale para gravar. Restaurar, excluir e ações parecidas mantêm o verbo da ação. Recarregar o app confirma “App atualizado”.

## Datas, contagens e cabeçalho

- **Datas visíveis**: use `lib/dates` (`dia`, `diaComSemana`, `intervalo`, `hora`). Não use `toLocaleDateString` direto.
- **Contagens**: `CountBadge` ou a prop `count` do `AppButton`. Nada de "Rótulo (3)".
- **Tipografia**: prefira `Text` com variantes por função. Controles, labels nativos e elementos com ref usam as classes semânticas correspondentes. Texto principal e campos em body/15; apoio em secondary/13; metadados e labels em meta/label. Não há variante de 14px.
- **DesktopPageHeader**: as props `subtitle`, `icon` e `hideSearch` saíram (não eram desenhadas). Use `meta`/`metaNote`.

## Lint

```bash
npm run lint:design
```

Checks for banned patterns: `font-black`, arbitrary `text-[Npx]`, `button-primary`, hard-coded gray/white surfaces, legacy tracking, `notion-title`, and raw `t-section-title` / `t-page-title` on non-input elements. Exceptions: `Text.tsx`, editable title inputs in `ContentDetailHeader.tsx` / `ContentOperationalPanel.tsx` / `RoteiroSection.tsx`.

Lint gradual: chamadas reais de `toLocaleDateString` são erro em todo o `src`, inclusive em helpers `.ts`, com espaços, acesso por colchetes ou encadeamento opcional. A análise sintática ignora comentários e strings. As únicas implementações autorizadas por caminho completo são `lib/dates.ts`, `components/ui/PropertyDatePicker.tsx`, `components/ui/TimeField.tsx` e `components/calendar/CalendarMiniMonth.tsx`; testes e chamadas diretas de diagnóstico em `console` também são permitidos. Uso técnico de persistência, integração, input ou cálculo pode justificar uma única declaração com `// design-lint-allow-date: integration — motivo concreto` (ou `persistence`, `input`, `calculation`). Isso não autoriza formatação de apresentação em outros componentes. Nas pastas já migradas (`creation`, `library`, `recording`, `projects`, `captions`, `planejamento`, `editorial`, `settings`), também são erro: `<select>` nativo, `window.confirm`/`window.prompt` e contagem entre parênteses. No restante, esses padrões continuam como aviso.

Tipografia crua (`text-xs`/`text-sm` e pesos isolados) e raios fixos são erro somente em `features/contents`, `components`, `features/library`, `features/settings`, `mobile`, `features/editorial-calendar` e `features/recording`. Nas outras pastas permanecem avisos. As regras de tokens examinam literais de classes, sem confundir comentários, exemplos em texto ou cálculos. `rounded-full` e `rounded-none`, inclusive bordas parciais de eventos de calendário, são legítimos. Outras regras mantêm seus escopos e severidades anteriores.

`ContentTemaChips` apresenta temas com `Badge`; não é seletor nem filtro. `Text` preserva atributos HTML de acessibilidade e tooltip. `TextCount` aceita `id` para descrição de campo e `as="span"` para metadados, além de uma quantidade já calculada para palavras.

Run before finishing UI work. Full check: `npm run check`.

## Exceptions

**BurstMode** teleprompter themes (`BurstModeExperience`, `BurstModeMobileScreen`) may use custom hex colors for recording UX.
