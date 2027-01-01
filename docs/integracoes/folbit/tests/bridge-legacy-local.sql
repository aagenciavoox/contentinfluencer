-- Synthetic database only, rollback. Verifies ordinary authenticated app/MCP writes
-- without replacing the original data or generating historical progress events.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$
declare r uuid; original_revision bigint; event_id uuid; current_revision bigint;
begin
  select id,revision into r,original_revision from public.biblioteca_leituras where item_id='old-a';
  if r is null or (select count(*) from public.biblioteca_progresso_eventos where item_id='old-a')<>1 then raise exception 'backfill failed'; end if;
  -- Application quick progress: legacy UPDATE then existing event INSERT.
  update public.biblioteca_items set paginas_lidas=22,percentual_lido=22 where id='old-a';
  if (select progress_current from public.biblioteca_leituras where id=r)<>22 then raise exception 'stale cycle'; end if;
  if (select data_inicio from public.biblioteca_items where id='old-a')<>'2026-11-20T15:00:00Z'::timestamptz then raise exception 'legacy date mutated'; end if;
  insert into public.biblioteca_progresso_eventos(user_id,item_id,delta,valor_atual,unidade)
    values(auth.uid(),'old-a',12,22,'paginas') returning id into event_id;
  if (select leitura_id from public.biblioteca_progresso_eventos where id=event_id)<>r then raise exception 'event not linked'; end if;
  if (select valor_anterior from public.biblioteca_progresso_eventos where id=event_id)<>10 then raise exception 'previous position missing'; end if;
  if (select count(*) from public.biblioteca_leituras where item_id='old-a')<>1 then raise exception 'duplicate cycle'; end if;
  -- Correct the same event under an incremented revision, never insert another.
  update public.biblioteca_progresso_eventos set delta=7,valor_atual=17 where id=event_id;
  if (select revision from public.biblioteca_progresso_eventos where id=event_id)<>2 then raise exception 'event revision not advanced'; end if;
  if (select count(*) from public.biblioteca_progresso_eventos where item_id='old-a')<>2 then raise exception 'duplicate event'; end if;
  -- Future book with no known pages must still be savable and get its own stable cycle.
  insert into public.biblioteca_items(id,user_id,tipo,titulo,status,total_paginas,paginas_lidas)
    values('new-a',auth.uid(),'livro','Novo','Quero ler',0,0);
  if (select count(*) from public.biblioteca_leituras where item_id='new-a')<>1 then raise exception 'new cycle missing'; end if;
  if (select progress_total from public.biblioteca_leituras where item_id='new-a') is not null then raise exception 'unknown pages fabricated'; end if;
  -- Linking and deleting cause new revisions, so a prior projection cannot silently change.
  select revision into current_revision from public.biblioteca_leituras where id=r;
  insert into public.biblioteca_vinculos_externos(user_id,item_id,external_work_id,external_edition_id)
    values(auth.uid(),'old-a','external-work','external-edition');
  if (select revision from public.biblioteca_leituras where id=r)<=current_revision then raise exception 'link not revisioned'; end if;
  select revision into current_revision from public.biblioteca_progresso_eventos where id=event_id;
  update public.biblioteca_items set deleted_at=now() where id='old-a';
  if (select revision from public.biblioteca_progresso_eventos where id=event_id)<=current_revision then raise exception 'no tombstone revision'; end if;
  -- Actual RLS and composite FKs deny forged owner, links and reading IDs.
  begin
   insert into public.biblioteca_vinculos_externos(user_id,item_id,external_work_id)
    values(auth.uid(),'other-b','malicious');
   raise exception 'cross-user link inserted';
  exception when foreign_key_violation or insufficient_privilege then null; end;
  begin
   insert into public.biblioteca_leituras(user_id,item_id,cycle_number,status) values(auth.uid(),'other-b',2,'Lendo');
   raise exception 'cross-user cycle inserted';
  exception when foreign_key_violation or insufficient_privilege then null; end;
  begin
   insert into public.biblioteca_progresso_eventos(user_id,item_id,delta,valor_atual,unidade) values(auth.uid(),'other-b',1,1,'paginas');
   raise exception 'cross-user event inserted';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$ begin
 if exists(select 1 from public.biblioteca_leituras where item_id in ('old-a','new-a')) then raise exception 'cross-owner cycle visible'; end if;
end $$;
rollback;
