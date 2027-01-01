-- Bridge the deployed Criaki and MCP, which continue to write biblioteca_items,
-- to the versioned Folbit reading feed. No data deletion, no fabricated events.
-- Run only AFTER the four Folbit migrations, in the same transaction if first install.
begin;
grant usage,select on sequence public.biblioteca_sync_seq to authenticated,service_role;
grant select,insert,update on table public.biblioteca_leituras to authenticated,service_role;
grant select,insert,update on table public.biblioteca_vinculos_externos to authenticated,service_role;

-- Composite ownership constraints make the owner implicit in every relationship.
-- A user knowing someone else's item UUID must not be able to create an own-row
-- link/cycle that joins across accounts in the private reading API.
create unique index if not exists biblioteca_items_owner_id_uidx on public.biblioteca_items(user_id,id);
create unique index if not exists biblioteca_leituras_owner_item_id_uidx on public.biblioteca_leituras(user_id,item_id,id);
alter table public.biblioteca_leituras
  add constraint biblioteca_leituras_owner_item_fk foreign key(user_id,item_id) references public.biblioteca_items(user_id,id) on delete cascade;
alter table public.biblioteca_vinculos_externos
  add constraint biblioteca_vinculos_owner_item_fk foreign key(user_id,item_id) references public.biblioteca_items(user_id,id) on delete cascade;
alter table public.biblioteca_progresso_eventos
  add constraint biblioteca_eventos_owner_item_fk foreign key(user_id,item_id) references public.biblioteca_items(user_id,id) on delete cascade,
  add constraint biblioteca_eventos_owner_reading_fk foreign key(user_id,item_id,leitura_id) references public.biblioteca_leituras(user_id,item_id,id) on delete cascade;


-- The existing cycle -> legacy projector remains the compatibility writer. Avoid
-- projecting back when the cycle was written by the inverse trigger; in particular,
-- do not normalize the original date/time or change original ratings during mirror.
create or replace function public.projetar_ciclo_ativo_em_biblioteca_items()
returns trigger language plpgsql set search_path='' as $$
declare ativo public.biblioteca_leituras; criterios_nao_nulos jsonb;
begin
  if pg_trigger_depth()>1 then return new; end if;
  select * into ativo from public.biblioteca_leituras
   where item_id=new.item_id and user_id=new.user_id and deleted_at is null
   order by cycle_number desc limit 1;
  if not found then return new; end if;
  select jsonb_object_agg(k,v) into criterios_nao_nulos
    from jsonb_each(ativo.rating_criteria) e(k,v) where v<>'null'::jsonb;
  update public.biblioteca_items
    set status=ativo.status,formato_leitura_padrao=ativo.reading_format,
        data_inicio=case when ativo.started_on is not null then (ativo.started_on::text||'T00:00:00Z')::timestamptz else null end,
        data_fim=case when ativo.finished_on is not null then (ativo.finished_on::text||'T00:00:00Z')::timestamptz else null end,
        avaliacao=ativo.rating_legacy,avaliacao_criterios=criterios_nao_nulos,
        paginas_lidas=case when ativo.progress_unit='percent' then paginas_lidas when ativo.progress_unit='seconds' and ativo.progress_current is not null then round(ativo.progress_current/60.0)::integer else ativo.progress_current::integer end,
        total_paginas=case when ativo.progress_unit='percent' then total_paginas when ativo.progress_unit='seconds' and ativo.progress_total is not null then round(ativo.progress_total/60.0)::integer else ativo.progress_total::integer end,
        percentual_lido=ativo.progress_percent,
        unidade_progresso=case when ativo.progress_unit='chapters' then 'capitulos' when ativo.progress_unit='seconds' then 'minutos' else 'paginas' end,
        updated_at=now()
    where id=new.item_id and user_id=new.user_id;
  return new;
end $$;

create or replace function public.espelhar_item_em_ciclo_folbit()
returns trigger language plpgsql set search_path='' as $$
declare ativo public.biblioteca_leituras%rowtype; v_cycle integer;
  v_status text; v_unit text; v_current numeric; v_total numeric; v_percent smallint;
  v_rating smallint; v_criteria jsonb; v_rating_date timestamptz;
  v_metadata_changed boolean:=false; v_deleted_changed boolean:=false; v_rating_changed boolean:=true;
begin
  if pg_trigger_depth()>1 or new.tipo not in ('livro','quadrinho','manga') then return new; end if;
  if tg_op='UPDATE' then
    if new.user_id is distinct from old.user_id then raise exception 'biblioteca_owner_immutable'; end if;
    v_deleted_changed:=new.deleted_at is distinct from old.deleted_at;
    v_metadata_changed:=jsonb_build_array(new.tipo,new.titulo,new.autor_diretor,new.isbn,new.editora,new.ano_publicacao,new.idioma,new.serie_colecao,new.nome_da_serie,new.volume_serie)
      is distinct from jsonb_build_array(old.tipo,old.titulo,old.autor_diretor,old.isbn,old.editora,old.ano_publicacao,old.idioma,old.serie_colecao,old.nome_da_serie,old.volume_serie);
    v_rating_changed:=jsonb_build_array(new.avaliacao,new.avaliacao_criterios) is distinct from jsonb_build_array(old.avaliacao,old.avaliacao_criterios);
    if not v_deleted_changed and not v_metadata_changed and
      jsonb_build_array(new.status,new.formato_leitura_padrao,new.data_inicio,new.data_fim,new.unidade_progresso,new.paginas_lidas,new.total_paginas,new.percentual_lido,new.avaliacao,new.avaliacao_criterios)
      is not distinct from jsonb_build_array(old.status,old.formato_leitura_padrao,old.data_inicio,old.data_fim,old.unidade_progresso,old.paginas_lidas,old.total_paginas,old.percentual_lido,old.avaliacao,old.avaliacao_criterios)
      then return new; end if;
  end if;
  select * into ativo from public.biblioteca_leituras where item_id=new.id and user_id=new.user_id
    and deleted_at is null order by cycle_number desc limit 1 for update;
  v_status:=case when new.status in ('Quero ler','Quero consumir') then 'Quero ler'
    when new.status in ('Lendo','Consumindo') then 'Lendo' when new.status='Pausado' then 'Pausado'
    when new.status in ('Lido','Concluído') then 'Lido' when new.status='Abandonado' then 'Abandonado' else 'Quero ler' end;
  v_unit:=case when new.unidade_progresso='capitulos' or (new.unidade_progresso is null and new.tipo='manga') then 'chapters'
    when new.unidade_progresso='minutos' then 'seconds'
    when (new.total_paginas is null or new.total_paginas<=0) and new.percentual_lido is not null then 'percent' else 'pages' end;
  v_current:=case when v_unit='seconds' and new.paginas_lidas>=0 then new.paginas_lidas*60
    when v_unit='percent' then new.percentual_lido when new.paginas_lidas>=0 then new.paginas_lidas else null end;
  v_total:=case when v_unit='seconds' and new.total_paginas>0 then new.total_paginas*60
    when v_unit='percent' then 100 when new.total_paginas>0 then new.total_paginas else null end;
  v_percent:=case when new.percentual_lido between 0 and 100 then new.percentual_lido else null end;
  v_criteria:=public.normalizar_rating_criteria(new.avaliacao_criterios);
  v_rating:=case when new.avaliacao between 1 and 5 then new.avaliacao::smallint else null end;
  v_rating_date:=case when not v_rating_changed and ativo.id is not null then ativo.rating_updated_at
    when new.avaliacao is not null or new.avaliacao_criterios is not null then coalesce(new.updated_at,now()) else null end;
  if ativo.id is null then
    select coalesce(max(cycle_number),0)+1 into v_cycle from public.biblioteca_leituras where item_id=new.id and user_id=new.user_id;
    insert into public.biblioteca_leituras(user_id,item_id,cycle_number,status,reading_format,started_on,finished_on,timezone,progress_unit,progress_current,progress_total,progress_percent,rating_criteria,rating_legacy,rating_updated_at,created_at,updated_at)
    values(new.user_id,new.id,v_cycle,v_status,new.formato_leitura_padrao,
      (new.data_inicio at time zone 'UTC')::date,(new.data_fim at time zone 'UTC')::date,'America/Sao_Paulo',
      v_unit,v_current,v_total,v_percent,v_criteria,v_rating,v_rating_date,coalesce(new.created_at,now()),coalesce(new.updated_at,now()));
  else
    update public.biblioteca_leituras set status=v_status,reading_format=new.formato_leitura_padrao,
      started_on=(new.data_inicio at time zone 'UTC')::date,finished_on=(new.data_fim at time zone 'UTC')::date,
      progress_unit=v_unit,progress_current=v_current,progress_total=v_total,progress_percent=v_percent,
      rating_criteria=case when v_rating_changed then v_criteria else ativo.rating_criteria end,
      rating_legacy=case when v_rating_changed then v_rating else ativo.rating_legacy end,
      rating_updated_at=v_rating_date
    where id=ativo.id and user_id=new.user_id;
  end if;
  -- Bibliographic changes and soft-delete/restore alter the wire projection even
  -- for past cycles. Bump their revisions rather than sending different data under the same revision.
  if v_metadata_changed or v_deleted_changed then
    update public.biblioteca_leituras set updated_at=now() where user_id=new.user_id and item_id=new.id and (ativo.id is null or id<>ativo.id);
  end if;
  if v_deleted_changed then
    update public.biblioteca_progresso_eventos set updated_at=now() where user_id=new.user_id and item_id=new.id and leitura_id is not null;
  end if;
  return new;
end $$;
revoke all on function public.espelhar_item_em_ciclo_folbit() from public,anon,authenticated,service_role;
create trigger trg_espelhar_item_em_ciclo_folbit
after insert or update on public.biblioteca_items for each row execute function public.espelhar_item_em_ciclo_folbit();

-- Attach events written by the existing web app AND MCP to the active reading cycle
-- before the preexisting revision/sync_seq trigger runs. Preserve an explicit valid cycle.
create or replace function public.vincular_evento_a_leitura_folbit()
returns trigger language plpgsql set search_path='' as $$
declare bi public.biblioteca_items%rowtype; ciclo public.biblioteca_leituras%rowtype;
begin
  select * into bi from public.biblioteca_items where id=new.item_id and user_id=new.user_id;
  if not found then raise exception 'evento_item_owner_mismatch' using errcode='42501'; end if;
  if bi.tipo not in ('livro','quadrinho','manga') then
    if new.leitura_id is not null then raise exception 'evento_nao_bibliografico'; end if;
    return new;
  end if;
  if new.leitura_id is not null then
    select * into ciclo from public.biblioteca_leituras where id=new.leitura_id and item_id=new.item_id and user_id=new.user_id;
    if not found then raise exception 'evento_leitura_owner_mismatch' using errcode='42501'; end if;
  else
    select * into ciclo from public.biblioteca_leituras where item_id=new.item_id and user_id=new.user_id and deleted_at is null
      order by cycle_number desc limit 1;
    if not found then raise exception 'evento_sem_ciclo'; end if;
    new.leitura_id:=ciclo.id;
  end if;
  if new.valor_anterior is null or (tg_op='UPDATE' and (new.delta is distinct from old.delta or new.valor_atual is distinct from old.valor_atual) and new.valor_anterior is not distinct from old.valor_anterior) then
    new.valor_anterior:=greatest(0,new.valor_atual-new.delta);
  end if;
  if new.total_na_epoca is null and tg_op='INSERT' then
    -- Same source unit as existing event; no fabricated total for historical events.
    new.total_na_epoca:=case when new.unidade='percentual' then 100 when new.unidade='segundos' and bi.unidade_progresso='minutos' and bi.total_paginas>0 then bi.total_paginas*60 when bi.total_paginas>0 then bi.total_paginas else null end;
  end if;
  return new;
end $$;
revoke all on function public.vincular_evento_a_leitura_folbit() from public,anon,authenticated,service_role;
create trigger trg_00_vincular_evento_a_leitura_folbit before insert or update on public.biblioteca_progresso_eventos
for each row execute function public.vincular_evento_a_leitura_folbit();

-- External links change the public identity of cycles/events; issue fresh revisions
-- only when the fields consumed by the wire actually change.
create or replace function public.revisar_leituras_ao_vincular_folbit()
returns trigger language plpgsql set search_path='' as $$
declare u uuid; i text;
begin
  if tg_op='UPDATE' and (new.user_id is distinct from old.user_id or new.item_id is distinct from old.item_id) then
    raise exception 'vinculo_owner_item_immutable';
  end if;
  if tg_op='UPDATE' and jsonb_build_array(new.external_work_id,new.external_edition_id,new.unlinked_at)
    is not distinct from jsonb_build_array(old.external_work_id,old.external_edition_id,old.unlinked_at) then return null; end if;
  u:=case when tg_op='DELETE' then old.user_id else new.user_id end;
  i:=case when tg_op='DELETE' then old.item_id else new.item_id end;
  update public.biblioteca_leituras set updated_at=now() where user_id=u and item_id=i;
  update public.biblioteca_progresso_eventos set updated_at=now() where user_id=u and item_id=i and leitura_id is not null;
  return null;
end $$;
revoke all on function public.revisar_leituras_ao_vincular_folbit() from public,anon,authenticated,service_role;
create trigger trg_revisar_leituras_ao_vincular_folbit after insert or update or delete on public.biblioteca_vinculos_externos
for each row execute function public.revisar_leituras_ao_vincular_folbit();
commit;
