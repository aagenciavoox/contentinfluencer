-- Página pública da campanha (/share/:token).
-- O app chama supabase.rpc('get_campanha_publica', { p_token }) sem login,
-- mas a função nunca tinha sido criada (PGRST202).
--
-- Segurança: a função é SECURITY DEFINER porque o visitante é anônimo e as
-- tabelas têm RLS por usuário. O acesso é limitado pelo share_token (uuid
-- aleatório e único) e só devolve os campos que a página exibe. Valor do
-- contrato, user_id e outros dados do projeto não saem daqui.
--
-- Colunas lidas via to_jsonb(...) ->> 'campo' para não quebrar se alguma
-- coluna opcional (color, link, posted_at...) não existir no banco.

-- Garante o token (idempotente; repete o que 20261016170000 já faz).
alter table public.projetos
  add column if not exists share_token uuid;

update public.projetos
set share_token = gen_random_uuid()
where share_token is null;

alter table public.projetos
  alter column share_token set default gen_random_uuid();

create unique index if not exists projetos_share_token_idx
  on public.projetos (share_token);

create or replace function public.get_campanha_publica(p_token uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_projeto public.projetos%rowtype;
  v_p jsonb;
  v_content_ids text[];
  v_result jsonb;
begin
  if p_token is null then
    return null;
  end if;

  select * into v_projeto
  from public.projetos p
  where p.share_token = p_token
    and p.deleted_at is null
  limit 1;

  if not found then
    return null;
  end if;

  v_p := to_jsonb(v_projeto);

  -- Conteúdos do projeto: tabela de junção + contents.projeto_id (legado).
  select coalesce(array_agg(distinct cid), '{}')
  into v_content_ids
  from (
    select pc.content_id as cid
    from public.projeto_conteudos pc
    where pc.projeto_id = v_projeto.id
    union
    select c.id
    from public.contents c
    where to_jsonb(c) ->> 'projeto_id' = v_projeto.id
  ) ids;

  v_result := jsonb_build_object(
    'projeto', jsonb_build_object(
      'id', v_projeto.id,
      'nome', v_projeto.nome,
      'tipo', v_projeto.tipo,
      'status', v_projeto.status,
      'brand', v_p ->> 'brand',
      'brand_color', v_p ->> 'brand_color',
      'color', v_p ->> 'color',
      'drive_url', v_p ->> 'drive_url',
      'data_inicio', v_p ->> 'data_inicio',
      'data_fim', v_p ->> 'data_fim',
      'meta_conteudos', (v_p ->> 'meta_conteudos')::int,
      'notes', v_p ->> 'notes',
      'created_at', v_p ->> 'created_at'
    ),

    'etapas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id,
        'nome', e.nome,
        'ordem', e.ordem,
        'status', e.status,
        'data_prazo', e.data_prazo
      ) order by e.ordem, e.created_at)
      from public.projeto_etapas e
      where e.projeto_id = v_projeto.id
    ), '[]'::jsonb),

    'agenda_items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.j ->> 'id',
        'title', a.j ->> 'title',
        'date', a.j ->> 'date',
        'time', a.j ->> 'time',
        'tipo', coalesce(a.j ->> 'tipo', 'Outro')
      ) order by a.j ->> 'date', a.j ->> 'time')
      from (
        select to_jsonb(ai) as j
        from public.agenda_items ai
        where ai.projeto_id = v_projeto.id
      ) a
      where a.j ->> 'deleted_at' is null
    ), '[]'::jsonb),

    'conteudos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.j ->> 'id',
        'title', c.j ->> 'title',
        'status', c.j ->> 'status',
        'publish_date', c.j ->> 'publish_date',
        'publish_time', c.j ->> 'publish_time',
        'posted_at', c.j ->> 'posted_at',
        'link', coalesce(
          nullif(c.j ->> 'link', ''),
          (
            select to_jsonb(cp) ->> 'post_url'
            from public.content_plataformas cp
            where cp.content_id = c.j ->> 'id'
              and nullif(to_jsonb(cp) ->> 'post_url', '') is not null
            limit 1
          )
        )
      ) order by coalesce(c.j ->> 'posted_at', c.j ->> 'publish_date'))
      from (
        select to_jsonb(ct) as j
        from public.contents ct
        where ct.id = any (v_content_ids)
      ) c
      where c.j ->> 'deleted_at' is null
    ), '[]'::jsonb),

    'metrics', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id,
        'content_id', m.content_id,
        'platform_id', m.platform_id,
        'views', m.views,
        'likes', m.likes,
        'comments', m.comments,
        'saves', m.saves,
        'shares', m.shares,
        'reposts', m.reposts,
        'new_followers', m.new_followers,
        'accounts_reached', m.accounts_reached,
        'watch_time', m.watch_time,
        'retention_rate', m.retention_rate,
        'completion_rate', m.completion_rate,
        'registered_at', m.registered_at
      ))
      from public.content_metrics m
      where m.content_id = any (v_content_ids)
    ), '[]'::jsonb),

    'platforms', coalesce((
      select jsonb_agg(jsonb_build_object('id', pl.id, 'nome', pl.nome) order by pl.nome)
      from public.platforms pl
      where pl.id in (
        select m.platform_id
        from public.content_metrics m
        where m.content_id = any (v_content_ids)
      )
    ), '[]'::jsonb)
  );

  return v_result;
end;
$$;

revoke all on function public.get_campanha_publica(uuid) from public;
grant execute on function public.get_campanha_publica(uuid) to anon, authenticated;

notify pgrst, 'reload schema';
