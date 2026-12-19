-- Estado editorial da série: separa a existência da série da obrigação de publicá-la.
-- Idempotente: pode rodar mais de uma vez no SQL Editor.
--
-- fixa          participa da grade com meta própria
-- alternada     divide uma meta com as outras séries alternadas do mesmo grupo (rodízio)
-- em-temporada  tem meta só entre estado_inicio e estado_fim
-- sob-demanda   entra quando houver oportunidade (sem cobrança)
-- experimental  em teste (sem cobrança; substitui o antigo status 'rascunho')
-- pausada       preserva histórico e ideias; retomar_em só avisa
-- encerrada     acervo, sem pendências
--
-- `status` e `ativa` ficam por compatibilidade (app e MCP antigos) e passam a seguir o estado:
-- pausada/encerrada = 'arquivada' (ativa = false); os outros = 'ativa'.

alter table public.series
  add column if not exists estado_editorial text,
  add column if not exists estado_inicio date,
  add column if not exists estado_fim date,
  add column if not exists retomar_em date;

update public.series
  set estado_editorial = case
    when status = 'rascunho' then 'experimental'
    when status = 'arquivada' or ativa is false then 'encerrada'
    else 'fixa'
  end
  where estado_editorial is null;

alter table public.series
  alter column estado_editorial set default 'fixa';

alter table public.series
  alter column estado_editorial set not null;

alter table public.series
  drop constraint if exists series_estado_editorial_valido;

alter table public.series
  add constraint series_estado_editorial_valido
  check (estado_editorial in ('fixa', 'alternada', 'em-temporada', 'sob-demanda', 'experimental', 'pausada', 'encerrada'));

alter table public.series
  drop constraint if exists series_estado_periodo_valido;

alter table public.series
  add constraint series_estado_periodo_valido
  check (estado_inicio is null or estado_fim is null or estado_inicio <= estado_fim);

-- Rascunho deixa de existir na série: vira experimental.
update public.series
  set status = 'ativa'
  where status = 'rascunho';

alter table public.series
  drop constraint if exists series_status_valido;

alter table public.series
  add constraint series_status_valido
  check (status in ('ativa', 'arquivada'));

-- Quem grava só `status`/`ativa` (versões antigas) continua coerente; o estado manda no resto.
create or replace function public.series_status_coerente()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- O default 'fixa' já vem preenchido aqui: versões antigas só mandam status/ativa.
    if new.estado_editorial is null or new.estado_editorial = 'fixa' then
      new.estado_editorial := case
        when new.status = 'rascunho' then 'experimental'
        when new.status = 'arquivada' or new.ativa is false then 'pausada'
        else 'fixa'
      end;
    end if;
  elsif new.estado_editorial is distinct from old.estado_editorial then
    null;
  elsif new.status is distinct from old.status then
    new.estado_editorial := case
      when new.status = 'rascunho' then 'experimental'
      when new.status = 'arquivada' then 'pausada'
      when old.estado_editorial in ('pausada', 'encerrada') then 'fixa'
      else old.estado_editorial
    end;
  elsif new.ativa is distinct from old.ativa then
    new.estado_editorial := case
      when new.ativa is false then 'pausada'
      when old.estado_editorial in ('pausada', 'encerrada') then 'fixa'
      else old.estado_editorial
    end;
  end if;
  new.status := case when new.estado_editorial in ('pausada', 'encerrada') then 'arquivada' else 'ativa' end;
  new.ativa := new.status = 'ativa';
  return new;
end;
$$;

drop trigger if exists series_status_coerente on public.series;

create trigger series_status_coerente
  before insert or update on public.series
  for each row execute function public.series_status_coerente();

comment on column public.series.estado_editorial is
  'fixa | alternada | em-temporada | sob-demanda | experimental | pausada | encerrada. Só fixa, alternada e em-temporada (no período) geram pendência.';
comment on column public.series.estado_inicio is 'Início do período de uma série em temporada.';
comment on column public.series.estado_fim is 'Fim do período de uma série em temporada.';
comment on column public.series.retomar_em is 'Série pausada: dia para lembrar de retomar. Não reativa sozinha.';
comment on column public.series.status is
  'Compatibilidade: segue estado_editorial (pausada/encerrada = arquivada; os outros = ativa). ativa = (status = ''ativa'').';

notify pgrst, 'reload schema';
