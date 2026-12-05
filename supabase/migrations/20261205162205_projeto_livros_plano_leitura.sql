alter table public.projeto_livros
  add column total_paginas integer,
  add column meta_paginas_dia integer,
  add column data_inicio date,
  add column data_fim date,
  add constraint projeto_livros_total_paginas_check check (total_paginas > 0),
  add constraint projeto_livros_meta_paginas_dia_check check (meta_paginas_dia > 0),
  add constraint projeto_livros_datas_check check (data_fim >= data_inicio);

-- Transfere os vínculos de livros da Biblioteca para a lista do projeto.
insert into public.projeto_livros (id, projeto_id, user_id, nome, biblioteca_item_id, total_paginas)
select gen_random_uuid()::text, projeto.id, projeto.user_id, livro.titulo, livro.id,
       case when livro.total_paginas > 0 then livro.total_paginas end
from public.projetos projeto
join public.biblioteca_items livro
  on livro.id = projeto.biblioteca_item_id and livro.user_id = projeto.user_id
where livro.tipo = 'livro'
  and not exists (
    select 1 from public.projeto_livros vinculo
    where vinculo.projeto_id = projeto.id and vinculo.biblioteca_item_id = livro.id
  );

update public.projetos projeto
set biblioteca_item_id = null
from public.biblioteca_items livro
where livro.id = projeto.biblioteca_item_id and livro.user_id = projeto.user_id
  and livro.tipo = 'livro';

notify pgrst, 'reload schema';
