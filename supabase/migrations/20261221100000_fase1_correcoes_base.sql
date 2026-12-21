-- Fase 1 — Correções de base:
-- 1. planejamento_postits.origem (proteção de decisões manuais na reorganização)
-- 2. series.fluxo_producao_padrao e contents.fluxo_producao (fluxo simplificado de produção)
-- 3. RPC transacional public.converter_tipo_serie (conversão segura série <-> quadro <-> família com snapshot e log)

-- ---------------------------------------------------------------------------
-- 1. Origem do post-it no planejamento
-- ---------------------------------------------------------------------------
alter table public.planejamento_postits
  add column if not exists origem text not null default 'manual';

alter table public.planejamento_postits
  drop constraint if exists planejamento_postits_origem_check;

alter table public.planejamento_postits
  add constraint planejamento_postits_origem_check
  check (origem in ('manual', 'sugestao', 'compromisso'));

comment on column public.planejamento_postits.origem is
  'Origem da decisão na grade: manual (protegida por padrão), sugestao (automática) ou compromisso (vaga fixa).';

-- ---------------------------------------------------------------------------
-- 2. Fluxo simplificado de produção (padrão na série/quadro e override no conteúdo)
-- ---------------------------------------------------------------------------
alter table public.series
  add column if not exists fluxo_producao_padrao text not null default 'completo';

alter table public.series
  drop constraint if exists series_fluxo_producao_padrao_check;

alter table public.series
  add constraint series_fluxo_producao_padrao_check
  check (fluxo_producao_padrao in ('completo', 'simplificado'));

alter table public.contents
  add column if not exists fluxo_producao text;

alter table public.contents
  drop constraint if exists contents_fluxo_producao_check;

alter table public.contents
  add constraint contents_fluxo_producao_check
  check (fluxo_producao is null or fluxo_producao in ('completo', 'simplificado'));

comment on column public.series.fluxo_producao_padrao is
  'Fluxo padrão dos episódios: completo (exige roteiro) ou simplificado (título/tópicos/anotações).';

comment on column public.contents.fluxo_producao is
  'Override do fluxo de produção no conteúdo (NULL herda da série/quadro).';

-- ---------------------------------------------------------------------------
-- 3. RPC transacional: public.converter_tipo_serie
-- ---------------------------------------------------------------------------
create or replace function public.converter_tipo_serie(
  p_serie_id text,
  p_novo_tipo text,
  p_novo_parent_id text default null,
  p_destino_filhos text default 'bloquear',
  p_origem text default 'app'
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_serie record;
  v_pai record;
  v_filhos_count integer := 0;
  v_temporadas_count integer := 0;
  v_conteudos_count integer := 0;
  v_filhos_snapshot jsonb := '[]'::jsonb;
  v_snapshot jsonb;
  v_log_id uuid;
  v_origem text := case when p_origem in ('app', 'mcp') then p_origem else 'app' end;
  v_destino text := coalesce(nullif(btrim(p_destino_filhos), ''), 'bloquear');
begin
  if v_uid is null then
    raise exception 'usuário não autenticado';
  end if;

  if p_novo_tipo not in ('familia', 'serie', 'quadro') then
    raise exception 'tipo de agrupamento inválido: %', p_novo_tipo;
  end if;

  if v_destino not in ('bloquear', 'mover_para_pai', 'promover_series') then
    raise exception 'destino de filhos inválido: %', v_destino;
  end if;

  select id, name, tipo_agrupamento, parent_id, frequencia_vezes, frequencia_minimo,
         frequencia_maximo, frequencia_unidade, frequencia_a_partir_de, frequencia_recomendada
    into v_serie
  from public.series
  where id = p_serie_id
    and user_id = v_uid;

  if not found then
    raise exception 'série/agrupamento não encontrado';
  end if;

  -- Validação do novo pai
  if p_novo_tipo = 'familia' and p_novo_parent_id is not null then
    raise exception 'uma família não pode ficar dentro de outro agrupamento';
  end if;

  if p_novo_tipo = 'quadro' and p_novo_parent_id is null then
    raise exception 'um quadro precisa de uma série pai';
  end if;

  if p_novo_parent_id is not null then
    if p_novo_parent_id = p_serie_id then
      raise exception 'um agrupamento não pode ficar dentro de si mesmo';
    end if;

    select id, name, tipo_agrupamento, parent_id
      into v_pai
    from public.series
    where id = p_novo_parent_id
      and user_id = v_uid;

    if not found then
      raise exception 'agrupamento pai não encontrado';
    end if;

    if p_novo_tipo = 'serie' and coalesce(v_pai.tipo_agrupamento, 'serie') <> 'familia' then
      raise exception 'uma série só pode ficar dentro de uma família';
    end if;

    if p_novo_tipo = 'quadro' and coalesce(v_pai.tipo_agrupamento, 'serie') <> 'serie' then
      raise exception 'um quadro só pode ficar dentro de uma série';
    end if;
  end if;

  -- Contagens preservadas
  select count(*) into v_conteudos_count
  from public.contents
  where series_id = p_serie_id and user_id = v_uid;

  select count(*) into v_temporadas_count
  from public.temporadas
  where serie_id = p_serie_id and user_id = v_uid;

  -- Filhos diretos atuais
  select count(*),
         coalesce(
           jsonb_agg(
             jsonb_build_object(
               'id', id,
               'name', name,
               'tipo_agrupamento', tipo_agrupamento,
               'parent_id', parent_id
             )
           ),
           '[]'::jsonb
         )
    into v_filhos_count, v_filhos_snapshot
  from public.series
  where parent_id = p_serie_id
    and user_id = v_uid;

  if p_novo_tipo = 'quadro' and v_filhos_count > 0 then
    if v_destino = 'bloquear' then
      raise exception 'esta série possui % filho(s); informe destino_filhos (mover_para_pai ou promover_series) para converter em quadro', v_filhos_count;
    elsif v_destino = 'mover_para_pai' then
      update public.series
      set parent_id = p_novo_parent_id,
          updated_at = now()
      where parent_id = p_serie_id
        and user_id = v_uid;
    elsif v_destino = 'promover_series' then
      update public.series
      set tipo_agrupamento = 'serie',
          parent_id = null,
          updated_at = now()
      where parent_id = p_serie_id
        and user_id = v_uid;
    end if;
  end if;

  v_snapshot := jsonb_build_object(
    'serie', jsonb_build_object(
      'id', v_serie.id,
      'name', v_serie.name,
      'tipo_agrupamento', v_serie.tipo_agrupamento,
      'parent_id', v_serie.parent_id
    ),
    'filhos', v_filhos_snapshot,
    'destino_filhos', v_destino
  );

  update public.series
  set tipo_agrupamento = p_novo_tipo,
      parent_id = p_novo_parent_id,
      updated_at = now()
  where id = p_serie_id
    and user_id = v_uid;

  insert into public.editorial_operacoes_log (
    user_id,
    tipo,
    origem,
    resumo,
    snapshot_antes,
    afetados_count
  )
  values (
    v_uid,
    'converter_estrutura_serie',
    v_origem,
    format('Converter "%s" para %s', coalesce(v_serie.name, v_serie.id), p_novo_tipo),
    v_snapshot,
    1 + case when p_novo_tipo = 'quadro' then v_filhos_count else 0 end
  )
  returning id into v_log_id;

  return jsonb_build_object(
    'serie_id', p_serie_id,
    'tipo_anterior', v_serie.tipo_agrupamento,
    'tipo_novo', p_novo_tipo,
    'parent_anterior', v_serie.parent_id,
    'parent_novo', p_novo_parent_id,
    'filhos_afetados', case when p_novo_tipo = 'quadro' then v_filhos_count else 0 end,
    'temporadas_preservadas', v_temporadas_count,
    'conteudos_preservados', v_conteudos_count,
    'log_id', v_log_id
  );
end;
$$;

grant execute on function public.converter_tipo_serie(text, text, text, text, text) to authenticated;

comment on function public.converter_tipo_serie(text, text, text, text, text) is
  'Converte tipo_agrupamento (familia/serie/quadro) e parent_id preservando conteúdos, temporadas e vínculos, com registro de snapshot em editorial_operacoes_log.';
