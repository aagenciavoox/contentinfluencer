-- Fase 3 — Recorrências, compromissos fixos, regras diárias, focos temporários e reservas flexíveis

-- ---------------------------------------------------------------------------
-- 1. Dias da semana e obrigatoriedade em serie_meta
-- ---------------------------------------------------------------------------
alter table public.serie_meta
  add column if not exists dias_semana smallint[],
  add column if not exists obrigatoriedade text not null default 'obrigatorio';

alter table public.serie_meta
  drop constraint if exists serie_meta_obrigatoriedade_check;

alter table public.serie_meta
  add constraint serie_meta_obrigatoriedade_check
  check (obrigatoriedade in ('obrigatorio', 'preferencial', 'opcional'));

-- ---------------------------------------------------------------------------
-- 2. Regras diárias (min/desejado/max + obrigatoriedade) e reserva de oportunidades
-- ---------------------------------------------------------------------------
alter table public.editorial_conta
  add column if not exists regras_dias_semana jsonb,
  add column if not exists reserva_oportunidades_semanal integer not null default 0;

alter table public.editorial_conta
  drop constraint if exists editorial_conta_reserva_oportunidades_check;

alter table public.editorial_conta
  add constraint editorial_conta_reserva_oportunidades_check
  check (reserva_oportunidades_semanal >= 0);

alter table public.editorial_conta_meta
  add column if not exists regras_dias_semana jsonb;

-- ---------------------------------------------------------------------------
-- 3. Compromissos editoriais independentes (ou com dia/plataforma/formato fixos)
-- ---------------------------------------------------------------------------
create table if not exists public.compromissos_editoriais (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  nome text not null,
  serie_id text references public.series(id) on delete set null,
  pilar_id text references public.pilares(id) on delete set null,
  platform_id text,
  formato text,
  dias_semana smallint[],
  frequencia_minimo integer check (frequencia_minimo is null or frequencia_minimo >= 1),
  frequencia_vezes integer check (frequencia_vezes is null or frequencia_vezes >= 1),
  frequencia_maximo integer check (frequencia_maximo is null or frequencia_maximo >= 1),
  frequencia_unidade text not null default 'semana'
    check (frequencia_unidade in ('semana', 'quinzena', 'mes', 'bimestre', 'trimestre', 'semestre')),
  data_referencia date,
  obrigatoriedade text not null default 'obrigatorio'
    check (obrigatoriedade in ('obrigatorio', 'preferencial', 'opcional')),
  ativo boolean not null default true,
  observacoes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists compromissos_editoriais_user_ativo_idx
  on public.compromissos_editoriais (user_id, ativo);

alter table public.compromissos_editoriais enable row level security;

drop policy if exists "User isolation" on public.compromissos_editoriais;
create policy "User isolation"
  on public.compromissos_editoriais
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.compromissos_editoriais to authenticated;
grant select, insert, update, delete on public.compromissos_editoriais to service_role;

-- ---------------------------------------------------------------------------
-- 4. Focos editoriais temporários
-- ---------------------------------------------------------------------------
create table if not exists public.focos_editoriais (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  nome text not null,
  alvo_tipo text not null
    check (alvo_tipo in ('pilar', 'familia', 'serie', 'quadro', 'tema', 'livro', 'autor', 'universo', 'campanha')),
  alvo_id text,
  alvo_nome text,
  inicio date not null,
  fim date not null,
  status text not null default 'ativo'
    check (status in ('ativo', 'pausado', 'encerrado')),
  encerrado_em timestamptz,
  platform_ids text[] not null default '{}',
  formatos text[] not null default '{}',
  frequencia_minimo integer check (frequencia_minimo is null or frequencia_minimo >= 1),
  frequencia_desejada integer check (frequencia_desejada is null or frequencia_desejada >= 1),
  frequencia_maximo integer check (frequencia_maximo is null or frequencia_maximo >= 1),
  frequencia_unidade text
    check (frequencia_unidade is null or frequencia_unidade in ('semana', 'quinzena', 'mes')),
  ocupa_vaga_serie_pai boolean not null default true,
  acao_excedente text not null default 'sinalizar'
    check (acao_excedente in ('sinalizar', 'usar_vagas_existentes', 'expandir_serie_temporariamente', 'ajustar_foco')),
  prioridade text not null default 'media'
    check (prioridade in ('baixa', 'media', 'alta')),
  flexibilizar_concentracao jsonb,
  observacoes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint focos_editoriais_intervalo_check check (fim >= inicio)
);

create index if not exists focos_editoriais_user_vigencia_idx
  on public.focos_editoriais (user_id, status, inicio, fim);

alter table public.focos_editoriais enable row level security;

drop policy if exists "User isolation" on public.focos_editoriais;
create policy "User isolation"
  on public.focos_editoriais
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.focos_editoriais to authenticated;
grant select, insert, update, delete on public.focos_editoriais to service_role;

alter table public.concentracao_excecao
  add column if not exists foco_id text references public.focos_editoriais(id) on delete cascade;
