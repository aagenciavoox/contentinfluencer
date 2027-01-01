-- ============================================================================
-- Folbit ↔ Criaki (4/4): Eventos estáveis de progresso + Pull incremental seguro
-- Migration aditiva preparada para revisão (NÃO aplicar sem aprovação).
-- ============================================================================
-- Princípios:
-- 1. Evolução aditiva em `biblioteca_progresso_eventos` sem inventar histórico
--    diário para obras legadas que só possuem progresso acumulado.
-- 2. Suporte nativo a audiobooks em `'segundos'` + `duration_seconds` separado.
-- 3. Correções retroativas preservam o mesmo `id` e incrementam `revision`.
-- 4. Exclusões usam `deleted_at` (tombstone) em vez de DELETE físico.
-- 5. Funções privadas em `integracoes_privado` com allowlist explícita de campos
--    e barreira `commit_txid < pg_snapshot_xmin(pg_current_snapshot())`.

alter table public.biblioteca_progresso_eventos
  add column if not exists leitura_id uuid references public.biblioteca_leituras (id) on delete cascade,
  add column if not exists valor_anterior numeric,
  add column if not exists total_na_epoca numeric,
  add column if not exists duration_seconds integer,
  add column if not exists local_date date,
  add column if not exists event_timezone text not null default 'America/Sao_Paulo',
  add column if not exists revision integer not null default 1,
  add column if not exists commit_txid xid8 not null default pg_current_xact_id(),
  add column if not exists sync_seq bigint not null default nextval('public.biblioteca_sync_seq'),
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists deleted_at timestamptz;

alter table public.biblioteca_progresso_eventos
  drop constraint if exists biblioteca_progresso_eventos_unidade_check;
alter table public.biblioteca_progresso_eventos
  add constraint biblioteca_progresso_eventos_unidade_check
  check (unidade in ('paginas', 'capitulos', 'episodios', 'minutos', 'segundos', 'percentual'));

alter table public.biblioteca_progresso_eventos
  drop constraint if exists biblioteca_progresso_eventos_duration_check;
alter table public.biblioteca_progresso_eventos
  add constraint biblioteca_progresso_eventos_duration_check
  check (duration_seconds is null or duration_seconds > 0);

alter table public.biblioteca_progresso_eventos
  drop constraint if exists biblioteca_progresso_eventos_revision_check;
alter table public.biblioteca_progresso_eventos
  add constraint biblioteca_progresso_eventos_revision_check
  check (revision >= 1);

create index if not exists biblioteca_progresso_eventos_leitura_idx
  on public.biblioteca_progresso_eventos (leitura_id, occurred_at)
  where deleted_at is null;

create index if not exists biblioteca_progresso_eventos_sync_idx
  on public.biblioteca_progresso_eventos (user_id, commit_txid, sync_seq);

-- Backfill apenas dos eventos que JÁ existem (nunca inventa eventos a partir de paginas_lidas!)
update public.biblioteca_progresso_eventos ev
   set leitura_id = bl.id,
       local_date = coalesce(ev.local_date, (ev.occurred_at at time zone coalesce(ev.event_timezone, 'America/Sao_Paulo'))::date),
       valor_anterior = coalesce(ev.valor_anterior, greatest(0, ev.valor_atual - ev.delta))
  from public.biblioteca_leituras bl
 where ev.leitura_id is null
   and bl.item_id = ev.item_id
   and bl.cycle_number = 1;

create or replace function public.biblioteca_progresso_eventos_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.local_date is null then
    new.local_date := (new.occurred_at at time zone coalesce(new.event_timezone, 'America/Sao_Paulo'))::date;
  end if;

  if tg_op = 'UPDATE' then
    new.revision := old.revision + 1;
    new.updated_at := now();
  end if;

  new.commit_txid := pg_current_xact_id();
  new.sync_seq := nextval('public.biblioteca_sync_seq');
  return new;
end;
$$;

drop trigger if exists trg_biblioteca_progresso_eventos_before_write on public.biblioteca_progresso_eventos;
create trigger trg_biblioteca_progresso_eventos_before_write
  before insert or update on public.biblioteca_progresso_eventos
  for each row
  execute function public.biblioteca_progresso_eventos_before_write();

-- Função privada: pull incremental unificado (apenas Edge Function / service_role)
create or replace function integracoes_privado.pull_reading_changes(
  p_user_id uuid,
  p_after_txid xid8,
  p_after_seq bigint,
  p_linked_only boolean,
  p_limit integer default 100
)
returns table (
  commit_txid xid8,
  sync_seq bigint,
  entity text,
  action text,
  payload jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  with safe_watermark as (
    select pg_snapshot_xmin(pg_current_snapshot()) as xmin_safe
  ),
  ciclos as (
    select
      bl.commit_txid,
      bl.sync_seq,
      'reading_cycle'::text as entity,
      case when bl.deleted_at is not null or bi.deleted_at is not null then 'delete' else 'upsert' end as action,
      jsonb_build_object(
        'schema_version', '1.0',
        'reading_id', bl.id,
        'criaki_item_id', bl.item_id,
        'item_type', bi.tipo,
        'folbit_work_id', bv.external_work_id,
        'folbit_edition_id', coalesce(bl.external_edition_id, bv.external_edition_id),
        'cycle_number', bl.cycle_number,
        'is_reread', bl.is_reread,
        'status', case bl.status
          when 'Quero ler' then 'not_started'
          when 'Lendo' then 'in_progress'
          when 'Pausado' then 'in_progress'
          when 'Lido' then 'completed'
          when 'Abandonado' then 'abandoned'
        end,
        'substatus', case when bl.status = 'Pausado' then 'paused' else null end,
        'reading_format', bl.reading_format,
        'started_on', bl.started_on,
        'finished_on', bl.finished_on,
        'abandoned_on', bl.abandoned_on,
        'timezone', bl.timezone,
        'progress', jsonb_build_object(
          'unit', bl.progress_unit,
          'current', bl.progress_current,
          'total', bl.progress_total,
          'percent', bl.progress_percent
        ),
        'rating', jsonb_build_object(
          'rating_schema_version', bl.rating_schema_version,
          'rating_scale_max', bl.rating_scale_max,
          'rating_method', bl.rating_method,
          'rating_criteria', bl.rating_criteria,
          'rating_mean', bl.rating_mean,
          'rating_legacy', bl.rating_legacy,
          'rating_updated_at', bl.rating_updated_at
        ),
        'unlinked_book_ref', case
          when bv.external_work_id is null then jsonb_build_object(
            'item_type', bi.tipo,
            'title', bi.titulo,
            'authors', case when nullif(btrim(bi.autor_diretor), '') is not null then jsonb_build_array(btrim(bi.autor_diretor)) else '[]'::jsonb end,
            'isbn', bi.isbn,
            'publisher', bi.editora,
            'publication_year', case when bi.ano_publicacao ~ '^[0-9]{4}$' then bi.ano_publicacao::integer else null end,
            'language', bi.idioma,
            'pages', case when bl.progress_unit = 'pages' and bi.total_paginas > 0 then bi.total_paginas else null end,
            'series_name', coalesce(bi.serie_colecao, bi.nome_da_serie),
            'volume', bi.volume_serie
          )
          else null
        end,
        'revision', bl.revision,
        'updated_at', bl.updated_at,
        'deleted_at', coalesce(bl.deleted_at, bi.deleted_at)
      ) as payload
    from public.biblioteca_leituras bl
    join public.biblioteca_items bi on bi.id = bl.item_id
    left join public.biblioteca_vinculos_externos bv
      on bv.item_id = bl.item_id and bv.provider = 'folbit' and bv.unlinked_at is null
    cross join safe_watermark sw
    where bl.user_id = p_user_id
      and bi.tipo in ('livro', 'quadrinho', 'manga')
      and (not p_linked_only or bv.external_work_id is not null)
      and bl.commit_txid < sw.xmin_safe
      and (
        p_after_txid is null
        or (bl.commit_txid, bl.sync_seq) > (p_after_txid, p_after_seq)
      )
  ),
  eventos as (
    select
      ev.commit_txid,
      ev.sync_seq,
      'progress_event'::text as entity,
      case when ev.deleted_at is not null or bl.deleted_at is not null or bi.deleted_at is not null then 'delete' else 'upsert' end as action,
      jsonb_build_object(
        'schema_version', '1.0',
        'event_id', ev.id,
        'reading_id', ev.leitura_id,
        'criaki_item_id', ev.item_id,
        'item_type', bi.tipo,
        'folbit_work_id', bv.external_work_id,
        'folbit_edition_id', coalesce(bl.external_edition_id, bv.external_edition_id),
        'occurred_at', ev.occurred_at,
        'local_date', ev.local_date,
        'timezone', ev.event_timezone,
        'unit', case ev.unidade
          when 'paginas' then 'pages'
          when 'capitulos' then 'chapters'
          when 'percentual' then 'percent'
          when 'segundos' then 'seconds'
          when 'minutos' then 'seconds'
          else 'pages'
        end,
        'position', case when ev.unidade = 'minutos' then ev.valor_atual * 60 else ev.valor_atual end,
        'previous_position', case
          when ev.valor_anterior is null then null
          when ev.unidade = 'minutos' then ev.valor_anterior * 60
          else ev.valor_anterior
        end,
        'delta', case when ev.unidade = 'minutos' then ev.delta * 60 else ev.delta end,
        'total', case
          when ev.total_na_epoca is null then null
          when ev.unidade = 'minutos' then ev.total_na_epoca * 60
          else ev.total_na_epoca
        end,
        'duration_seconds', ev.duration_seconds,
        'revision', ev.revision,
        'updated_at', ev.updated_at,
        'deleted_at', coalesce(ev.deleted_at, bl.deleted_at, bi.deleted_at)
      ) as payload
    from public.biblioteca_progresso_eventos ev
    join public.biblioteca_leituras bl on bl.id = ev.leitura_id
    join public.biblioteca_items bi on bi.id = ev.item_id
    left join public.biblioteca_vinculos_externos bv
      on bv.item_id = ev.item_id and bv.provider = 'folbit' and bv.unlinked_at is null
    cross join safe_watermark sw
    where ev.user_id = p_user_id
      and bi.tipo in ('livro', 'quadrinho', 'manga')
      and (not p_linked_only or bv.external_work_id is not null)
      and ev.commit_txid < sw.xmin_safe
      and (
        p_after_txid is null
        or (ev.commit_txid, ev.sync_seq) > (p_after_txid, p_after_seq)
      )
  )
  select *
    from (
      select * from ciclos
      union all
      select * from eventos
    ) combined
   order by commit_txid asc, sync_seq asc
   limit greatest(1, least(coalesce(p_limit, 100), 100));
$$;

-- Função privada: listagem direta paginada de ciclos (/v1/reading/cycles)
create or replace function integracoes_privado.list_reading_cycles(
  p_user_id uuid,
  p_folbit_work_id text default null,
  p_folbit_edition_id text default null,
  p_status text default null,
  p_linked_only boolean default true,
  p_include_deleted boolean default false,
  p_after_txid xid8 default null,
  p_after_seq bigint default null,
  p_limit integer default 50
)
returns table (
  commit_txid xid8,
  sync_seq bigint,
  payload jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  with safe_watermark as (
    select pg_snapshot_xmin(pg_current_snapshot()) as xmin_safe
  )
  select
    bl.commit_txid,
    bl.sync_seq,
    jsonb_build_object(
      'schema_version', '1.0',
      'reading_id', bl.id,
      'criaki_item_id', bl.item_id,
      'item_type', bi.tipo,
      'folbit_work_id', bv.external_work_id,
      'folbit_edition_id', coalesce(bl.external_edition_id, bv.external_edition_id),
      'cycle_number', bl.cycle_number,
      'is_reread', bl.is_reread,
      'status', case bl.status
        when 'Quero ler' then 'not_started'
        when 'Lendo' then 'in_progress'
        when 'Pausado' then 'in_progress'
        when 'Lido' then 'completed'
        when 'Abandonado' then 'abandoned'
      end,
      'substatus', case when bl.status = 'Pausado' then 'paused' else null end,
      'reading_format', bl.reading_format,
      'started_on', bl.started_on,
      'finished_on', bl.finished_on,
      'abandoned_on', bl.abandoned_on,
      'timezone', bl.timezone,
      'progress', jsonb_build_object(
        'unit', bl.progress_unit,
        'current', bl.progress_current,
        'total', bl.progress_total,
        'percent', bl.progress_percent
      ),
      'rating', jsonb_build_object(
        'rating_schema_version', bl.rating_schema_version,
        'rating_scale_max', bl.rating_scale_max,
        'rating_method', bl.rating_method,
        'rating_criteria', bl.rating_criteria,
        'rating_mean', bl.rating_mean,
        'rating_legacy', bl.rating_legacy,
        'rating_updated_at', bl.rating_updated_at
      ),
      'unlinked_book_ref', case
        when bv.external_work_id is null then jsonb_build_object(
          'item_type', bi.tipo,
          'title', bi.titulo,
          'authors', case when nullif(btrim(bi.autor_diretor), '') is not null then jsonb_build_array(btrim(bi.autor_diretor)) else '[]'::jsonb end,
          'isbn', bi.isbn,
          'publisher', bi.editora,
          'publication_year', case when bi.ano_publicacao ~ '^[0-9]{4}$' then bi.ano_publicacao::integer else null end,
          'language', bi.idioma,
          'pages', case when bl.progress_unit = 'pages' and bi.total_paginas > 0 then bi.total_paginas else null end,
          'series_name', coalesce(bi.serie_colecao, bi.nome_da_serie),
          'volume', bi.volume_serie
        )
        else null
      end,
      'revision', bl.revision,
      'updated_at', bl.updated_at,
      'deleted_at', coalesce(bl.deleted_at, bi.deleted_at)
    ) as payload
  from public.biblioteca_leituras bl
  join public.biblioteca_items bi on bi.id = bl.item_id
  left join public.biblioteca_vinculos_externos bv
    on bv.item_id = bl.item_id and bv.provider = 'folbit' and bv.unlinked_at is null
  cross join safe_watermark sw
  where bl.user_id = p_user_id
    and bi.tipo in ('livro', 'quadrinho', 'manga')
    and (not p_linked_only or bv.external_work_id is not null)
    and (p_include_deleted or (bl.deleted_at is null and bi.deleted_at is null))
    and (p_folbit_work_id is null or bv.external_work_id = p_folbit_work_id)
    and (p_folbit_edition_id is null or coalesce(bl.external_edition_id, bv.external_edition_id) = p_folbit_edition_id)
    and (
      p_status is null
      or (p_status = 'not_started' and bl.status = 'Quero ler')
      or (p_status = 'in_progress' and bl.status in ('Lendo', 'Pausado'))
      or (p_status = 'completed' and bl.status = 'Lido')
      or (p_status = 'abandoned' and bl.status = 'Abandonado')
    )
    and bl.commit_txid < sw.xmin_safe
    and (
      p_after_txid is null
      or (bl.commit_txid, bl.sync_seq) > (p_after_txid, p_after_seq)
    )
  order by bl.commit_txid asc, bl.sync_seq asc
  limit greatest(1, least(coalesce(p_limit, 50), 100));
$$;

-- Função privada: listagem direta paginada de eventos (/v1/reading/events)
create or replace function integracoes_privado.list_progress_events(
  p_user_id uuid,
  p_reading_id uuid default null,
  p_from_date date default null,
  p_to_date date default null,
  p_linked_only boolean default true,
  p_include_deleted boolean default false,
  p_after_txid xid8 default null,
  p_after_seq bigint default null,
  p_limit integer default 50
)
returns table (
  commit_txid xid8,
  sync_seq bigint,
  payload jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  with safe_watermark as (
    select pg_snapshot_xmin(pg_current_snapshot()) as xmin_safe
  )
  select
    ev.commit_txid,
    ev.sync_seq,
    jsonb_build_object(
      'schema_version', '1.0',
      'event_id', ev.id,
      'reading_id', ev.leitura_id,
      'criaki_item_id', ev.item_id,
      'item_type', bi.tipo,
      'folbit_work_id', bv.external_work_id,
      'folbit_edition_id', coalesce(bl.external_edition_id, bv.external_edition_id),
      'occurred_at', ev.occurred_at,
      'local_date', ev.local_date,
      'timezone', ev.event_timezone,
      'unit', case ev.unidade
        when 'paginas' then 'pages'
        when 'capitulos' then 'chapters'
        when 'percentual' then 'percent'
        when 'segundos' then 'seconds'
        when 'minutos' then 'seconds'
        else 'pages'
      end,
      'position', case when ev.unidade = 'minutos' then ev.valor_atual * 60 else ev.valor_atual end,
      'previous_position', case
        when ev.valor_anterior is null then null
        when ev.unidade = 'minutos' then ev.valor_anterior * 60
        else ev.valor_anterior
      end,
      'delta', case when ev.unidade = 'minutos' then ev.delta * 60 else ev.delta end,
      'total', case
        when ev.total_na_epoca is null then null
        when ev.unidade = 'minutos' then ev.total_na_epoca * 60
        else ev.total_na_epoca
      end,
      'duration_seconds', ev.duration_seconds,
      'revision', ev.revision,
      'updated_at', ev.updated_at,
      'deleted_at', coalesce(ev.deleted_at, bl.deleted_at, bi.deleted_at)
    ) as payload
  from public.biblioteca_progresso_eventos ev
  join public.biblioteca_leituras bl on bl.id = ev.leitura_id
  join public.biblioteca_items bi on bi.id = ev.item_id
  left join public.biblioteca_vinculos_externos bv
    on bv.item_id = ev.item_id and bv.provider = 'folbit' and bv.unlinked_at is null
  cross join safe_watermark sw
  where ev.user_id = p_user_id
    and bi.tipo in ('livro', 'quadrinho', 'manga')
    and (not p_linked_only or bv.external_work_id is not null)
    and (p_include_deleted or (ev.deleted_at is null and bl.deleted_at is null and bi.deleted_at is null))
    and (p_reading_id is null or ev.leitura_id = p_reading_id)
    and (p_from_date is null or ev.local_date >= p_from_date)
    and (p_to_date is null or ev.local_date <= p_to_date)
    and ev.commit_txid < sw.xmin_safe
    and (
      p_after_txid is null
      or (ev.commit_txid, ev.sync_seq) > (p_after_txid, p_after_seq)
    )
  order by ev.commit_txid asc, ev.sync_seq asc
  limit greatest(1, least(coalesce(p_limit, 50), 100));
$$;

revoke all on all functions in schema integracoes_privado from public, anon, authenticated;

notify pgrst, 'reload schema';
