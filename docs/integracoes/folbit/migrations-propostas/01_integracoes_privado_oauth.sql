-- ============================================================================
-- PROPOSTA 01: Schema privado OAuth 2.1 + Conexões revogáveis (Folbit ↔ Criaki)
-- NÃO APLICAR EM PRODUÇÃO SEM APROVAÇÃO E TESTES EM AMBIENTE ISOLADO.
-- ============================================================================
-- Princípios:
-- 1. Credenciais OAuth, tokens e códigos PKCE vivem no schema privado
--    `integracoes_privado`, fora do schema `public` exposto pelo PostgREST.
-- 2. Nunca vincula contas por e-mail; usa `external_subject` opaco.
-- 3. Completamente isolado do OAuth/token do `criaki-mcp`.

create schema if not exists integracoes_privado;

revoke all on schema integracoes_privado from public;
revoke all on schema integracoes_privado from anon;
revoke all on schema integracoes_privado from authenticated;

-- 1) Clientes OAuth registrados no Criaki (ex.: Folbit backend)
create table if not exists integracoes_privado.oauth_clients (
  client_id text primary key,
  name text not null,
  client_secret_hash text not null,
  redirect_uris text[] not null check (cardinality(redirect_uris) > 0),
  allowed_scopes text[] not null check (cardinality(allowed_scopes) > 0),
  webhook_url text,
  webhook_secret_enc text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2) Conexões autorizadas entre uma conta Criaki e um provedor externo (Folbit)
create table if not exists integracoes_privado.conexoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null check (provider in ('folbit')),
  status text not null default 'active' check (status in ('active', 'revoked', 'error')),
  -- Identificador opaco da conta no Folbit (nunca e-mail como chave)
  external_subject text not null,
  external_account_label text,
  -- Escopos autorizados nos dois sentidos (Opção A)
  outgoing_scopes text[] not null default '{}',
  incoming_scopes text[] not null default '{}',
  -- Consentimento explícito para compartilhar leituras bibliográficas ainda não vinculadas (linked_only=false)
  share_unlinked_readings boolean not null default false,
  -- Credenciais de saída (Criaki -> Folbit) cifradas no servidor (AEAD / Vault)
  outgoing_access_token_enc text,
  outgoing_refresh_token_enc text,
  outgoing_token_expires_at timestamptz,
  -- Watermarks / estado operacional
  catalog_cursor text,
  last_catalog_sync_at timestamptz,
  last_reading_pull_at timestamptz,
  last_error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revoked_at timestamptz
);

create unique index if not exists conexoes_user_provider_active_uidx
  on integracoes_privado.conexoes (user_id, provider)
  where status = 'active';

create unique index if not exists conexoes_provider_subject_active_uidx
  on integracoes_privado.conexoes (provider, external_subject)
  where status = 'active';

create index if not exists conexoes_user_idx
  on integracoes_privado.conexoes (user_id);

-- 3) Estados PKCE / Authorization Codes de curta duração (uso único)
create table if not exists integracoes_privado.oauth_pkce_codes (
  id uuid primary key default gen_random_uuid(),
  direction text not null check (direction in ('criaki_to_folbit', 'folbit_to_criaki')),
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id text not null,
  state_hash text not null,
  code_hash text unique,
  code_challenge text not null,
  code_challenge_method text not null default 'S256' check (code_challenge_method = 'S256'),
  code_verifier_enc text, -- usado apenas em criaki_to_folbit (gerado no servidor)
  redirect_uri text not null,
  scope text not null,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists oauth_pkce_codes_state_idx
  on integracoes_privado.oauth_pkce_codes (state_hash);

create index if not exists oauth_pkce_codes_expires_idx
  on integracoes_privado.oauth_pkce_codes (expires_at);

-- 4) Tokens emitidos pelo Criaki para o Folbit (escopo mínimo `criaki:reading.read`)
--    Suporta rotação obrigatória de refresh_token e detecção de reuso por family_id.
create table if not exists integracoes_privado.oauth_tokens (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references integracoes_privado.conexoes (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id text not null references integracoes_privado.oauth_clients (client_id) on delete cascade,
  family_id uuid not null,
  token_kind text not null check (token_kind in ('access', 'refresh')),
  token_hash text not null unique,
  scope text not null check (scope = 'criaki:reading.read'),
  expires_at timestamptz not null,
  rotated_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists oauth_tokens_connection_idx
  on integracoes_privado.oauth_tokens (connection_id);

create index if not exists oauth_tokens_family_idx
  on integracoes_privado.oauth_tokens (family_id);

create index if not exists oauth_tokens_user_idx
  on integracoes_privado.oauth_tokens (user_id);

-- 5) Outbox de webhooks leves assinados (somente aviso de mudanças disponíveis)
create table if not exists integracoes_privado.webhook_outbox (
  delivery_id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references integracoes_privado.conexoes (id) on delete cascade,
  event_type text not null check (event_type in ('reading.changes_available', 'connection.revoked')),
  latest_sync_seq bigint,
  attempts smallint not null default 0,
  next_attempt_at timestamptz not null default now(),
  delivered_at timestamptz,
  last_status_code integer,
  created_at timestamptz not null default now()
);

create index if not exists webhook_outbox_pending_idx
  on integracoes_privado.webhook_outbox (next_attempt_at)
  where delivered_at is null;

-- 6) Projeção sanitizada em `public` para a UI do Criaki (zero segredos/tokens).
--    Somente leitura para o usuário autenticado; escrita exclusiva via Edge Function (service_role).
create table if not exists public.integracao_conexoes_resumo (
  connection_id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null check (provider in ('folbit')),
  status text not null check (status in ('active', 'revoked', 'error')),
  external_account_label text,
  outgoing_scopes text[] not null default '{}',
  incoming_scopes text[] not null default '{}',
  share_unlinked_readings boolean not null default false,
  last_catalog_sync_at timestamptz,
  last_reading_pull_at timestamptz,
  updated_at timestamptz not null default now(),
  revoked_at timestamptz
);

create index if not exists integracao_conexoes_resumo_user_idx
  on public.integracao_conexoes_resumo (user_id, provider);

alter table public.integracao_conexoes_resumo enable row level security;

revoke insert, update, delete on public.integracao_conexoes_resumo from anon, authenticated;
grant select on public.integracao_conexoes_resumo to authenticated;

drop policy if exists "integracao_conexoes_resumo_select_own" on public.integracao_conexoes_resumo;
create policy "integracao_conexoes_resumo_select_own"
  on public.integracao_conexoes_resumo
  for select
  to authenticated
  using ((select auth.uid()) = user_id);
