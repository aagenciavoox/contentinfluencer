-- Fase 2 — Classificação editorial:
-- 1. Óticas editoriais (public.oticas, serie_oticas, content_oticas, herança e congelamento)
-- 2. Categorias, sinônimos e vínculo biblioteca em public.temas + grafo public.tema_relacoes
-- 3. Relevância temática em content_temas e public.content_obras
-- 4. Continuidade temática opcional (public.continuidade_tematica)

-- ---------------------------------------------------------------------------
-- 1. Óticas editoriais (sem seed automático)
-- ---------------------------------------------------------------------------
create table if not exists public.oticas (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  nome text not null,
  descricao text,
  cor text,
  ativo boolean not null default true,
  arquivada_em timestamptz,
  ordem integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists oticas_user_nome_unique
  on public.oticas (user_id, lower(btrim(nome)));

create index if not exists oticas_user_ativo_idx
  on public.oticas (user_id, ativo);

alter table public.oticas enable row level security;

drop policy if exists "User isolation" on public.oticas;
create policy "User isolation"
  on public.oticas
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.oticas to authenticated;
grant select, insert, update, delete on public.oticas to service_role;

create table if not exists public.serie_oticas (
  serie_id text not null references public.series(id) on delete cascade,
  otica_id text not null references public.oticas(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (serie_id, otica_id)
);

create index if not exists serie_oticas_otica_idx on public.serie_oticas (otica_id);

alter table public.serie_oticas enable row level security;

drop policy if exists "User isolation" on public.serie_oticas;
create policy "User isolation"
  on public.serie_oticas
  for all
  to authenticated
  using (
    exists (
      select 1 from public.series s
      where s.id = serie_oticas.serie_id and s.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.series s
      where s.id = serie_oticas.serie_id and s.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.oticas o
      where o.id = serie_oticas.otica_id and o.user_id = (select auth.uid())
    )
  );

grant select, insert, update, delete on public.serie_oticas to authenticated;
grant select, insert, update, delete on public.serie_oticas to service_role;

create table if not exists public.content_oticas (
  content_id text not null references public.contents(id) on delete cascade,
  otica_id text not null references public.oticas(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (content_id, otica_id)
);

create index if not exists content_oticas_otica_idx on public.content_oticas (otica_id);

alter table public.content_oticas enable row level security;

drop policy if exists "User isolation" on public.content_oticas;
create policy "User isolation"
  on public.content_oticas
  for all
  to authenticated
  using (
    exists (
      select 1 from public.contents c
      where c.id = content_oticas.content_id and c.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.contents c
      where c.id = content_oticas.content_id and c.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.oticas o
      where o.id = content_oticas.otica_id and o.user_id = (select auth.uid())
    )
  );

grant select, insert, update, delete on public.content_oticas to authenticated;
grant select, insert, update, delete on public.content_oticas to service_role;

alter table public.series
  add column if not exists oticas_heranca text not null default 'herdar';

alter table public.series
  drop constraint if exists series_oticas_heranca_check;

alter table public.series
  add constraint series_oticas_heranca_check
  check (oticas_heranca in ('herdar', 'personalizada', 'nenhuma'));

alter table public.contents
  add column if not exists oticas_origem text not null default 'herdada';

alter table public.contents
  drop constraint if exists contents_oticas_origem_check;

alter table public.contents
  add constraint contents_oticas_origem_check
  check (oticas_origem in ('herdada', 'escolhida', 'nenhuma'));

-- ---------------------------------------------------------------------------
-- 2. Categorias, sinônimos, vínculo biblioteca e grafo de relações temáticas
-- ---------------------------------------------------------------------------
alter table public.temas
  add column if not exists categoria text,
  add column if not exists biblioteca_item_id text references public.biblioteca_items(id) on delete set null,
  add column if not exists sinonimos text[] not null default '{}';

alter table public.temas
  drop constraint if exists temas_categoria_check;

alter table public.temas
  add constraint temas_categoria_check
  check (
    categoria is null or categoria in (
      'autor', 'livro', 'saga', 'universo', 'personagem',
      'genero', 'subgenero', 'comportamento', 'jogo',
      'filme', 'serie_audiovisual', 'anime', 'evento', 'outro'
    )
  );

create index if not exists temas_biblioteca_item_idx
  on public.temas (biblioteca_item_id)
  where biblioteca_item_id is not null;

create table if not exists public.tema_relacoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tema_origem_id text not null references public.temas(id) on delete cascade,
  tema_destino_id text not null references public.temas(id) on delete cascade,
  tipo_relacao text not null default 'pertence_a'
    check (tipo_relacao in ('pertence_a', 'criado_por', 'adaptacao_de', 'relacionado_a')),
  created_at timestamptz not null default now(),
  constraint tema_relacoes_distintos check (tema_origem_id <> tema_destino_id),
  unique (user_id, tema_origem_id, tema_destino_id, tipo_relacao)
);

create index if not exists tema_relacoes_origem_idx on public.tema_relacoes (user_id, tema_origem_id);
create index if not exists tema_relacoes_destino_idx on public.tema_relacoes (user_id, tema_destino_id);

alter table public.tema_relacoes enable row level security;

drop policy if exists "User isolation" on public.tema_relacoes;
create policy "User isolation"
  on public.tema_relacoes
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.tema_relacoes to authenticated;
grant select, insert, update, delete on public.tema_relacoes to service_role;

-- ---------------------------------------------------------------------------
-- 3. Relevância temática em content_temas e content_obras
-- ---------------------------------------------------------------------------
alter table public.content_temas
  add column if not exists relevancia text not null default 'principal';

alter table public.content_temas
  drop constraint if exists content_temas_relevancia_check;

alter table public.content_temas
  add constraint content_temas_relevancia_check
  check (relevancia in ('principal', 'secundario', 'mencao'));

create table if not exists public.content_obras (
  content_id text not null references public.contents(id) on delete cascade,
  biblioteca_item_id text not null references public.biblioteca_items(id) on delete cascade,
  relevancia text not null default 'principal'
    check (relevancia in ('principal', 'secundario', 'mencao')),
  created_at timestamptz not null default now(),
  primary key (content_id, biblioteca_item_id)
);

create index if not exists content_obras_item_idx on public.content_obras (biblioteca_item_id);

alter table public.content_obras enable row level security;

drop policy if exists "User isolation" on public.content_obras;
create policy "User isolation"
  on public.content_obras
  for all
  to authenticated
  using (
    exists (
      select 1 from public.contents c
      where c.id = content_obras.content_id and c.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.contents c
      where c.id = content_obras.content_id and c.user_id = (select auth.uid())
    )
  );

grant select, insert, update, delete on public.content_obras to authenticated;
grant select, insert, update, delete on public.content_obras to service_role;

-- ---------------------------------------------------------------------------
-- 4. Continuidade temática opcional
-- ---------------------------------------------------------------------------
create table if not exists public.continuidade_tematica (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  escopo_tipo text not null check (escopo_tipo in ('tema', 'serie', 'familia', 'quadro')),
  alvo_id text not null,
  platform_id text,
  formato text,
  intervalo_min_dias integer check (intervalo_min_dias is null or intervalo_min_dias >= 0),
  intervalo_desejado_dias integer check (intervalo_desejado_dias is null or intervalo_desejado_dias > 0),
  intervalo_max_dias integer check (intervalo_max_dias is null or intervalo_max_dias > 0),
  ativo boolean not null default true,
  observacoes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists continuidade_tematica_user_alvo_idx
  on public.continuidade_tematica (user_id, escopo_tipo, alvo_id);

alter table public.continuidade_tematica enable row level security;

drop policy if exists "User isolation" on public.continuidade_tematica;
create policy "User isolation"
  on public.continuidade_tematica
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.continuidade_tematica to authenticated;
grant select, insert, update, delete on public.continuidade_tematica to service_role;
