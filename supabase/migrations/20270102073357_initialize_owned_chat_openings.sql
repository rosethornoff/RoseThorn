create or replace function rt_private.initialize_chat_openings(cid uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare c public.chats%rowtype; greetings jsonb; item record; mid uuid; first_id uuid; selected_id uuid; selected_index integer; first_index integer; n integer:=0; v text;
begin
  if auth.uid() is null or public.rt_frozen(auth.uid()) then raise insufficient_privilege; end if;
  select * into c from public.chats where id=cid and user_id=auth.uid() for update;
  if not found then raise insufficient_privilege; end if;
  if c.settings->>'openingSeedVersion'='1' or c.active_message is not null or exists(select 1 from public.messages where chat_id=cid) then return 0; end if;
  select to_jsonb(d.greetings) into greetings from public.characters b join public.character_definitions d on d.character_id=b.id
    where b.id=c.character_id and (b.user_id=auth.uid() or (b.is_public and (b.publish_at is null or b.publish_at<=now())));
  if not found then raise exception 'Character openings unavailable'; end if;
  perform set_config('rt.history_write','yes',true);
  for item in select value,ordinality-1 as idx from jsonb_array_elements_text(case when jsonb_typeof(greetings)='array' then greetings else '[]'::jsonb end) with ordinality loop
    v:=item.value;
    if v ~ '<[a-zA-Z/]' then
      v:=regexp_replace(v,'<[/]?(br|p|div|li)([[:space:]][^>]*)?/?>',E'\n','gi');
      v:=regexp_replace(v,'<[^>]*>','','g');
      v:=replace(replace(replace(replace(replace(v,'&nbsp;',' '),'&lt;','<'),'&gt;','>'),'&quot;','"'),'&amp;','&');
    end if;
    if nullif(btrim(v,E' \n\r\t'),'') is null then continue; end if;
    insert into public.messages(chat_id,parent_id,role,content,created_at) values(cid,null,'assistant',v,clock_timestamp()) returning id into mid;
    if first_id is null then first_id:=mid;first_index:=item.idx;end if;
    if item.idx=c.greeting_index then selected_id:=mid;selected_index:=item.idx;end if;
    n:=n+1;
  end loop;
  perform set_config('rt.history_write','no',true);
  update public.chats set active_message=coalesce(selected_id,first_id),greeting_index=coalesce(selected_index,first_index,0),
    settings=coalesce(settings,'{}'::jsonb)||'{"openingSeedVersion":1,"openingAlternatesLoaded":true}'::jsonb where id=cid;
  return n;
end $$;
revoke all on function rt_private.initialize_chat_openings(uuid) from public,anon,authenticated;
grant execute on function rt_private.initialize_chat_openings(uuid) to authenticated;
create or replace function public.rt_initialize_chat_openings(cid uuid)
returns integer language sql security invoker set search_path = '' as $$ select rt_private.initialize_chat_openings(cid) $$;
revoke all on function public.rt_initialize_chat_openings(uuid) from public,anon,authenticated;
grant execute on function public.rt_initialize_chat_openings(uuid) to authenticated;