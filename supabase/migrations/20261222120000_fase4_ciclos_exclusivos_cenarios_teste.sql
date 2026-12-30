-- Fase 4 — Distribuição permanente por ciclos de 28 dias, presenças transversais,
-- exclusividade/republicação por plataforma, cenários de capacidade, projetos adicionais e Reels de teste.
-- Idempotente e 100% retrocompatível (preserva todos os dados existentes).

-- ---------------------------------------------------------------------------
-- 1. Distribuição editorial permanente por ciclos (inclui vagas regulares, adicionais e transversais)
-- ---------------------------------------------------------------------------
create table if not exists public.editorial_distribuicao_ciclo (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  nome text not null,
  ativo boolean not null default true,
  modo_ciclo text not null default 'encadeado'
    check (modo_ciclo in ('encadeado', 'movel')),
  periodo_dias integer not null default 28
    check (periodo_dias >= 7 and periodo_dias <= 365),
  data_ancora date not null default '2026-12-28',
  vigente_desde date,
  vigente_ate date,
  platform_id text,
  formato text,
  origem_publicacao text not null default 'todos'
    check (origem_publicacao in ('todos', 'exclusivo', 'republicacao')),
  alvo_tipo text not null
    check (alvo_tipo in ('familia', 'serie', 'quadro', 'pilar', 'independentes', 'tema', 'otica')),
  alvo_id text,
  excluir_series_ids text[] not null default '{}',
  incluir_series_ids text[] not null default '{}',
  minimo integer check (minimo is null or minimo >= 0),
  desejado integer check (desejado is null or desejado >= 0),
  maximo integer check (maximo is null or maximo >= 0),
  tipo_vaga text not null default 'regular'
    check (tipo_vaga in ('regular', 'adicional', 'transversal')),
  rotacao_filhos boolean not null default true,
  observacoes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint editorial_distribuicao_ciclo_vigencia_check
    check (vigente_ate is null or vigente_desde is null or vigente_ate >= vigente_desde),
  constraint editorial_distribuicao_ciclo_faixa_check
    check (
      (minimo is null or maximo is null or minimo <= maximo)
      and (minimo is null or desejado is null or minimo <= desejado)
      and (maximo is null or desejado is null or desejado <= maximo)
    )
);

create index if not exists editorial_distribuicao_ciclo_user_ativo_idx
  on public.editorial_distribuicao_ciclo (user_id, ativo);

alter table public.editorial_distribuicao_ciclo enable row level security;

drop policy if exists "User isolation" on public.editorial_distribuicao_ciclo;
create policy "User isolation"
  on public.editorial_distribuicao_ciclo
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.editorial_distribuicao_ciclo to authenticated;
grant select, insert, update, delete on public.editorial_distribuicao_ciclo to service_role;

comment on table public.editorial_distribuicao_ciclo is
  'Regras permanentes de distribuição editorial por ciclo (ex.: 28 dias encadeados), suportando vagas regulares, adicionais e presenças transversais.';

-- ---------------------------------------------------------------------------
-- 2. Compromissos editoriais: vagas adicionais e controle de consumo na família pai
-- ---------------------------------------------------------------------------
alter table public.compromissos_editoriais
  add column if not exists tipo_vaga text not null default 'regular',
  add column if not exists ocupa_vaga_familia boolean not null default true;

alter table public.compromissos_editoriais
  drop constraint if exists compromissos_editoriais_tipo_vaga_check;

alter table public.compromissos_editoriais
  add constraint compromissos_editoriais_tipo_vaga_check
  check (tipo_vaga in ('regular', 'adicional'));

comment on column public.compromissos_editoriais.tipo_vaga is
  'regular = ocupa vaga da grade regular; adicional = soma acima da grade regular (ex.: Branbran IG).';
comment on column public.compromissos_editoriais.ocupa_vaga_familia is
  'false = não consome a cota regular da família pai (preservando vínculo, produção e concentração temática).';

-- ---------------------------------------------------------------------------
-- 3. Metas por origem (exclusivo vs republicação) em editorial_conta_meta
-- ---------------------------------------------------------------------------
alter table public.editorial_conta_meta
  add column if not exists metas_origem jsonb;

comment on column public.editorial_conta_meta.metas_origem is
  'Faixas semanais por origem na plataforma: { exclusivo: { minimo, meta, maximo }, republicacao: { minimo, meta, maximo } }.';

-- ---------------------------------------------------------------------------
-- 4. Cenários de capacidade configuráveis em editorial_conta e ativação em decisao_periodo
-- ---------------------------------------------------------------------------
alter table public.editorial_conta
  add column if not exists cenarios_capacidade jsonb;

comment on column public.editorial_conta.cenarios_capacidade is
  'Presets reutilizáveis de capacidade (recuperacao, minimo, desejado, ampliado) com políticas opcionais.';

alter table public.decisao_periodo
  add column if not exists cenario_ativo text,
  add column if not exists politica_recuperacao jsonb;

comment on column public.decisao_periodo.cenario_ativo is
  'Cenário temporário ativo neste período (ex.: recuperacao, minimo, desejado, ampliado). Fora do período retorna ao habitual.';

-- ---------------------------------------------------------------------------
-- 5. Reels de teste (publication_kind = 'teste') e override opcional de origem_publicacao
-- ---------------------------------------------------------------------------
do $$
declare
  v_conname text;
begin
  for v_conname in
    select conname
    from pg_constraint
    where conrelid = 'public.content_plataformas'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%publication_kind%'
  loop
    execute format('alter table public.content_plataformas drop constraint if exists %I', v_conname);
  end loop;
end $$;

alter table public.content_plataformas
  add constraint content_plataformas_publication_kind_check
  check (publication_kind in ('post', 'repost', 'teste'));

alter table public.content_plataformas
  add column if not exists origem_publicacao text;

alter table public.content_plataformas
  drop constraint if exists content_plataformas_origem_publicacao_check;

alter table public.content_plataformas
  add constraint content_plataformas_origem_publicacao_check
  check (origem_publicacao is null or origem_publicacao in ('exclusivo', 'republicacao', 'teste'));

comment on column public.content_plataformas.publication_kind is
  'post = publicação original; repost = republicação; teste = Reel/publicação de teste (fora da meta regular por padrão).';
comment on column public.content_plataformas.origem_publicacao is
  'Override manual opcional de origem (exclusivo | republicacao | teste). NULL = derivado automaticamente pelos vínculos.';

notify pgrst, 'reload schema';
