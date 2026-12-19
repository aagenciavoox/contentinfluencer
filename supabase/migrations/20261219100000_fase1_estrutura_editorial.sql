-- Fase 1: Estrutura editorial — série com situação pausada independente do modo de participação,
-- faixas mín/máx de frequência (series e serie_meta), âncora na quinzena e post-it fixado + FKs seguras.
-- Idempotente e não destrutiva.

-- ---------------------------------------------------------------------------
-- 1. series.status ('ativa', 'pausada', 'arquivada') e estado_editorial ('recorrente')
-- ---------------------------------------------------------------------------
alter table public.series
  drop constraint if exists series_status_valido;

alter table public.series
  add constraint series_status_valido
  check (status in ('ativa', 'pausada', 'arquivada'));

alter table public.series
  drop constraint if exists series_estado_editorial_valido;

alter table public.series
  add constraint series_estado_editorial_valido
  check (estado_editorial in (
    'fixa', 'recorrente', 'alternada', 'em-temporada', 'sob-demanda', 'experimental', 'pausada', 'encerrada'
  ));

-- Atualiza o trigger de coerência:
-- - status = 'arquivada' => ativa = false; status in ('ativa', 'pausada') => ativa = true (pausada aceita ideias novas).
-- - estado_editorial preserva o modo de participação de forma independente.
-- - Atualizar status explicitamente para 'pausada' ou 'arquivada' NÃO sobrescreve estado_editorial.
-- - Atualizar estado_editorial para os legados 'pausada'/'encerrada' sincroniza status.
create or replace function public.series_status_coerente()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.estado_editorial is null then
      new.estado_editorial := 'fixa';
    end if;

    if new.status is null then
      new.status := case
        when new.estado_editorial = 'pausada' then 'pausada'
        when new.estado_editorial = 'encerrada' then 'arquivada'
        when new.ativa is false then 'arquivada'
        else 'ativa'
      end;
    elsif new.status = 'rascunho' then
      new.status := 'ativa';
      if new.estado_editorial = 'fixa' then
        new.estado_editorial := 'experimental';
      end if;
    elsif new.status = 'ativa' then
      if new.estado_editorial = 'pausada' then
        new.status := 'pausada';
      elsif new.estado_editorial = 'encerrada' then
        new.status := 'arquivada';
      elsif new.ativa is false then
        new.status := 'arquivada';
      end if;
    end if;
  elsif new.status is distinct from old.status then
    -- Status alterado explicitamente: preserva estado_editorial sem sobrescrever.
    if new.status = 'rascunho' then
      new.status := 'ativa';
    end if;
  elsif new.estado_editorial is distinct from old.estado_editorial then
    if new.estado_editorial = 'pausada' then
      new.status := 'pausada';
    elsif new.estado_editorial = 'encerrada' then
      new.status := 'arquivada';
    elsif old.estado_editorial in ('pausada', 'encerrada') then
      new.status := 'ativa';
    end if;
  elsif new.ativa is distinct from old.ativa then
    new.status := case when new.ativa is false then 'arquivada' else 'ativa' end;
  end if;

  new.ativa := new.status in ('ativa', 'pausada');
  return new;
end;
$$;

drop trigger if exists series_status_coerente on public.series;

create trigger series_status_coerente
  before insert or update on public.series
  for each row execute function public.series_status_coerente();

comment on column public.series.status is
  'Situação da série: ativa | pausada | arquivada. ativa = (status in (''ativa'', ''pausada'')). Independente de estado_editorial.';
comment on column public.series.estado_editorial is
  'Modo de participação (fixa | recorrente | alternada | sob-demanda) e legados (em-temporada | experimental | pausada | encerrada).';

-- ---------------------------------------------------------------------------
-- 2. Faixa de frequência (mínimo / meta / máximo) em series e serie_meta
-- ---------------------------------------------------------------------------
alter table public.series
  add column if not exists frequencia_minimo smallint,
  add column if not exists frequencia_maximo smallint;

alter table public.series
  drop constraint if exists series_frequencia_minimo_check;
alter table public.series
  add constraint series_frequencia_minimo_check
  check (frequencia_minimo is null or frequencia_minimo >= 1);

alter table public.series
  drop constraint if exists series_frequencia_maximo_check;
alter table public.series
  add constraint series_frequencia_maximo_check
  check (frequencia_maximo is null or frequencia_maximo >= 1);

alter table public.series
  drop constraint if exists series_frequencia_faixa_check;
alter table public.series
  add constraint series_frequencia_faixa_check
  check (
    (frequencia_minimo is null or frequencia_maximo is null or frequencia_minimo <= frequencia_maximo)
    and (frequencia_minimo is null or frequencia_vezes is null or frequencia_minimo <= frequencia_vezes)
    and (frequencia_maximo is null or frequencia_vezes is null or frequencia_vezes <= frequencia_maximo)
  );

comment on column public.series.frequencia_minimo is 'Mínimo desejado de episódios no período (opcional, >= 1).';
comment on column public.series.frequencia_maximo is 'Máximo desejado de episódios no período (opcional, >= 1).';

alter table public.serie_meta
  add column if not exists minimo smallint,
  add column if not exists maximo smallint;

alter table public.serie_meta
  alter column vezes drop not null;

alter table public.serie_meta
  drop constraint if exists serie_meta_minimo_check;
alter table public.serie_meta
  add constraint serie_meta_minimo_check
  check (minimo is null or minimo >= 1);

alter table public.serie_meta
  drop constraint if exists serie_meta_maximo_check;
alter table public.serie_meta
  add constraint serie_meta_maximo_check
  check (maximo is null or maximo >= 1);

alter table public.serie_meta
  drop constraint if exists serie_meta_algum_alvo_check;
alter table public.serie_meta
  add constraint serie_meta_algum_alvo_check
  check (minimo is not null or vezes is not null or maximo is not null);

alter table public.serie_meta
  drop constraint if exists serie_meta_faixa_check;
alter table public.serie_meta
  add constraint serie_meta_faixa_check
  check (
    (minimo is null or maximo is null or minimo <= maximo)
    and (minimo is null or vezes is null or minimo <= vezes)
    and (maximo is null or vezes is null or vezes <= maximo)
  );

alter table public.serie_meta
  drop constraint if exists serie_meta_ancora;
alter table public.serie_meta
  add constraint serie_meta_ancora
  check (unidade <> 'quinzena' or a_partir_de is not null or ancora is not null);

comment on column public.serie_meta.minimo is 'Mínimo opcional no escopo (>= 1).';
comment on column public.serie_meta.maximo is 'Máximo opcional no escopo (>= 1).';

-- ---------------------------------------------------------------------------
-- 3. planejamento_postits: fixado + FKs NOT VALID seguras para series e pilares
-- ---------------------------------------------------------------------------
alter table public.planejamento_postits
  add column if not exists fixado boolean not null default false;

comment on column public.planejamento_postits.fixado is
  'Post-it fixado no topo/destaque do planejamento.';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'planejamento_postits_serie_id_fkey'
      and conrelid = 'public.planejamento_postits'::regclass
  ) then
    alter table public.planejamento_postits
      add constraint planejamento_postits_serie_id_fkey
      foreign key (serie_id) references public.series (id) on delete set null
      not valid;
  end if;
end $$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'planejamento_postits_pilar_id_fkey'
      and conrelid = 'public.planejamento_postits'::regclass
  ) then
    alter table public.planejamento_postits
      add constraint planejamento_postits_pilar_id_fkey
      foreign key (pilar_id) references public.pilares (id) on delete set null
      not valid;
  end if;
end $$;

notify pgrst, 'reload schema';
