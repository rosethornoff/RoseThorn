-- Merge existing equivalent tags while retaining their character and block references.
lock table public.tags,public.character_tags,public.blocked_tags in share row exclusive mode;
do $$
declare x record;
begin
 for x in
  select id,first_value(id) over w keeper, name from public.tags
  window w as(partition by lower(regexp_replace(trim(name),'[-_[:space:]]','','g')) order by is_core desc,created_at,id)
 loop
  if x.id=x.keeper then continue; end if;
  insert into public.character_tags(character_id,tag_id,position,created_at)
  select character_id,x.keeper,position,created_at from public.character_tags where tag_id=x.id
  on conflict(character_id,tag_id) do update set position=least(character_tags.position,excluded.position);
  insert into public.blocked_tags(user_id,tag_id,created_at)
  select user_id,x.keeper,created_at from public.blocked_tags where tag_id=x.id on conflict do nothing;
  update public.tags set aliases=(select array_agg(distinct a) from unnest(coalesce(aliases,'{}'::text[])||array[x.name]||coalesce((select aliases from public.tags where id=x.id),'{}'::text[])) a) where id=x.keeper;
  delete from public.tags where id=x.id;
 end loop;
end $$;
create unique index if not exists tags_equivalent_name on public.tags (lower(regexp_replace(trim(name),'[-_[:space:]]','','g')));
CREATE OR REPLACE FUNCTION public.rt_save_character(cid uuid, doc jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare result uuid; def jsonb:=doc->'definition';
begin
 -- Normalize case, spaces, hyphens and underscores; preserve the oldest existing spelling.
 if jsonb_typeof(doc->'tags')='array' then
   -- Serialize equivalent names across concurrent character saves.
   perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(k, 92814))
   from (select distinct lower(regexp_replace(trim(coalesce(i->>'name',i#>>'{}')),'[-_[:space:]]','','g')) k from jsonb_array_elements(doc->'tags') i order by 1) keys where k<>'';
   doc:=jsonb_set(doc,'{tags}',coalesce((select jsonb_agg(name order by pos) from (
    select distinct on (k) name,pos from (
     select coalesce((select t.name from public.tags t where lower(regexp_replace(trim(t.name),'[-_[:space:]]','','g'))=x.k order by t.is_core desc,t.created_at,t.id limit 1),
       regexp_replace(trim(x.raw),'[[:space:]]+','_','g')) name,n pos,x.k
     from (select coalesce(i->>'name',i#>>'{}') raw,n,lower(regexp_replace(trim(coalesce(i->>'name',i#>>'{}')),'[-_[:space:]]','','g')) k from jsonb_array_elements(doc->'tags') with ordinality x(i,n)) x
    ) mapped where name is not null and name<>'' and k<>'' order by k,pos) dedup),'[]'::jsonb));
 end if;
 if nullif(trim(doc->>'chatName'),'') is null or auth.uid() is null or length(doc->>'name')>150 or octet_length(doc::text)>12000000 then raise exception 'Invalid character';end if;
 if cid is null then
 insert into public.characters(name) values(doc->>'name') returning id into cid;
 end if;
 update public.characters set name=doc->>'name',chat_name=doc->>'chatName',avatar_url=case when doc?'avatarUrl' then doc->>'avatarUrl' else avatar_url end,bio_html=doc->>'bioHtml',rating_type=doc->>'ratingType',card_color=doc->>'cardColor',total_tokens=(doc->>'totalTokens')::int,editor_layout=coalesce(doc->'editorLayout','{}'),soundtrack=doc->'soundtrack'
 where id=cid and user_id=auth.uid() returning id into result;
 if result is null then raise exception 'Forbidden' using errcode='42501';end if; 
 if doc ? 'scriptChanges' then
   delete from public.character_scripts cs where cs.character_id=cid and cs.user_id=auth.uid()
     and cs.script_id in (select value::uuid from jsonb_array_elements_text(doc->'scriptChanges'->'remove'));
   insert into public.character_scripts(character_id,script_id,user_id)
     select cid,value::uuid,auth.uid() from jsonb_array_elements_text(doc->'scriptChanges'->'add')
     on conflict (script_id,character_id) do nothing;
   if exists(select from jsonb_array_elements_text(doc->'scriptChanges'->'add') x
      where not exists(select from public.character_scripts cs where cs.character_id=cid and cs.user_id=auth.uid() and cs.script_id=x.value::uuid))
   then raise exception 'Could not link selected scripts';end if;
 end if;
 insert into public.character_definitions(character_id,personality,scenario,greetings,examples)
 values(cid,def->>'personality',def->>'scenario',coalesce(def->'greetings','[]'),def->'examples')
 on conflict(character_id) do update set personality=excluded.personality,scenario=excluded.scenario,greetings=excluded.greetings,examples=excluded.examples;
 if (select coalesce(jsonb_agg(lower(t.name) order by ct.position),'[]') from public.character_tags ct join public.tags t on t.id=ct.tag_id where ct.character_id=cid) = (select coalesce(jsonb_agg(lower(coalesce(i->>'name',i#>>'{}')) order by n),'[]') from jsonb_array_elements(doc->'tags') with ordinality x(i,n)) then return result;end if;
 perform rt_internal.add_tags(cid,coalesce(doc->'tags','[]'));
 delete from public.character_tags where character_id=cid;
 insert into public.character_tags(character_id,tag_id,position)
 select cid,t.id,x.pos from jsonb_array_elements(coalesce(doc->'tags','[]')) with ordinality x(item,pos)
 join public.tags t on lower(t.name)=lower(coalesce(x.item->>'name',x.item#>>'{}')) on conflict do nothing;
 if exists(select from jsonb_array_elements(doc->'tags') x where not exists(select from public.character_tags ct join public.tags t on t.id=ct.tag_id where ct.character_id=cid and lower(t.name)=lower(coalesce(x->>'name',x#>>'{}')))) then raise exception 'Tag could not be saved';end if;
 return result;
end $function$
;
CREATE OR REPLACE FUNCTION public.rt_chat_config(account_id uuid, slot_name text, known bigint DEFAULT '-1'::integer, changes jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=auth.uid(); secret text; v bigint; data bytea;
begin
 if uid is null or uid is distinct from account_id or slot_name is null or
 slot_name not in ('options','rules','list','plugins','character_tags') and slot_name !~ '^prompt:[a-f0-9-]{36}$' then raise exception 'Invalid account or setting';end if;
 select version,payload into v,data from rt_private.chat_config where account=uid and slot=slot_name;
 v:=coalesce(v,0);
 if changes is null and (known=v or v=0) then return jsonb_build_object('version',v);end if;
 select decrypted_secret into strict secret from vault.decrypted_secrets where name='rt_chat_config_v1';
 if changes is null then
 return jsonb_build_object('version',v,'value',extensions.pgp_sym_decrypt(data,secret)::jsonb);
 end if;
 if v<>known then return jsonb_build_object('conflict',true);end if;
 if jsonb_typeof(changes)<>'object' or octet_length(changes::text)>16777216 then raise exception 'Invalid settings size';end if;
 insert into rt_private.chat_config as cfg(account,slot,version,payload)
 values(uid,slot_name,known+1,extensions.pgp_sym_encrypt(changes::text,secret,'cipher-algo=aes256,compress-algo=2,compress-level=6'))
 on conflict(account,slot) do update set version=excluded.version,payload=excluded.payload where cfg.version=known
 returning version into v;
 if not found then return jsonb_build_object('conflict',true);end if;
 return jsonb_build_object('version',v);
end $function$
;
-- Only metadata is made available, never the hidden definition.
create or replace function public.rt_definition_token_counts(cid uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('scenario',n.scenario,'personality',n.personality,'greetings',n.greetings,'examples',n.examples,
 'permanent',n.scenario+n.personality,'total',n.scenario+n.personality+n.greetings+n.examples)
 from public.characters c join public.character_definitions d on d.character_id=c.id
 cross join lateral (
 select (select case when v='' then 0 else greatest(1,round(length(v)::numeric/4)::int) end from (select trim(regexp_replace(coalesce(d.scenario,''),'^[[:space:]]+|[[:space:]]+$','','g')) v) s) scenario,
 (select case when v='' then 0 else greatest(1,round(length(v)::numeric/4)::int) end from (select trim(regexp_replace(coalesce(d.personality,''),'^[[:space:]]+|[[:space:]]+$','','g')) v) s) personality,
 (select case when v='' then 0 else greatest(1,round(length(v)::numeric/4)::int) end from (select trim(regexp_replace(coalesce(d.greetings->>0,''),'^[[:space:]]+|[[:space:]]+$','','g')) v) s) greetings,
 (select case when v='' then 0 else greatest(1,round(length(v)::numeric/4)::int) end from (select trim(regexp_replace(coalesce(d.examples#>>'{}',''),'^[[:space:]]+|[[:space:]]+$','','g')) v) s) examples
 ) n
 where c.id=cid and ((c.is_public and (c.publish_at is null or c.publish_at<=now())) or c.user_id=auth.uid())
$$;
revoke all on function public.rt_definition_token_counts(uuid) from public;
grant execute on function public.rt_definition_token_counts(uuid) to anon,authenticated;
