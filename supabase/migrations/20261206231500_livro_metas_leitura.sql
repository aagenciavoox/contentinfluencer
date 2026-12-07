-- Metas dinâmicas de leitura (livros e vínculo com projetos) + acompanhamento em percentual.
-- Idempotente: pode ser executada mais de uma vez sem erro.

-- 1) Campos de progresso percentual e meta pessoal em biblioteca_items
alter table public.biblioteca_items
  add column if not exists percentual_lido smallint,
  add column if not exists meta_data_inicio date,
  add column if not exists meta_data_fim date,
  add column if not exists meta_progresso_inicial integer;

alter table public.biblioteca_items
  drop constraint if exists biblioteca_items_percentual_lido_check;
alter table public.biblioteca_items
  add constraint biblioteca_items_percentual_lido_check
  check (percentual_lido is null or (percentual_lido >= 0 and percentual_lido <= 100));

alter table public.biblioteca_items
  drop constraint if exists biblioteca_items_meta_datas_check;
alter table public.biblioteca_items
  add constraint biblioteca_items_meta_datas_check
  check (meta_data_fim is null or meta_data_inicio is null or meta_data_fim >= meta_data_inicio);

alter table public.biblioteca_items
  drop constraint if exists biblioteca_items_meta_progresso_inicial_check;
alter table public.biblioteca_items
  add constraint biblioteca_items_meta_progresso_inicial_check
  check (meta_progresso_inicial is null or meta_progresso_inicial >= 0);

-- 2) Prazo e meta de leitura por livro vinculado ao projeto
alter table public.projeto_livros
  add column if not exists data_inicio_meta date,
  add column if not exists data_fim_meta date,
  add column if not exists progresso_inicial integer;

alter table public.projeto_livros
  drop constraint if exists projeto_livros_meta_datas_check;
alter table public.projeto_livros
  add constraint projeto_livros_meta_datas_check
  check (data_fim_meta is null or data_inicio_meta is null or data_fim_meta >= data_inicio_meta);

alter table public.projeto_livros
  drop constraint if exists projeto_livros_progresso_inicial_check;
alter table public.projeto_livros
  add constraint projeto_livros_progresso_inicial_check
  check (progresso_inicial is null or progresso_inicial >= 0);

create index if not exists projeto_livros_biblioteca_item_id_idx
  on public.projeto_livros (biblioteca_item_id)
  where biblioteca_item_id is not null;

-- 3) Permitir unidade 'percentual' nos eventos de progresso (e-books/Kindle sem total de páginas)
alter table public.biblioteca_progresso_eventos
  drop constraint if exists biblioteca_progresso_eventos_unidade_check;
alter table public.biblioteca_progresso_eventos
  add constraint biblioteca_progresso_eventos_unidade_check
  check (unidade in ('paginas', 'capitulos', 'episodios', 'minutos', 'percentual'));
