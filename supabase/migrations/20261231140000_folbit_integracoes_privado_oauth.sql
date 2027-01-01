-- ============================================================================
-- Folbit ↔ Criaki (1/4): Schema privado OAuth 2.1 + Conexões revogáveis
-- Migration aditiva preparada para revisão (NÃO aplicar sem aprovação).
-- ============================================================================
-- Princípios:
-- 1. Credenciais OAuth, tokens e códigos PKCE vivem em `integracoes_privado`,
--    schema fora da exposição Data API (PostgREST).
-- 2. Nunca vincula contas por e-mail; usa `external_subject` opaco.
-- 3. Totalmente isolado do OAuth/token do `criaki-mcp`.

create schema if not exists integracoes_privado;

revoke all on schema integracoes_privado from public;
revoke all on schema integracoes_privado from anon;
revoke all on schema integracoes_privado from authenticated;

-- 1) Clientes OAuth registrados no Criaki (ex.: servidor do Folbit)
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
  -- Cliente OAuth autorizado para o fluxo de entrada (Folbit -> Criaki), usado para validar posse em /oauth/revoke
  incoming_client_id text references integracoes_privado.oauth_clients (client_id),
  -- Identificador opaco da conta no Folbit (nunca e-mail)
  external_subject text not null,
  external_account_label text,
  -- Escopos autorizados nos dois sentidos (Opção A)
  outgoing_scopes text[] not null default '{}',
  incoming_scopes text[] not null default '{}',
  -- Consentimento explícito para compartilhar leituras bibliográficas sem vínculo (linked_only=false)
  share_unlinked_readings boolean not null default false,
  -- Credenciais de saída (Criaki -> Folbit) cifradas no servidor (AES-256-GCM)
  outgoing_access_token_enc text,
  outgoing_refresh_token_enc text,
  outgoing_token_expires_at timestamptz,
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

-- 3) Estados PKCE S256 / Authorization Codes de curta duração e uso único
create table if not exists integracoes_privado.oauth_pkce_codes (
  id uuid primary key default gen_random_uuid(),
  direction text not null check (direction in ('criaki_to_folbit', 'folbit_to_criaki')),
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id text not null,
  state_hash text not null,
  code_hash text unique,
  code_challenge text not null,
  code_challenge_method text not null default 'S256' check (code_challenge_method = 'S256'),
  code_verifier_enc text,
  redirect_uri text not null,
  scope text not null,
  share_unlinked_readings boolean not null default false,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists oauth_pkce_codes_state_idx
  on integracoes_privado.oauth_pkce_codes (state_hash);

create index if not exists oauth_pkce_codes_expires_idx
  on integracoes_privado.oauth_pkce_codes (expires_at);

-- 4) Tokens emitidos pelo Criaki para o Folbit (escopo mínimo `criaki:reading.read`)
--    Rotação obrigatória de refresh_token + detecção de reuso por family_id.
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
--    Somente leitura para o usuário autenticado; escrita exclusiva via Edge Function.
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

-- 6b) Trigger privado SECURITY DEFINER que projeta automaticamente cada alteração de
--     integracoes_privado.conexoes para public.integracao_conexoes_resumo.
--     Assim a role restrita da Edge Function não precisa de nenhuma permissão direta no schema public.
create or replace function integracoes_privado.sync_conexao_resumo_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.integracao_conexoes_resumo (
    connection_id,
    user_id,
    provider,
    status,
    external_account_label,
    outgoing_scopes,
    incoming_scopes,
    share_unlinked_readings,
    last_catalog_sync_at,
    last_reading_pull_at,
    updated_at,
    revoked_at
  ) values (
    new.id,
    new.user_id,
    new.provider,
    new.status,
    new.external_account_label,
    new.outgoing_scopes,
    new.incoming_scopes,
    new.share_unlinked_readings,
    new.last_catalog_sync_at,
    new.last_reading_pull_at,
    new.updated_at,
    new.revoked_at
  )
  on conflict on constraint integracao_conexoes_resumo_pkey do update set
    status = excluded.status,
    external_account_label = excluded.external_account_label,
    outgoing_scopes = excluded.outgoing_scopes,
    incoming_scopes = excluded.incoming_scopes,
    share_unlinked_readings = excluded.share_unlinked_readings,
    last_catalog_sync_at = excluded.last_catalog_sync_at,
    last_reading_pull_at = excluded.last_reading_pull_at,
    updated_at = excluded.updated_at,
    revoked_at = excluded.revoked_at;

  return new;
end;
$$;

drop trigger if exists trg_sync_conexao_resumo on integracoes_privado.conexoes;
create trigger trg_sync_conexao_resumo
  after insert or update on integracoes_privado.conexoes
  for each row
  execute function integracoes_privado.sync_conexao_resumo_trigger();

-- 7) Operação transacional atômica: consome authorization_code (FOR UPDATE),
--    atualiza/cria conexão com `share_unlinked_readings` exato (sem OR/||) e
--    emite o par access + refresh na mesma transação.
create or replace function integracoes_privado.consume_authorization_code(
  p_code_hash text,
  p_client_id text,
  p_redirect_uri text,
  p_expected_challenge text,
  p_default_external_subject text,
  p_family_id uuid,
  p_access_token_id uuid,
  p_access_token_hash text,
  p_access_expires_at timestamptz,
  p_refresh_token_id uuid,
  p_refresh_token_hash text,
  p_refresh_expires_at timestamptz,
  p_now timestamptz default now()
)
returns table (
  result_code text,
  connection_id uuid,
  user_id uuid,
  share_unlinked_readings boolean
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_pkce integracoes_privado.oauth_pkce_codes%rowtype;
  v_existing integracoes_privado.conexoes%rowtype;
  v_conn_id uuid;
  v_ext_subject text;
  v_ext_label text;
  v_out_scopes text[];
  v_out_at text;
  v_out_rt text;
  v_out_exp timestamptz;
  v_last_cat timestamptz;
  v_last_pull timestamptz;
begin
  select *
    into v_pkce
    from integracoes_privado.oauth_pkce_codes
   where code_hash = p_code_hash
     for update;

  if not found
     or v_pkce.direction <> 'folbit_to_criaki'
     or v_pkce.client_id <> p_client_id
     or v_pkce.redirect_uri <> p_redirect_uri
     or v_pkce.consumed_at is not null
     or v_pkce.expires_at <= p_now then
    return query select 'INVALID_CODE'::text, null::uuid, null::uuid, false;
    return;
  end if;

  if v_pkce.code_challenge <> p_expected_challenge then
    return query select 'PKCE_MISMATCH'::text, null::uuid, null::uuid, false;
    return;
  end if;

  update integracoes_privado.oauth_pkce_codes
     set consumed_at = p_now
   where id = v_pkce.id
     and consumed_at is null;

  if not found then
    return query select 'INVALID_CODE'::text, null::uuid, null::uuid, false;
    return;
  end if;

  -- Serializa leitura/atualização da conexão ativa do usuário
  select *
    into v_existing
    from integracoes_privado.conexoes
   where integracoes_privado.conexoes.user_id = v_pkce.user_id
     and provider = 'folbit'
     and status = 'active'
     and revoked_at is null
     for update;

  if found then
    v_conn_id := v_existing.id;
    v_ext_subject := v_existing.external_subject;
    v_ext_label := v_existing.external_account_label;
    v_out_scopes := v_existing.outgoing_scopes;
    v_out_at := v_existing.outgoing_access_token_enc;
    v_out_rt := v_existing.outgoing_refresh_token_enc;
    v_out_exp := v_existing.outgoing_token_expires_at;
    v_last_cat := v_existing.last_catalog_sync_at;
    v_last_pull := v_existing.last_reading_pull_at;

    -- IMPORTANTE: reautorização com share_unlinked_readings=false revoga o consentimento anterior
    update integracoes_privado.conexoes
       set incoming_client_id = p_client_id,
           incoming_scopes = array['criaki:reading.read'],
           share_unlinked_readings = v_pkce.share_unlinked_readings,
           updated_at = p_now
     where id = v_conn_id;
  else
    v_conn_id := gen_random_uuid();
    v_ext_subject := p_default_external_subject;
    v_ext_label := null;
    v_out_scopes := '{}'::text[];
    v_out_at := null;
    v_out_rt := null;
    v_out_exp := null;
    v_last_cat := null;
    v_last_pull := null;

    insert into integracoes_privado.conexoes (
      id, user_id, provider, status, incoming_client_id, external_subject,
      external_account_label, outgoing_scopes, incoming_scopes,
      share_unlinked_readings, created_at, updated_at
    ) values (
      v_conn_id, v_pkce.user_id, 'folbit', 'active', p_client_id, v_ext_subject,
      null, '{}'::text[], array['criaki:reading.read'],
      v_pkce.share_unlinked_readings, p_now, p_now
    );
  end if;

  insert into public.integracao_conexoes_resumo (
    connection_id, user_id, provider, status, external_account_label,
    outgoing_scopes, incoming_scopes, share_unlinked_readings,
    last_catalog_sync_at, last_reading_pull_at, updated_at, revoked_at
  ) values (
    v_conn_id, v_pkce.user_id, 'folbit', 'active', v_ext_label,
    v_out_scopes, array['criaki:reading.read'], v_pkce.share_unlinked_readings,
    v_last_cat, v_last_pull, p_now, null
  )
  on conflict on constraint integracao_conexoes_resumo_pkey do update set
    status = excluded.status,
    incoming_scopes = excluded.incoming_scopes,
    share_unlinked_readings = excluded.share_unlinked_readings,
    updated_at = excluded.updated_at,
    revoked_at = null;

  insert into integracoes_privado.oauth_tokens (
    id, connection_id, user_id, client_id, family_id, token_kind, token_hash, scope, expires_at, created_at
  ) values
    (p_access_token_id, v_conn_id, v_pkce.user_id, p_client_id, p_family_id, 'access', p_access_token_hash, 'criaki:reading.read', p_access_expires_at, p_now),
    (p_refresh_token_id, v_conn_id, v_pkce.user_id, p_client_id, p_family_id, 'refresh', p_refresh_token_hash, 'criaki:reading.read', p_refresh_expires_at, p_now);

  return query select 'OK'::text, v_conn_id, v_pkce.user_id, v_pkce.share_unlinked_readings;
end;
$$;

-- 8) Operação transacional atômica: rotaciona refresh_token (FOR UPDATE),
--    detecta reuso revogando toda a família na mesma transação, e emite novo par.
create or replace function integracoes_privado.rotate_refresh_token(
  p_refresh_token_hash text,
  p_client_id text,
  p_next_access_id uuid,
  p_next_access_hash text,
  p_next_access_expires_at timestamptz,
  p_next_refresh_id uuid,
  p_next_refresh_hash text,
  p_next_refresh_expires_at timestamptz,
  p_now timestamptz default now()
)
returns table (
  result_code text,
  connection_id uuid,
  user_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_tok integracoes_privado.oauth_tokens%rowtype;
  v_conn integracoes_privado.conexoes%rowtype;
begin
  select *
    into v_tok
    from integracoes_privado.oauth_tokens
   where token_hash = p_refresh_token_hash
     for update;

  if not found or v_tok.token_kind <> 'refresh' or v_tok.client_id <> p_client_id then
    return query select 'TOKEN_REVOKED'::text, null::uuid, null::uuid;
    return;
  end if;

  if v_tok.rotated_at is not null then
    -- Reuso detectado sob bloqueio exclusivo → revoga imediatamente toda a família
    update integracoes_privado.oauth_tokens
       set revoked_at = p_now
     where family_id = v_tok.family_id
       and revoked_at is null;
    return query select 'TOKEN_REUSE_DETECTED'::text, v_tok.connection_id, v_tok.user_id;
    return;
  end if;

  if v_tok.revoked_at is not null or v_tok.expires_at <= p_now then
    return query select 'TOKEN_REVOKED'::text, v_tok.connection_id, v_tok.user_id;
    return;
  end if;

  select *
    into v_conn
    from integracoes_privado.conexoes
   where id = v_tok.connection_id
     for update;

  if not found or v_conn.status <> 'active' or v_conn.revoked_at is not null then
    update integracoes_privado.oauth_tokens
       set revoked_at = p_now
     where family_id = v_tok.family_id
       and revoked_at is null;
    return query select 'TOKEN_REVOKED'::text, v_tok.connection_id, v_tok.user_id;
    return;
  end if;

  update integracoes_privado.oauth_tokens
     set rotated_at = p_now
   where id = v_tok.id
     and rotated_at is null;

  if not found then
    update integracoes_privado.oauth_tokens
       set revoked_at = p_now
     where family_id = v_tok.family_id
       and revoked_at is null;
    return query select 'TOKEN_REUSE_DETECTED'::text, v_tok.connection_id, v_tok.user_id;
    return;
  end if;

  insert into integracoes_privado.oauth_tokens (
    id, connection_id, user_id, client_id, family_id, token_kind, token_hash, scope, expires_at, created_at
  ) values
    (p_next_access_id, v_conn.id, v_tok.user_id, p_client_id, v_tok.family_id, 'access', p_next_access_hash, 'criaki:reading.read', p_next_access_expires_at, p_now),
    (p_next_refresh_id, v_conn.id, v_tok.user_id, p_client_id, v_tok.family_id, 'refresh', p_next_refresh_hash, 'criaki:reading.read', p_next_refresh_expires_at, p_now);

  return query select 'OK'::text, v_conn.id, v_tok.user_id;
end;
$$;

-- Garante que nenhum papel público acesse funções ou tabelas do schema privado
revoke all on all tables in schema integracoes_privado from public, anon, authenticated;
revoke all on all functions in schema integracoes_privado from public, anon, authenticated;

notify pgrst, 'reload schema';
