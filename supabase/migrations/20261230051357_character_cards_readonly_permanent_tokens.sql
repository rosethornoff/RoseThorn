-- Add read-only numerical metadata to the existing authorized character activity result.
-- The existing public/owner predicate remains unchanged; no definition text or write permissions are exposed.
CREATE OR REPLACE FUNCTION rt_metrics.activity(ids uuid[], kind text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
select coalesce(jsonb_object_agg(id,stats),'{}') from (
select c.id, jsonb_build_object(
 'messages',counts.messages,
 'permanentTokens',(select public.rt_estimate_character_tokens(d.personality)+public.rt_estimate_character_tokens(d.scenario) from public.character_definitions d where d.character_id=c.id),
 'chats',(select count(*) from public.chats where character_id=c.id),
 'messages7d',counts.messages7d,
 'chats7d',(select count(*) from public.chats where character_id=c.id and created_at>=now()-interval '7 days'),
 'likes',(select count(*) from public.character_likes where character_id=c.id),
 'liked',exists(select 1 from public.character_likes where character_id=c.id and user_id=auth.uid())) stats
from public.characters c
cross join lateral (
 with recursive path as (
  select m.id,m.parent_id,m.chat_id,m.role,m.created_at,h.created_at as chat_created_at
  from public.chats h join public.messages m on m.id=h.active_message and m.chat_id=h.id
  where h.character_id=c.id
  union all
  select m.id,m.parent_id,m.chat_id,m.role,m.created_at,p.chat_created_at
  from path p join public.messages m on m.id=p.parent_id and m.chat_id=p.chat_id
 )
 select count(*) as messages, count(*) filter (
  where p.created_at>=now()-interval '7 days'
   and (p.role is distinct from 'assistant' or
    (case when p.parent_id is null then p.chat_created_at>=now()-interval '7 days'
      else not exists(select 1 from public.messages s where s.chat_id=p.chat_id and s.parent_id=p.parent_id and s.role='assistant' and s.created_at<now()-interval '7 days') end))
 ) as messages7d
 from path p
) counts
where kind='character' and c.id=any(ids)
and (c.user_id=auth.uid() or (c.is_public and (c.publish_at is null or c.publish_at<=now())))
union all
select p.id,jsonb_build_object(
 'commentsCount',(select count(*) from public.post_comments where post_id=p.id),
 'likesCount',(select count(*) from public.post_likes where post_id=p.id),
 'likedByViewer',exists(select 1 from public.post_likes where post_id=p.id and user_id=auth.uid()))
from public.posts p where kind='post' and p.id=any(ids) and exists(select from public.profiles where id=auth.uid())
and (p.user_id=auth.uid() or (p.is_public and (p.publish_at is null or p.publish_at<=now())))
) a
$function$;
CREATE OR REPLACE FUNCTION public.rt_upcoming_cards(author uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce(jsonb_agg(to_jsonb(t) order by t.publish_at),'[]') from (
 select c.id,c.name,c.user_id,c.bio_html,c.created_at,c.updated_at,c.publish_at,c.rating_type,c.card_color,c.is_public,c.total_tokens,
 (select public.rt_estimate_character_tokens(d.personality)+public.rt_estimate_character_tokens(d.scenario) from public.character_definitions d where d.character_id=c.id) permanent_tokens,
 jsonb_build_object('username',p.username,'display_name',p.display_name) profiles,
 (select count(*) filter (where (m.role is distinct from 'assistant' or m.parent_id is not null)) + count(distinct m.chat_id) filter (where m.role='assistant' and m.parent_id is null) from public.messages m join public.chats h on h.id=m.chat_id where h.character_id=c.id) scheduled_messages,
 (select jsonb_agg(jsonb_build_object('position',ct.position,'tags',jsonb_build_object('name',g.name,'emoji',g.emoji,'is_core',g.is_core))) from public.character_tags ct join public.tags g on g.id=ct.tag_id where ct.character_id=c.id) character_tags
 from public.characters c join public.profiles p on p.id=c.user_id
 where c.is_public and c.publish_at>now() and
 ((author is not null and c.user_id=author) or (author is null and c.publish_at<now()+interval '1 day'))
 ) t
$function$;
