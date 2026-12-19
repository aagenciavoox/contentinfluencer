-- Fase 2: Conteúdos relacionados/derivação, vínculo N:N anotação-conteúdo,
-- log de operações editoriais e RPCs transacionais de mesclagem (temas e séries).
-- Idempotente e não destrutiva.

-- ---------------------------------------------------------------------------
-- 1. contents: metadados de derivação e versão vigente
-- ---------------------------------------------------------------------------
alter table public.contents
  add column if not exists tipo_derivacao text,
  add column if not exists depende_da_origem boolean not null default false,
  add column if not exists versao_vigente boolean not null default true;

alter table public.contents
  drop constraint if exists contents_tipo_derivacao_check;

alter table public.contents
  add constraint contents_tipo_derivacao_check
  check (
    tipo_derivacao is null
    or tipo_derivacao in ('derivado', 'recorte', 'adaptacao', 'continuacao', 'nova-versao')
  );

comment on column public.contents.tipo_derivacao is
  'Tipo de relação com origem_conteudo_id: derivado | recorte | adaptacao | continuacao | nova-versao.';
comment on column public.contents.depende_da_origem is
  'Indica se este conteúdo depende da publicação/conclusão do conteúdo de origem.';
comment on column public.contents.versao_vigente is
  'Indica se esta é a versão vigente quando há derivações do tipo nova-versao.';

-- ---------------------------------------------------------------------------
-- 2. anotacao_conteudos: reutilização de uma anotação em múltiplos conteúdos
-- ---------------------------------------------------------------------------
create table if not exists public.anotacao_conteudos (
  anotacao_id text not null references public.anotacoes (id) on delete cascade,
  content_id text not null references public.contents (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (anotacao_id, content_id)
);

create index if not exists anotacao_conteudos_content_id_idx
  on public.anotacao_conteudos (content_id);
create index if not exists anotacao_conteudos_user_id_idx
  on public.anotacao_conteudos (user_id);

alter table public.anotacao_conteudos enable row level security;

drop policy if exists "User isolation" on public.anotacao_conteudos;
create policy "User isolation"
  on public.anotacao_conteudos
  for all
  to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.anotacoes
      where anotacoes.id = anotacao_conteudos.anotacao_id
        and anotacoes.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.contents
      where contents.id = anotacao_conteudos.content_id
        and contents.user_id = (select auth.uid())
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.anotacoes
      where anotacoes.id = anotacao_conteudos.anotacao_id
        and anotacoes.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.contents
      where contents.id = anotacao_conteudos.content_id
        and contents.user_id = (select auth.uid())
    )
  );

grant select, insert, update, delete on public.anotacao_conteudos to authenticated;
grant select, insert, update, delete on public.anotacao_conteudos to service_role;

comment on table public.anotacao_conteudos is
  'Vínculo muitos-para-muitos entre anotações da biblioteca e conteúdos.';

-- ---------------------------------------------------------------------------
-- 3. editorial_operacoes_log: auditoria e reversão de operações editoriais
-- ---------------------------------------------------------------------------
create table if not exists public.editorial_operacoes_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  tipo text not null,
  origem text not null check (origem in ('app', 'mcp')),
  resumo text not null,
  snapshot_antes jsonb not null default '{}'::jsonb,
  afetados_count integer not null default 0,
  revertida_em timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists editorial_operacoes_log_user_created_idx
  on public.editorial_operacoes_log (user_id, created_at desc);

alter table public.editorial_operacoes_log enable row level security;

drop policy if exists "User isolation" on public.editorial_operacoes_log;
create policy "User isolation"
  on public.editorial_operacoes_log
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.editorial_operacoes_log to authenticated;
grant select, insert, update, delete on public.editorial_operacoes_log to service_role;

comment on table public.editorial_operacoes_log is
  'Registro de operações editoriais em lote ou estruturais (app e MCP) com snapshot para auditoria/reversão.';

-- ---------------------------------------------------------------------------
-- 4. RPC transacional: public.mesclar_temas
-- ---------------------------------------------------------------------------
create or replace function public.mesclar_temas(
  p_origem_id text,
  p_destino_id text
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_moved integer := 0;
begin
  if v_uid is null then
    raise exception 'usuário não autenticado';
  end if;

  if p_origem_id is null or p_destino_id is null or p_origem_id = p_destino_id then
    raise exception 'origem e destino devem ser temas distintos';
  end if;

  if not exists (
    select 1 from public.temas
    where id = p_origem_id and user_id = v_uid
  ) then
    raise exception 'tema de origem não encontrado';
  end if;

  if not exists (
    select 1 from public.temas
    where id = p_destino_id and user_id = v_uid
  ) then
    raise exception 'tema de destino não encontrado';
  end if;

  insert into public.content_temas (content_id, tema_id)
  select ct.content_id, p_destino_id
  from public.content_temas as ct
  join public.contents as c on c.id = ct.content_id
  where ct.tema_id = p_origem_id
    and c.user_id = v_uid
  on conflict (content_id, tema_id) do nothing;

  get diagnostics v_moved = row_count;

  delete from public.temas
  where id = p_origem_id
    and user_id = v_uid;

  return v_moved;
end;
$$;

grant execute on function public.mesclar_temas(text, text) to authenticated;

comment on function public.mesclar_temas(text, text) is
  'Move vínculos de content_temas do tema de origem para o tema de destino e apaga o tema de origem.';

-- ---------------------------------------------------------------------------
-- 5. RPC transacional: public.mesclar_series
-- ---------------------------------------------------------------------------
create or replace function public.mesclar_series(
  p_origem_id text,
  p_destino_id text,
  p_arquivar_origem boolean default true
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_contents integer := 0;
  v_temporadas integer := 0;
  v_filhas integer := 0;
  v_postits integer := 0;
  v_arquivar boolean := coalesce(p_arquivar_origem, true);
begin
  if v_uid is null then
    raise exception 'usuário não autenticado';
  end if;

  if p_origem_id is null or p_destino_id is null or p_origem_id = p_destino_id then
    raise exception 'origem e destino devem ser séries distintas';
  end if;

  if not exists (
    select 1 from public.series
    where id = p_origem_id and user_id = v_uid
  ) then
    raise exception 'série de origem não encontrada';
  end if;

  if not exists (
    select 1 from public.series
    where id = p_destino_id and user_id = v_uid
  ) then
    raise exception 'série de destino não encontrada';
  end if;

  update public.contents
  set series_id = p_destino_id,
      updated_at = now()
  where series_id = p_origem_id
    and user_id = v_uid;
  get diagnostics v_contents = row_count;

  update public.temporadas
  set serie_id = p_destino_id
  where serie_id = p_origem_id
    and user_id = v_uid;
  get diagnostics v_temporadas = row_count;

  update public.series
  set parent_id = p_destino_id,
      updated_at = now()
  where parent_id = p_origem_id
    and id <> p_destino_id
    and user_id = v_uid;
  get diagnostics v_filhas = row_count;

  update public.planejamento_postits
  set serie_id = p_destino_id,
      updated_at = now()
  where serie_id = p_origem_id
    and user_id = v_uid;
  get diagnostics v_postits = row_count;

  if v_arquivar then
    update public.series
    set status = 'arquivada',
        ativa = false,
        updated_at = now()
    where id = p_origem_id
      and user_id = v_uid;
  end if;

  return jsonb_build_object(
    'contents', v_contents,
    'temporadas', v_temporadas,
    'series_filhas', v_filhas,
    'postits', v_postits,
    'arquivada', v_arquivar
  );
end;
$$;

grant execute on function public.mesclar_series(text, text, boolean) to authenticated;

comment on function public.mesclar_series(text, text, boolean) is
  'Reaponta contents, temporadas, séries filhas e post-its da série de origem para o destino e opcionalmente arquiva a origem.';

notify pgrst, 'reload schema';
