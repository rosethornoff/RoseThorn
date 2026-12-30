-- Model-independent estimate, identical to the UTF-8 byte formula in RT.
create or replace function public.rt_estimate_character_tokens(txt text)
returns integer language sql immutable security invoker set search_path='' as $$
 select case when v='' then 0 else greatest(1,round(octet_length(v)::numeric/4)::integer) end
 from (select btrim(replace(replace(coalesce(txt,''),chr(13)||chr(10),chr(10)),chr(13),chr(10)),
 chr(9)||chr(10)||chr(11)||chr(12)||chr(13)||chr(32)||chr(160)||chr(5760)||chr(8192)||chr(8193)||chr(8194)||chr(8195)||chr(8196)||chr(8197)||chr(8198)||chr(8199)||chr(8200)||chr(8201)||chr(8202)||chr(8232)||chr(8233)||chr(8239)||chr(8287)||chr(12288)||chr(65279)) v) s
$$;
revoke all on function public.rt_estimate_character_tokens(text) from public,anon,authenticated;
grant execute on function public.rt_estimate_character_tokens(text) to authenticated;
CREATE OR REPLACE FUNCTION public.rt_definition_token_counts(cid uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('scenario',n.scenario,'personality',n.personality,'greetings',n.greetings,'examples',n.examples,
 'permanent',n.scenario+n.personality,'total',n.scenario+n.personality+n.greetings+n.examples)
 from public.characters c join public.character_definitions d on d.character_id=c.id
 cross join lateral (
 select public.rt_estimate_character_tokens(d.scenario) scenario,
 public.rt_estimate_character_tokens(d.personality) personality,
 public.rt_estimate_character_tokens(d.greetings->>0) greetings,
 public.rt_estimate_character_tokens(d.examples#>>'{}') examples
 ) n
 where c.id=cid and ((c.is_public and (c.publish_at is null or c.publish_at<=now())) or c.user_id=auth.uid())
$function$;
revoke all on function public.rt_definition_token_counts(uuid) from public;
grant execute on function public.rt_definition_token_counts(uuid) to anon,authenticated;
CREATE OR REPLACE FUNCTION public.rt_upcoming_cards(author uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce(jsonb_agg(to_jsonb(t) order by t.publish_at),'[]') from (
 select c.id,c.name,c.user_id,c.bio_html,c.created_at,c.updated_at,c.publish_at,c.rating_type,c.card_color,c.is_public,c.total_tokens,
 jsonb_build_object('username',p.username,'display_name',p.display_name) profiles,
 (select count(*) filter (where (m.role is distinct from 'assistant' or m.parent_id is not null)) + count(distinct m.chat_id) filter (where m.role='assistant' and m.parent_id is null) from public.messages m join public.chats h on h.id=m.chat_id where h.character_id=c.id) scheduled_messages,
 (select jsonb_agg(jsonb_build_object('position',ct.position,'tags',jsonb_build_object('name',g.name,'emoji',g.emoji,'is_core',g.is_core))) from public.character_tags ct join public.tags g on g.id=ct.tag_id where ct.character_id=c.id) character_tags
 from public.characters c join public.profiles p on p.id=c.user_id
 where c.is_public and c.publish_at>now() and
 ((author is not null and c.user_id=author) or (author is null and c.publish_at<now()+interval '1 day'))
 ) t
$function$;
-- Keep the existing public total column up to date using the actual definition, not an untrusted client estimate.
create or replace function public.rt_refresh_character_token_count()
returns trigger language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 n:=public.rt_estimate_character_tokens(new.personality)+public.rt_estimate_character_tokens(new.scenario)+
    public.rt_estimate_character_tokens(new.greetings->>0)+public.rt_estimate_character_tokens(new.examples#>>'{}');
 update public.characters set total_tokens=n where id=new.character_id and total_tokens is distinct from n;
 return new;
end $$;
revoke all on function public.rt_refresh_character_token_count() from public,anon,authenticated;
create trigger rt_refresh_definition_tokens after insert or update of personality,scenario,greetings,examples on public.character_definitions for each row execute function public.rt_refresh_character_token_count();
-- Recalculate metadata without rewriting character publication or edit dates.
alter table public.characters disable trigger touch_updated_at;
update public.characters c set total_tokens=n.total from (
 select d.character_id,public.rt_estimate_character_tokens(d.personality)+public.rt_estimate_character_tokens(d.scenario)+
 public.rt_estimate_character_tokens(d.greetings->>0)+public.rt_estimate_character_tokens(d.examples#>>'{}') total from public.character_definitions d
) n where c.id=n.character_id and c.total_tokens is distinct from n.total;
alter table public.characters enable trigger touch_updated_at;

-- Make the star layers loop on their precise texture tile periods.
update public.rt_shop_products
set style_css=replace(replace(replace(replace(replace(replace(style_css,
 'rtStarDrift 22s linear infinite','rtStarDriftDust 22s linear infinite'),
 'rtStarDrift 15s linear infinite','rtStarDriftTwinkle 15s linear infinite'),
 '@keyframes rtStarDrift {','@keyframes rtStarDriftDust {'),
 'from { transform: translate3d(-12px, -200px, 0); }','from { transform: translate3d(0, -200px, 0); }'),
 'to   { transform: translate3d(16px, 200px, 0); }','to   { transform: translate3d(0, 200px, 0); }'),
 '@keyframes rtStarDriftSlow {','@keyframes rtStarDriftTwinkle { from { transform: translate3d(0, -260px, 0); } to { transform: translate3d(0, 260px, 0); } }' || chr(10) || '@keyframes rtStarDriftSlow {')
where category='effects' and name='Stardust' and style_css like '%@keyframes rtStarDrift {%';
update public.rt_shop_products
set style_css=replace(replace(style_css,'from { transform: translate3d(14px, -320px, 0); }','from { transform: translate3d(0, -320px, 0); }'),
 'to   { transform: translate3d(-18px, 320px, 0); }','to   { transform: translate3d(0, 320px, 0); }')
where category='effects' and name='Stardust' and style_css like '%@keyframes rtStarDriftTwinkle%';