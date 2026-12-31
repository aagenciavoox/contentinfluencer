# Plano de Compatibilidade no Criaki e Reconciliação com o Folbit

Este documento detalha como **Desktop, Mobile, Persistência/Estado, MCP e Estatísticas existentes** no Criaki permanecem 100% compatíveis após a introdução das migrations aditivas propostas, além do fluxo de reconciliação de livros antigos e desconexão segura.

---

## 1. Matriz de Compatibilidade por Camada do Criaki

### 1.1. Persistência, Mappers e Estado Global (`src/lib/db/`, `src/context/`)

| Módulo atual | Comportamento atual | Estratégia de compatibilidade (sem quebrar fluxos atuais) |
| :--- | :--- | :--- |
| [src/lib/db/library.ts](../../../src/lib/db/library.ts) | Grava `biblioteca_items`, insere `biblioteca_progresso_eventos` sem `id` explícito e faz `DELETE` físico em `deleteBibliotecaItem`. | 1) Passar a gerar e enviar `id` UUID definitivo para cada evento de progresso.<br>2) Gravar alterações de leitura/progresso em `biblioteca_leituras` (ciclo ativo) e `biblioteca_progresso_eventos` com `leitura_id`, `local_date`, `event_timezone` e `duration_seconds` opcional; a trigger `trg_projetar_ciclo_ativo` mantém `biblioteca_items` espelhado.<br>3) Trocar `.delete()` físico em `deleteBibliotecaItem` por *soft-delete* (`deleted_at = now()`) em `biblioteca_items`, nos ciclos ativos e eventos, preservando tombstones para sincronização. |
| [src/lib/db/queries.ts](../../../src/lib/db/queries.ts) & [mappers.ts](../../../src/lib/db/mappers.ts) | Lê `biblioteca_items` filtrando `.is('deleted_at', null)` e anexa `progressoEventos`. | Continuar lendo `biblioteca_items` como projeção da grade paginada (zero impacto de latência na listagem). Carregar `biblioteca_vinculos_externos` e `biblioteca_leituras` sob demanda no detalhe da obra (ou em join leve somente quando necessário), filtrando `deleted_at is null` em `biblioteca_progresso_eventos`. |
| [src/context/AppContext.tsx](../../../src/context/AppContext.tsx) & [reducer.ts](../../../src/context/reducer.ts) | Gera IDs locais efêmeros (`local-...` / `generateUUID()`) desacoplados do UUID salvo no banco em `registrarProgressoEvento`, e só gera evento otimista quando `unidadeProgresso === 'paginas'`. | Unificar a criação do UUID do evento antes do `dispatch`, enviando o mesmo `id` para o reducer e para `saveBookProgress`/`saveBibliotecaItem`, e estender o registro otimista para `paginas`, `percentual`, `capitulos` e `segundos` (audiobook). |
| [src/context/persistAction.ts](../../../src/context/persistAction.ts) | Persiste `ADD_BOOK`, `UPDATE_BOOK`, `UPDATE_BOOK_PROGRESS`, `DELETE_BOOK`. | Manter todas as actions existentes funcionando sem alteração de assinatura. Novas actions dedicadas (`START_REREAD_CYCLE`, `UPDATE_PROGRESS_EVENT`, `DELETE_PROGRESS_EVENT`, `LINK_FOLBIT_ITEM`, `UNLINK_FOLBIT_ITEM`) serão puramente aditivas. |

### 1.2. Desktop (`src/features/library/`, `src/features/settings/`)

- **Sem Folbit conectado:** `LibraryPage`, `LibraryCreateForm`, `BookDetailPage`, `BookProgressCard` e `SettingsPage` mantêm o comportamento e o visual atuais sem exigir conta ou etapa extra.
- **Com Folbit conectado:**
  - `LibraryCreateForm`: ganha barra opcional *"Buscar no meu Folbit (título, autor ou ISBN)"* quando `tipo` ∈ `{livro, quadrinho, manga}`, com escolha explícita de edição (ou vínculo apenas à obra) e campo opcional de **Formato lido** (`Físico`, `E-book`, `Audiobook`).
  - `BookDetailPage`:
    - Ficha técnica preserva todos os campos atuais, acrescenta `Volume` e exibe classificações estruturadas `Thema` + `ARCO` em bloco próprio (somente-leitura, nunca misturadas em `tagsPersonalizadas`).
    - Capa customizada (`capa_customizada_usuario = true`) é preservada mesmo após refresh bibliográfico do Folbit.
    - Avaliação de 6 critérios (`personagens`, `escrita`, `cenario`, `divertimento`, `envolvimento`, `plot`) passa a persistir no ciclo ativo em `biblioteca_leituras` distinguindo explicitamente nota `0` de `null` (não avaliado). A média exata (`rating_mean`) é mantida sem arredondamento para inteiro, enquanto `rating_legacy` continua alimentando os cartões/filtros legados.
    - Ação **"Iniciar releitura"** cria `cycle_number = N + 1` dentro do mesmo `biblioteca_items.id`, mantendo histórico dos ciclos anteriores e todos os vínculos de anotações, roteiros e projetos intactos.
  - `BookProgressCard`:
    - Quando `reading_format === 'audiobook'`, exibe entrada ergonômica em **horas e minutos** (ou `%`), persistindo internamente na unidade canônica **`seconds`** (`progress_unit = 'seconds'`, `unidade = 'segundos'`).
    - Oferece campos opcionais (colapsáveis): **Data real da leitura** (padrão: hoje no fuso local IANA) e **Duração da sessão** (`duration_seconds`, distinta do avanço no áudio).
    - Acesso ao histórico de sessões do ciclo para **corrigir retroativamente** (mantendo o mesmo `event_id` e incrementando `revision`) ou **excluir** (gravando `deleted_at` tombstone).

### 1.3. Mobile (`src/mobile/screens/library/`, `src/mobile/screens/settings/`)

- Respeita **isolamento estrito Desktop/Mobile** e **Single Header Authority** (`MobileAppShell` continua dono do topo).
- `LibraryMobileScreen`: mantém o botão de criação atual; a busca no Folbit aparece dentro do modal/sheet de criação somente quando conectado e para tipos bibliográficos.
- `BookDetailMobileScreen`:
  - Ações do Folbit (*Vincular*, *Atualizar ficha*, *Trocar edição*, *Desvincular*) e *Iniciar releitura* ficam no `MoreMenu` para preservar 100% da legibilidade do título e a regra de único CTA primário.
  - `MobileReadingProgress`: adiciona suporte a entrada em horas/minutos quando o ciclo for `audiobook`, sem alterar o fluxo rápido de páginas/`%` para livros físicos e e-books; histórico/correção de sessões abre em `BottomSheet`.

### 1.4. Estatísticas, Metas e Projetos Existentes (`src/features/library-analytics/`, `readingGoal.ts`, `ProjectBooksSection.tsx`)

- **Metas diárias ([readingGoal.ts](../../../src/features/library/lib/readingGoal.ts) e [metasLeitura.ts](../../../src/features/library/lib/metasLeitura.ts)):**
  - Continuam lendo o ciclo ativo projetado em `biblioteca_items` e os eventos não excluídos (`deleted_at == null`) do ciclo ativo (`leitura_id === cicloAtivo.id`).
  - Passam a ignorar eventos com `deleted_at != null` (evitando contar sessões excluídas no indicador "Hoje").
  - Para audiobooks (`unidade === 'segundos'`), cálculos de ritmo/meta usam segundos/minutos sem nunca converter em páginas.
- **Análise da Biblioteca ([libraryPeriodAnalysis.ts](../../../src/features/library-analytics/lib/libraryPeriodAnalysis.ts)):**
  - Mantém compatibilidade imediata porque `biblioteca_items` continua projetando o ciclo ativo.
  - Numa segunda evolução opcional do analytics interno, pode ler `biblioteca_leituras` diretamente para contar releituras no período e separar audiobooks em horas/minutos reais.
- **Projetos e Agenda ([ProjectBooksSection.tsx](../../../src/features/projects/components/ProjectBooksSection.tsx), [AgendaEventoDialog.tsx](../../../src/features/projects/components/AgendaEventoDialog.tsx)):**
  - Todas as FKs apontam para `biblioteca_items.id`, que **nunca muda** ao vincular/desvincular do Folbit ou iniciar releituras.

### 1.5. MCP (`mcp/src/tools/biblioteca.ts`)

- O MCP atual continua autenticado separadamente (`criaki-mcp`), **sem compartilhar credenciais nem escopos** com o Folbit.
- Quando as migrations aditivas forem aplicadas, [mcp/src/tools/biblioteca.ts](../../../mcp/src/tools/biblioteca.ts) deverá ser atualizado em conjunto para:
  1. Incluir `'quadrinho'` em `TIPOS`.
  2. Registrar eventos em `biblioteca_progresso_eventos` com `id` estável, `leitura_id` do ciclo ativo, `local_date`, `event_timezone` e suporte a `paginas`, `percentual`, `capitulos` e `segundos`.
  3. Atualizar o ciclo ativo em `biblioteca_leituras` ao mudar `status`, `paginas_lidas`, `percentual_lido`, `avaliacao`, `data_inicio` ou `data_fim`, preservando `biblioteca_vinculos_externos` intactos.

---

## 2. Reconciliação de Livros Antigos com o Folbit

Livros já existentes no Criaki (inclusive leituras concluídas, abandonadas ou com anos de histórico) podem ser reconciliados em lote (via Configurações → Integrações) ou individualmente (na `BookDetailPage`).

### Pipeline de correspondência

1. **Camada 1 — ISBN normalizado (`exact_isbn`, confiança `high`):**
   - Remove hífens/espaços, converte ISBN-10 ↔ ISBN-13 com recálculo de dígito verificador.
   - Match direto com a edição correspondente no Folbit.
2. **Camada 2 — Mesma obra, edição diferente (`work_only_edition_mismatch`, confiança `high`/`medium`):**
   - ISBN ausente ou diferente no Criaki, mas título + autoria normalizados (sem acentos, pontuação ou subtítulo) batem com um `work_id` no Folbit.
   - Se a obra tiver múltiplas edições/formatos no Folbit, o usuário escolhe explicitamente qual `edition_id` vincular **ou** vincula apenas à obra (`folbit_edition_id: null`).
3. **Camada 3 — Similaridade textual (`title_author_fuzzy`, confiança `medium`/`low`):**
   - Similaridade de tokens/trigramas para obras sem ISBN ou com título traduzido/abreviado. Sempre exige confirmação manual.
4. **Camada 4 — Sem correspondência (`unlinked`):**
   - O livro continua independente no Criaki.
   - Se o usuário autorizou `share_unlinked_readings = true` (`linked_only=false`), o ciclo e os eventos seguem para o Folbit com `folbit_work_id: null`, `folbit_edition_id: null` e `unlinked_book_ref` (somente campos bibliográficos mínimos) para estatísticas completas e reconciliação futura — **sem criar exemplar, posse ou localização no Folbit**.

### Garantias da reconciliação

- **Zero duplicação de histórico:** ao vincular um livro antigo, `biblioteca_items.id`, todos os `reading_id` e todos os `event_id` permanecem idênticos. Apenas o vínculo externo é criado e o `sync_seq` dos ciclos/eventos é atualizado para que o Folbit associe aquele histórico já existente ao `folbit_work_id`/`folbit_edition_id`.
- **Prevenção de duplicidade na criação:** ao buscar no Folbit para iniciar uma nova leitura, se `folbit_work_id` já estiver vinculado a um item ativo no Criaki, a interface informa que a obra já existe na Biblioteca e oferece **Abrir obra existente** ou **Iniciar releitura** no mesmo registro.

---

## 3. Regra de Cálculo Diário, Correções Retroativas e Tombstones

Para evitar duplicidade nas estatísticas do Folbit:

1. **Nunca somar posições acumuladas entre dias:**
   - Segunda-feira: `previous_position = 0`, `position = 40` → avanço efetivo `delta = 40` em `2026-01-12`.
   - Terça-feira: `previous_position = 40`, `position = 70` → avanço efetivo `delta = 30` em `2026-01-13`.
   - Total acumulado no ciclo = `70` páginas (jamais `40 + 70 = 110`).
2. **Correção retroativa:**
   - Mantém o mesmo `event_id` e incrementa `revision` (ex.: `revision: 1 → 2`).
   - Se a data civil mudou (ex.: corrigiu de terça `2026-01-13` para segunda `2026-01-12`) ou se a posição mudou (ex.: corrigiu página `70 → 65`), o Folbit substitui o evento pelo registro de `revision` mais alta e **recalcula os totais diários dos dias afetados** (dia antigo e dia novo) a partir dos eventos ativos do `reading_id`.
3. **Exclusão de evento ou ciclo (`tombstone`):**
   - O Criaki emite `action: "delete"` com o mesmo `event_id` ou `reading_id`, `revision` incrementada e `deleted_at` preenchido.
   - O Folbit marca o evento/ciclo como excluído e recalcula os agregados dos dias e períodos afetados, removendo o volume excluído sem deixar resíduos.
4. **Unidades não misturadas:**
   - Estatísticas agregam separadamente por unidade (`pages`, `chapters`, `percent`, `seconds`).
   - Em audiobooks, `delta` em `seconds` mede **avanço no conteúdo do áudio**, enquanto `duration_seconds` mede **tempo efetivo de escuta/leitura** (ex.: 30 min = `1800s` ouvindo em 1,5x produz avanço de `2700s` no áudio).

---

## 4. Desconexão, Revogação e Dados Importados

- **Revogação bilateral:** desconectar pelo Criaki ou pelo Folbit chama `POST /oauth/revoke` no outro serviço, invalida todos os `access_token` e `refresh_token` da conexão (`revoked_at = now()`) e interrompe imediatamente novos pulls e webhooks.
- **Preservação dos registros originais:** nenhuma desconexão exclui livros, ciclos de leitura, eventos, avaliações ou anotações do Criaki, nem obras/exemplares originais do Folbit.
- **Dados importados congelados + limpeza opcional separada:**
  - Ao desconectar, metadados bibliográficos já copiados (no Criaki) e estatísticas já sincronizadas (no Folbit) permanecem **congelados** (`frozen_at = now()`).
  - Cada aplicativo oferece uma **ação secundária separada e explícita** caso o usuário queira remover **somente** o que foi importado pela integração (no Criaki: limpar vínculo + snapshot/classificações importadas sem tocar dados de leitura; no Folbit: remover estatísticas sincronizadas do Criaki sem tocar o acervo).

---

## 5. Alinhamento OAuth / OIDC Nativo do Supabase (Folbit) e Hardening do Servidor

Para alinhar o fluxo **Criaki → Folbit** quando o Folbit usa o **OAuth Server nativo do Supabase (OIDC)** com escopos padrão (`openid`) e uma autorização lógica separada para `folbit:catalog.read`, o servidor da Edge Function (`folbit-integration`) **não assume** que o token endpoint do Folbit aceitará escopo customizado diretamente nem que retornará um campo `subject` no nível raiz.

### Variáveis de ambiente de alinhamento (Criaki → Folbit)

| Variável | Obrigatória | Padrão / Comportamento |
| --- | --- | --- |
| `FOLBIT_INTEGRATION_ENABLED` | Sim | `false` por padrão; quando `false`, bloqueia com `503` todos os endpoints OAuth, Reading API, Bridge e Webhooks (exceto `GET /v1/bridge/connection` autenticado → `{ available: false, connected: false }`). |
| `FOLBIT_INTEGRATION_DB_URL` (ou `SUPABASE_DB_URL`) | Sim | Conexão SQL direta restrita (`postgres`, `prepare: false`) para acessar `integracoes_privado` **sem expor o schema no PostgREST**. |
| `INTEGRATION_SUBJECT_SECRET`, `INTEGRATION_CURSOR_SECRET`, `INTEGRATION_ENCRYPTION_KEY`, `FOLBIT_WEBHOOK_SECRET` | Sim | Mínimo de 32 caracteres cada; sem fallback padrão (`fail-closed` com `503`). |
| `CRIAKI_APP_URL` | Sim (navegador) | Base da SPA do Criaki (ex.: `https://app.criaki.com.br`) usada no redirect `302` de `GET /v1/oauth/authorize` (`Accept: text/html`) para `/oauth/folbit`. |
| `FOLBIT_OAUTH_AUTHORIZE_URL` | Sim* | Endpoint de autorização OIDC do Folbit (ex.: `https://<ref>.supabase.co/auth/v1/oauth/authorize`); fallback `${FOLBIT_AUTH_BASE_URL}/oauth/authorize`. |
| `FOLBIT_OAUTH_TOKEN_URL` | Sim* | Endpoint de token OIDC do Folbit (ex.: `https://<ref>.supabase.co/auth/v1/oauth/token`); fallback `${FOLBIT_AUTH_BASE_URL}/oauth/token`. |
| `FOLBIT_OAUTH_USERINFO_URL` | Opcional | Endpoint OIDC `/userinfo` usado como fallback quando `id_token` não estiver presente. |
| `FOLBIT_OAUTH_REVOKE_URL` | Opcional | Endpoint de revogação do Folbit; fallback `${FOLBIT_AUTH_BASE_URL}/oauth/revoke`. |
| `FOLBIT_OAUTH_SCOPE` | Opcional | Padrão `openid` (compatível com OAuth nativo Supabase). |
| `FOLBIT_OAUTH_TOKEN_AUTH_METHOD` | Opcional | `client_secret_post` (padrão), `client_secret_basic` ou `none` (PKCE público). |
| `FOLBIT_LOGICAL_GRANT_URL` | Opcional | Endpoint do servidor do Folbit para confirmar a autorização lógica `folbit:catalog.read` usando o Bearer OIDC recém-trocado (`POST { requested_scope: "folbit:catalog.read", criaki_subject }`). |
| `CRIAKI_FOLBIT_REDIRECT_URI` | Sim | Callback do Criaki a registrar no cliente OAuth do Folbit: `<CRIAKI_APP_URL>/integracoes/folbit/callback`. |

### Resolução do `external_subject` opaco (sem e-mail)

1. Se o Folbit retornar um `subject` opaco não-e-mail na resposta de autorização lógica (`FOLBIT_LOGICAL_GRANT_URL`) ou no token endpoint (`tokenData.subject`), ele é preservado.
2. Caso contrário (resposta padrão OIDC do Supabase sem campo `subject` no topo), o servidor extrai `sub` de `id_token` → fallback `FOLBIT_OAUTH_USERINFO_URL` → fallback `sub` do `access_token` JWT, e deriva um identificador opaco irreversível `flb_sub_<hmac_sha256>` usando `INTEGRATION_SUBJECT_SECRET`. E-mails nunca são aceitos como `subject`.

### Gateway da Edge Function (`supabase/config.toml`)

- `[functions.folbit-integration] verify_jwt = false` é configurado explicitamente para que tokens opacos (`crk_at_...`), credenciais de cliente OAuth e webhooks assinados via HMAC não sejam rejeitados pelo gateway antes de chegarem ao handler.
- A verificação obrigatória de JWT Supabase (`auth/v1/user`) é aplicada no próprio handler em todas as rotas de usuário (`POST /v1/oauth/authorize` e `/v1/bridge/*`), enquanto `/v1/reading/*` exige Bearer opaco ativo com escopo `criaki:reading.read`, `/v1/oauth/token` e `/v1/oauth/revoke` exigem autenticação de cliente OAuth (e posse da conexão/token em `/revoke`), e `/v1/webhooks/folbit` exige assinatura HMAC-SHA256 válida.

