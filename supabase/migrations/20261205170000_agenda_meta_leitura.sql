alter table public.agenda_items
  add column leitura_total_paginas integer,
  add column leitura_meta_paginas_dia integer,
  add column leitura_pagina_inicial integer,
  add constraint agenda_leitura_total_paginas_check check (leitura_total_paginas > 0),
  add constraint agenda_leitura_meta_paginas_dia_check check (leitura_meta_paginas_dia > 0),
  add constraint agenda_leitura_pagina_inicial_check check (leitura_pagina_inicial >= 0);

-- Copia o plano do projeto nos eventos que já cobrem o mesmo intervalo.
update public.agenda_items evento
set leitura_total_paginas = plano.total_paginas,
    leitura_meta_paginas_dia = plano.meta_paginas_dia,
    biblioteca_item_id = coalesce(evento.biblioteca_item_id, livro.id),
    leitura_pagina_inicial = case
      when not exists (
        select 1 from public.biblioteca_progresso_eventos progresso
        where progresso.item_id = livro.id and progresso.user_id = livro.user_id
          and progresso.unidade = 'paginas'
      ) then greatest(coalesce(livro.paginas_lidas, 0), 0)
    end
from public.projeto_livros plano
join public.biblioteca_items livro
  on livro.id = plano.biblioteca_item_id and livro.user_id = plano.user_id and livro.deleted_at is null
where evento.tipo = 'Período de leitura'
  and evento.projeto_livro_id = plano.id and evento.projeto_id = plano.projeto_id
  and evento.user_id = plano.user_id and plano.total_paginas > 0
  and (evento.biblioteca_item_id is null or evento.biblioteca_item_id = livro.id)
  and evento.date = plano.data_inicio and coalesce(evento.date_end, evento.date) = plano.data_fim;

notify pgrst, 'reload schema';
