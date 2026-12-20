-- Return only lorebooks the viewer is permitted to see. Draft contents stay owner-only.
create or replace function rt_metrics.linked_lorebooks(cid uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',s.id,'title',s.name,'themeColor',s.theme_color,'depth',s.message_depth,
   'description',s.description,'updatedAt',s.updated_at,'isPublic',s.is_public,
   'isOwner',s.user_id=auth.uid(),
   'allowCopyDownload',s.is_public and s.allow_copy_download and s.shared_entries is not null,
   'entries',case when s.user_id=auth.uid() then coalesce(d.entries,s.entries,'[]'::jsonb)
                 when s.is_public and s.allow_copy_download then s.shared_entries else null end
 ) order by cs.created_at,s.id),'[]'::jsonb)
 from public.character_scripts cs
 join public.characters c on c.id=cs.character_id
 join public.scripts s on s.id=cs.script_id and s.user_id=c.user_id
 left join public.rt_library_drafts d on d.script_id=s.id and s.user_id=auth.uid()
 where c.id=cid and s.script_type='lorebook'
 and (c.user_id=auth.uid() or (c.is_public and (c.publish_at is null or c.publish_at<=now())))
 and (s.user_id=auth.uid() or (s.is_public and (s.publish_at is null or s.publish_at<=now())));
$$;
revoke all on function rt_metrics.linked_lorebooks(uuid) from public;
grant execute on function rt_metrics.linked_lorebooks(uuid) to anon,authenticated;
create or replace function public.rt_linked_lorebooks(cid uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
 select rt_metrics.linked_lorebooks(cid);
$$;
revoke all on function public.rt_linked_lorebooks(uuid) from public;
grant execute on function public.rt_linked_lorebooks(uuid) to anon,authenticated;

-- Import and assign private copies atomically with the character save.
create or replace function public.rt_save_character_with_lorebooks(cid uuid,doc jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare me uuid:=auth.uid(); result_id uuid; book jsonb; sid uuid;
begin
 if me is null or octet_length(doc::text)>12000000
 or jsonb_typeof(doc->'importedLorebooks') is distinct from 'array'
 or jsonb_array_length(doc->'importedLorebooks')>20 then raise invalid_parameter_value; end if;
 result_id:=public.rt_save_character(cid,doc-'importedLorebooks');
 for book in select value from jsonb_array_elements(doc->'importedLorebooks') loop
   if jsonb_typeof(book->'entries') is distinct from 'array' or jsonb_array_length(book->'entries')>1000
      or nullif(trim(book->>'title'),'') is null then raise invalid_parameter_value;end if;
   sid:=gen_random_uuid();
   perform public.rt_save_library(me,gen_random_uuid(),'script',sid,'create',
     jsonb_build_object('title',left(book->>'title',150),'type','lorebook','description',coalesce(book->>'description',''),
       'themeColor',case when book->>'themeColor' ~ '^#[0-9a-fA-F]{6}$' then book->>'themeColor' else '#C084FC' end,
       'depth',least(100,greatest(1,coalesce((book->>'depth')::int,3))),
       'entries',book->'entries','isPublic',false,'allowCopyDownload',false));
   perform public.rt_save_library(me,gen_random_uuid(),'script',sid,'assign',jsonb_build_object('characterIds',jsonb_build_array(result_id)));
 end loop;
 return result_id;
end;
$$;
revoke all on function public.rt_save_character_with_lorebooks(uuid,jsonb) from public,anon;
grant execute on function public.rt_save_character_with_lorebooks(uuid,jsonb) to authenticated;

-- Preserve existing all-time counts and add actual rolling seven-day counts for spotlight.
create or replace function rt_metrics.activity(ids uuid[], kind text)
returns jsonb language sql stable security definer set search_path = '' as $$
select coalesce(jsonb_object_agg(id,stats),'{}') from (
select c.id, jsonb_build_object(
 'messages',(select count(*) from public.messages m join public.chats h on h.id=m.chat_id where h.character_id=c.id),
 'chats',(select count(*) from public.chats where character_id=c.id),
 'messages7d',(select count(*) from public.messages m join public.chats h on h.id=m.chat_id where h.character_id=c.id and m.created_at>=now()-interval '7 days'),
 'chats7d',(select count(*) from public.chats where character_id=c.id and created_at>=now()-interval '7 days'),
 'likes',(select count(*) from public.character_likes where character_id=c.id),
 'liked',exists(select 1 from public.character_likes where character_id=c.id and user_id=auth.uid())) stats
from public.characters c where kind='character' and c.id=any(ids)
and (c.user_id=auth.uid() or (c.is_public and (c.publish_at is null or c.publish_at<=now())))
union all
select p.id,jsonb_build_object(
 'commentsCount',(select count(*) from public.post_comments where post_id=p.id),
 'likesCount',(select count(*) from public.post_likes where post_id=p.id),
 'likedByViewer',exists(select 1 from public.post_likes where post_id=p.id and user_id=auth.uid()))
from public.posts p where kind='post' and p.id=any(ids) and exists(select from public.profiles where id=auth.uid())
and (p.user_id=auth.uid() or (p.is_public and (p.publish_at is null or p.publish_at<=now())))
) a
$$;

