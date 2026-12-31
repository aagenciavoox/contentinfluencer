-- ============================================================================
-- PROPOSTA 02: Vínculos bibliográficos externos (Folbit → Criaki)
-- NÃO APLICAR EM PRODUÇÃO SEM APROVAÇÃO E TESTES EM AMBIENTE ISOLADO.
-- ============================================================================
-- Princípios:
-- 1. Preserva 100% dos `biblioteca_items.id` existentes (âncora editorial do Criaki).
-- 2. Armazena `external_work_id` e `external_edition_id` separadamente.
-- 3. Classificações Thema + ARCO ficam em estrutura tipada (nunca em tags livres).
-- 4. Protege capas customizadas do usuário e campos editados manualmente no Criaki.

-- 1) Colunas aditivas em `biblioteca_items` (todas nullable ou com default seguro)
alter table public.biblioteca_items
  add column if not exists volume_serie text,
  add column if not exists formato_leitura_padrao text,
  add column if not exists capa_customizada_usuario boolean not null default false,
  add column if not exists classificacoes_bibliograficas jsonb not null default '[]'::jsonb;

alter table public.biblioteca_items
  drop constraint if exists biblioteca_items_formato_leitura_padrao_check;
alter table public.biblioteca_items
  add constraint biblioteca_items_formato_leitura_padrao_check
  check (
    formato_leitura_padrao is null
    or formato_leitura_padrao in ('physical', 'ebook', 'audiobook')
  );

-- Marca capas já enviadas para o bucket privado/público `library-covers` do Criaki como customizadas
-- para que nenhum refresh do Folbit as substitua.
update public.biblioteca_items
  set capa_customizada_usuario = true
  where capa_customizada_usuario = false
    and capa_url is not null
    and capa_url like '%/library-covers/%';

-- Índice parcial por ISBN normalizado (somente dígitos + X) para reconciliação rápida
create index if not exists idx_biblioteca_items_user_isbn_norm
  on public.biblioteca_items (
    user_id,
    (regexp_replace(upper(coalesce(isbn, '')), '[^0-9X]', '', 'g'))
  )
  where deleted_at is null and isbn is not null and btrim(isbn) <> '';

-- 2) Tabela de vínculos bibliográficos externos
create table if not exists public.biblioteca_vinculos_externos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  item_id text not null references public.biblioteca_items (id) on delete cascade,
  provider text not null default 'folbit' check (provider in ('folbit')),
  -- IDs externos separados (edition_id pode ser NULL quando vinculado apenas à obra)
  external_work_id text not null,
  external_edition_id text,
  match_method text not null default 'selected_on_create' check (
    match_method in (
      'selected_on_create',
      'manual_link',
      'reconciled_isbn',
      'reconciled_title_author'
    )
  ),
  edition_format text check (
    edition_format is null or edition_format in ('physical', 'ebook', 'audiobook')
  ),
  -- Créditos bibliográficos estruturados (sem dados pessoais sensíveis de autoria)
  authors_structured jsonb not null default '[]'::jsonb,
  -- Referência estável de capa (asset_id, url, url_type, expires_at, etag)
  cover_asset jsonb,
  -- Classificações estruturadas Thema + ARCO com proveniência (work | edition)
  classifications jsonb not null default '[]'::jsonb,
  -- Último snapshot autorizado recebido do Folbit (permite auditoria de diff)
  bibliographic_snapshot jsonb,
  external_etag text,
  external_updated_at timestamptz,
  last_synced_at timestamptz,
  -- Campos editados manualmente no Criaki que não devem ser sobrescritos pelo Folbit
  user_overridden_fields text[] not null default '{}',
  -- Congelamento na desconexão (mantém dados importados sem perder vínculo histórico)
  frozen_at timestamptz,
  -- Desvinculação explícita (soft-unlink)
  unlinked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists biblioteca_vinculos_item_active_uidx
  on public.biblioteca_vinculos_externos (user_id, item_id, provider)
  where unlinked_at is null;

create index if not exists biblioteca_vinculos_item_idx
  on public.biblioteca_vinculos_externos (item_id);

create index if not exists biblioteca_vinculos_user_work_idx
  on public.biblioteca_vinculos_externos (user_id, provider, external_work_id)
  where unlinked_at is null;

create index if not exists biblioteca_vinculos_user_edition_idx
  on public.biblioteca_vinculos_externos (user_id, provider, external_edition_id)
  where unlinked_at is null and external_edition_id is not null;

alter table public.biblioteca_vinculos_externos enable row level security;

drop policy if exists "biblioteca_vinculos_select_own" on public.biblioteca_vinculos_externos;
create policy "biblioteca_vinculos_select_own"
  on public.biblioteca_vinculos_externos
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "biblioteca_vinculos_insert_own" on public.biblioteca_vinculos_externos;
create policy "biblioteca_vinculos_insert_own"
  on public.biblioteca_vinculos_externos
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "biblioteca_vinculos_update_own" on public.biblioteca_vinculos_externos;
create policy "biblioteca_vinculos_update_own"
  on public.biblioteca_vinculos_externos
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "biblioteca_vinculos_delete_own" on public.biblioteca_vinculos_externos;
create policy "biblioteca_vinculos_delete_own"
  on public.biblioteca_vinculos_externos
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);
