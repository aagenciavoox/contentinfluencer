-- ============================================================================
-- PROPOSTA 03: Ciclos de leitura / releitura + Avaliação literária de 6 critérios
-- NÃO APLICAR EM PRODUÇÃO SEM APROVAÇÃO E TESTES EM AMBIENTE ISOLADO.
-- ============================================================================
-- Princípios:
-- 1. Um ciclo independente por leitura/releitura sem duplicar `biblioteca_items`.
-- 2. Avaliação preserva os 6 critérios (0..5 em passos de 0,5) com `0` distinto de `NULL`,
--    `rating_mean` exata sobre os critérios preenchidos e `rating_legacy` preservado.
-- 3. Backfill aditivo do Ciclo 1 sem inventar datas, formatos ou releituras.
-- 4. Projeção automática do ciclo ativo sobre `biblioteca_items` para manter
--    desktop, mobile, analytics, projetos e MCP 100% compatíveis.

create sequence if not exists public.biblioteca_sync_seq as bigint start with 1 increment by 1;

-- 1) Validação e cálculo da média dos 6 critérios literários (sem arredondar para inteiro)
create or replace function public.normalizar_rating_criteria(raw jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  chaves text[] := array['personagens', 'escrita', 'cenario', 'divertimento', 'envolvimento', 'plot'];
  chave text;
  val_text text;
  val_num numeric;
  resultado jsonb := '{}'::jsonb;
begin
  foreach chave in array chaves loop
    if raw is null or jsonb_typeof(raw) <> 'object' or not (raw ? chave) or raw -> chave = 'null'::jsonb then
      resultado := resultado || jsonb_build_object(chave, null);
    else
      val_text := raw ->> chave;
      val_num := val_text::numeric;
      if val_num < 0 or val_num > 5 or mod(val_num * 2, 1) <> 0 then
        raise exception 'Nota inválida para critério %: % (use 0..5 em passos de 0.5)', chave, val_num;
      end if;
      resultado := resultado || jsonb_build_object(chave, val_num);
    end if;
  end loop;
  return resultado;
end;
$$;

create or replace function public.calcular_media_rating_criteria(criteria jsonb)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare
  chaves text[] := array['personagens', 'escrita', 'cenario', 'divertimento', 'envolvimento', 'plot'];
  chave text;
  soma numeric := 0;
  contagem integer := 0;
  val_num numeric;
begin
  if criteria is null or jsonb_typeof(criteria) <> 'object' then
    return null;
  end if;
  foreach chave in array chaves loop
    if (criteria ? chave) and criteria -> chave <> 'null'::jsonb then
      val_num := (criteria ->> chave)::numeric;
      soma := soma + val_num;
      contagem := contagem + 1;
    end if;
  end loop;
  if contagem = 0 then
    return null;
  end if;
  -- Mantém precisão decimal exata (até 4 casas), nunca arredondando para inteiro
  return round(soma / contagem, 4);
end;
$$;

-- 2) Tabela de ciclos de leitura / releitura
create table if not exists public.biblioteca_leituras (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  item_id text not null references public.biblioteca_items (id) on delete cascade,
  cycle_number integer not null default 1 check (cycle_number >= 1),
  is_reread boolean generated always as (cycle_number > 1) stored,
  -- Edição específica lida neste ciclo (permite releitura em outro formato/edição do Folbit)
  external_edition_id text,
  status text not null default 'Quero ler' check (
    status in ('Quero ler', 'Lendo', 'Pausado', 'Lido', 'Abandonado')
  ),
  reading_format text check (
    reading_format is null or reading_format in ('physical', 'ebook', 'audiobook')
  ),
  -- Datas civis reais (sem deslocamento de fuso UTC) + timezone IANA do leitor
  started_on date,
  finished_on date,
  abandoned_on date,
  timezone text not null default 'America/Sao_Paulo',
  -- Unidade canônica do ciclo (audiobook usa 'seconds')
  progress_unit text not null default 'pages' check (
    progress_unit in ('pages', 'chapters', 'percent', 'seconds')
  ),
  progress_current numeric check (progress_current is null or progress_current >= 0),
  progress_total numeric check (progress_total is null or progress_total > 0),
  progress_percent smallint check (
    progress_percent is null or (progress_percent >= 0 and progress_percent <= 100)
  ),
  -- Avaliação literária por ciclo (6 critérios preservados integralmente)
  rating_schema_version text not null default '1.0',
  rating_scale_max smallint not null default 5 check (rating_scale_max = 5),
  rating_method text not null default 'none' check (rating_method in ('criteria', 'direct', 'none')),
  rating_criteria jsonb not null default '{"personagens":null,"escrita":null,"cenario":null,"divertimento":null,"envolvimento":null,"plot":null}'::jsonb,
  rating_mean numeric(5, 4) check (rating_mean is null or (rating_mean >= 0 and rating_mean <= 5)),
  rating_legacy smallint check (rating_legacy is null or (rating_legacy >= 0 and rating_legacy <= 5)),
  rating_updated_at timestamptz,
  -- Controle de revisão e sincronização incremental resistente a commits concorrentes
  revision integer not null default 1 check (revision >= 1),
  commit_txid xid8 not null default pg_current_xact_id(),
  sync_seq bigint not null default nextval('public.biblioteca_sync_seq'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint biblioteca_leituras_rating_consistency_check check (
    (rating_method = 'none' and rating_mean is null and rating_legacy is null)
    or (rating_method = 'direct' and rating_legacy is not null and rating_mean is null)
    or (rating_method = 'criteria' and rating_mean is not null)
  )
);

create unique index if not exists biblioteca_leituras_item_cycle_active_uidx
  on public.biblioteca_leituras (item_id, cycle_number)
  where deleted_at is null;

create index if not exists biblioteca_leituras_user_item_idx
  on public.biblioteca_leituras (user_id, item_id);

create index if not exists biblioteca_leituras_sync_idx
  on public.biblioteca_leituras (user_id, commit_txid, sync_seq);

alter table public.biblioteca_leituras enable row level security;

drop policy if exists "biblioteca_leituras_select_own" on public.biblioteca_leituras;
create policy "biblioteca_leituras_select_own"
  on public.biblioteca_leituras
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "biblioteca_leituras_insert_own" on public.biblioteca_leituras;
create policy "biblioteca_leituras_insert_own"
  on public.biblioteca_leituras
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "biblioteca_leituras_update_own" on public.biblioteca_leituras;
create policy "biblioteca_leituras_update_own"
  on public.biblioteca_leituras
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "biblioteca_leituras_delete_own" on public.biblioteca_leituras;
create policy "biblioteca_leituras_delete_own"
  on public.biblioteca_leituras
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- 3) Trigger de integridade de avaliação + incremento de revisão/sync_seq
create or replace function public.biblioteca_leituras_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  normalized jsonb;
  computed_mean numeric;
begin
  normalized := public.normalizar_rating_criteria(new.rating_criteria);
  computed_mean := public.calcular_media_rating_criteria(normalized);
  new.rating_criteria := normalized;

  if computed_mean is not null then
    new.rating_method := 'criteria';
    new.rating_mean := computed_mean;
    -- Mantém rating_legacy coerente quando não explicitado, preservando zero se média = 0
    if new.rating_legacy is null then
      new.rating_legacy := least(5, greatest(0, round(computed_mean)::smallint));
    end if;
  elsif new.rating_legacy is not null then
    new.rating_method := 'direct';
    new.rating_mean := null;
  else
    new.rating_method := 'none';
    new.rating_mean := null;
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

drop trigger if exists trg_biblioteca_leituras_before_write on public.biblioteca_leituras;
create trigger trg_biblioteca_leituras_before_write
  before insert or update on public.biblioteca_leituras
  for each row
  execute function public.biblioteca_leituras_before_write();

-- 4) Backfill idempotente e não destrutivo do Ciclo 1 para itens bibliográficos legados.
--    Não inventa datas ausentes, não inventa formato lido e não inventa releituras.
insert into public.biblioteca_leituras (
  user_id,
  item_id,
  cycle_number,
  status,
  reading_format,
  started_on,
  finished_on,
  abandoned_on,
  timezone,
  progress_unit,
  progress_current,
  progress_total,
  progress_percent,
  rating_method,
  rating_criteria,
  rating_mean,
  rating_legacy,
  rating_updated_at,
  created_at,
  updated_at,
  deleted_at
)
select
  bi.user_id,
  bi.id,
  1 as cycle_number,
  case
    when bi.status in ('Quero ler', 'Quero consumir') then 'Quero ler'
    when bi.status in ('Lendo', 'Consumindo') then 'Lendo'
    when bi.status = 'Pausado' then 'Pausado'
    when bi.status in ('Lido', 'Concluído') then 'Lido'
    when bi.status = 'Abandonado' then 'Abandonado'
    else 'Quero ler'
  end as status,
  bi.formato_leitura_padrao,
  case when bi.data_inicio is not null then (bi.data_inicio at time zone 'UTC')::date else null end,
  case when bi.data_fim is not null then (bi.data_fim at time zone 'UTC')::date else null end,
  null as abandoned_on,
  'America/Sao_Paulo' as timezone,
  case
    when bi.unidade_progresso = 'capitulos' or (bi.unidade_progresso is null and bi.tipo = 'manga') then 'chapters'
    when bi.unidade_progresso = 'minutos' then 'seconds'
    when (bi.total_paginas is null or bi.total_paginas <= 0) and bi.percentual_lido is not null then 'percent'
    else 'pages'
  end as progress_unit,
  case
    when bi.unidade_progresso = 'minutos' and bi.paginas_lidas is not null then bi.paginas_lidas * 60
    when (bi.total_paginas is null or bi.total_paginas <= 0) and bi.percentual_lido is not null then bi.percentual_lido
    else bi.paginas_lidas
  end as progress_current,
  case
    when bi.unidade_progresso = 'minutos' and bi.total_paginas is not null then bi.total_paginas * 60
    when (bi.total_paginas is null or bi.total_paginas <= 0) and bi.percentual_lido is not null then 100
    else bi.total_paginas
  end as progress_total,
  bi.percentual_lido,
  case
    when public.calcular_media_rating_criteria(public.normalizar_rating_criteria(bi.avaliacao_criterios)) is not null then 'criteria'
    when bi.avaliacao is not null then 'direct'
    else 'none'
  end as rating_method,
  public.normalizar_rating_criteria(bi.avaliacao_criterios),
  public.calcular_media_rating_criteria(public.normalizar_rating_criteria(bi.avaliacao_criterios)),
  bi.avaliacao::smallint,
  case
    when bi.avaliacao_criterios is not null or bi.avaliacao is not null then bi.updated_at
    else null
  end as rating_updated_at,
  bi.created_at,
  bi.updated_at,
  bi.deleted_at
from public.biblioteca_items bi
where bi.tipo in ('livro', 'quadrinho', 'manga')
  and not exists (
    select 1 from public.biblioteca_leituras bl
    where bl.item_id = bi.id and bl.cycle_number = 1
  );

-- 5) Projeção do ciclo ativo de volta para `biblioteca_items` (retrocompatibilidade)
--    Mantém telas atuais, library-analytics, projetos e MCP operando sobre o ciclo mais recente.
create or replace function public.projetar_ciclo_ativo_em_biblioteca_items()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  ativo public.biblioteca_leituras;
  criterios_nao_nulos jsonb;
begin
  select *
    into ativo
    from public.biblioteca_leituras
   where item_id = new.item_id
     and deleted_at is null
   order by cycle_number desc
   limit 1;

  if not found then
    return new;
  end if;

  -- Recompõe objeto compacto de critérios somente com valores preenchidos (compatível com lerAvaliacaoCriterios)
  select coalesce(jsonb_object_agg(k, v), null)
    into criterios_nao_nulos
    from jsonb_each(ativo.rating_criteria) as e(k, v)
   where v <> 'null'::jsonb;

  update public.biblioteca_items
     set status = ativo.status,
         formato_leitura_padrao = ativo.reading_format,
         data_inicio = case when ativo.started_on is not null then (ativo.started_on::text || 'T00:00:00Z')::timestamptz else null end,
         data_fim = case when ativo.finished_on is not null then (ativo.finished_on::text || 'T00:00:00Z')::timestamptz else null end,
         avaliacao = ativo.rating_legacy,
         avaliacao_criterios = criterios_nao_nulos,
         paginas_lidas = case
           when ativo.progress_unit = 'percent' then paginas_lidas
           when ativo.progress_unit = 'seconds' and ativo.progress_current is not null then round(ativo.progress_current / 60.0)::integer
           else ativo.progress_current::integer
         end,
         total_paginas = case
           when ativo.progress_unit = 'percent' then total_paginas
           when ativo.progress_unit = 'seconds' and ativo.progress_total is not null then round(ativo.progress_total / 60.0)::integer
           else ativo.progress_total::integer
         end,
         percentual_lido = ativo.progress_percent,
         unidade_progresso = case
           when ativo.progress_unit = 'chapters' then 'capitulos'
           when ativo.progress_unit = 'seconds' then 'minutos'
           else 'paginas'
         end,
         updated_at = now()
   where id = new.item_id
     and user_id = new.user_id;

  return new;
end;
$$;

drop trigger if exists trg_projetar_ciclo_ativo on public.biblioteca_leituras;
create trigger trg_projetar_ciclo_ativo
  after insert or update on public.biblioteca_leituras
  for each row
  execute function public.projetar_ciclo_ativo_em_biblioteca_items();
