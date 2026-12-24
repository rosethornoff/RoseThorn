-- Staff shop management: archive rather than erase already acquired cosmetics.
alter table public.rt_shop_products add column if not exists archived_at timestamptz;
create table if not exists rt_private.shop_staff_audit (
 id bigint generated always as identity primary key,
 actor_id uuid not null,
 recipient_id uuid,
 action text not null check(action in ('grant','credit','revoke','archive')),
 product_id text,
 amount bigint,
 occurred_at timestamptz not null default now()
);
alter table rt_private.shop_staff_audit enable row level security;
revoke all on rt_private.shop_staff_audit from public, anon, authenticated;

create or replace function rt_private.shop_staff_check() returns void
 language plpgsql stable security invoker set search_path=''
as $$begin
 if auth.uid() is null or not public.rt_admin() or public.rt_frozen(auth.uid()) then
  raise exception 'Moderator access required' using errcode='42501';
 end if;
end$$;
revoke all on function rt_private.shop_staff_check() from public,anon,authenticated;
grant execute on function rt_private.shop_staff_check() to authenticated;

create or replace function rt_private.shop_staff_user(p_user_id uuid) returns jsonb
 language plpgsql stable security definer set search_path=''
as $$begin
 perform rt_private.shop_staff_check();
 if not exists(select 1 from public.profiles where id=p_user_id) then raise exception 'Recipient not found';end if;
 return jsonb_build_object('balance',coalesce((select balance from public.rt_shop_wallets where user_id=p_user_id),0),
 'items',coalesce((select jsonb_agg(to_jsonb(p)||jsonb_build_object('equipped',case when p.category='avatars' then exists(select 1 from public.rt_shop_avatar_inventory a where a.user_id=p_user_id and a.product_id=p.id and a.equipped) else exists(select 1 from public.rt_shop_equipped e where e.user_id=p_user_id and e.product_id=p.id) end) order by p.created_at desc) from public.rt_shop_owned o join public.rt_shop_products p on p.id=o.product_id where o.user_id=p_user_id),'[]'::jsonb));
end$$;
create or replace function rt_private.shop_staff_credit(p_user_id uuid,p_amount bigint) returns bigint
 language plpgsql security definer set search_path=''
as $$declare funds bigint;begin
 perform rt_private.shop_staff_check();
 if p_amount is null or p_amount not between 1 and 1000000000 then raise exception 'Invalid amount';end if;
 if not exists(select 1 from public.profiles where id=p_user_id) then raise exception 'Recipient not found';end if;
 insert into public.rt_shop_wallets(user_id) values(p_user_id) on conflict do nothing;
 update public.rt_shop_wallets set balance=balance+p_amount where user_id=p_user_id and balance<=9007199254740991-p_amount returning balance into funds;
 if not found then raise exception 'Balance limit exceeded';end if;
 insert into rt_private.shop_staff_audit(actor_id,recipient_id,action,amount) values(auth.uid(),p_user_id,'credit',p_amount);
 if p_user_id<>auth.uid() then insert into public.notifications(user_id,kind,payload) values(p_user_id,'shop_credit',jsonb_build_object('message','You received '||p_amount||' Thorns from moderation.'));end if;
 return funds;
end$$;
create or replace function rt_private.shop_staff_revoke(p_user_id uuid,p_product_id text) returns boolean
 language plpgsql security definer set search_path=''
as $$declare item public.rt_shop_products%rowtype; ids text[];begin
 perform rt_private.shop_staff_check();
 if not exists(select 1 from public.profiles where id=p_user_id) then raise exception 'Recipient not found';end if;
 insert into public.rt_shop_wallets(user_id) values(p_user_id) on conflict do nothing;
 perform 1 from public.rt_shop_wallets where user_id=p_user_id for update;
 select p.* into item from public.rt_shop_owned o join public.rt_shop_products p on p.id=o.product_id where o.user_id=p_user_id and p.id=p_product_id;
 if not found then raise exception 'Product is not owned';end if;
 select array_agg(id) into ids from public.rt_shop_products where id=item.id or (item.category='bundles' and bundle_id=item.id) or (item.bundle_id is not null and id=item.bundle_id);
 delete from public.rt_shop_equipped where user_id=p_user_id and product_id=any(ids);
 delete from public.rt_shop_avatar_inventory where user_id=p_user_id and product_id=any(ids);
 delete from public.rt_shop_owned where user_id=p_user_id and product_id=any(ids);
 insert into rt_private.shop_staff_audit(actor_id,recipient_id,action,product_id) values(auth.uid(),p_user_id,'revoke',p_product_id);
 return true;
end$$;
create or replace function rt_private.shop_staff_archive(p_product_id text) returns boolean
 language plpgsql security definer set search_path=''
as $$declare item public.rt_shop_products%rowtype;begin
 perform rt_private.shop_staff_check();
 select * into item from public.rt_shop_products where id=p_product_id and archived_at is null for update;
 if not found then raise exception 'Product not found';end if;
 update public.rt_shop_products set published=false,archived_at=now(),bundle_active=case when item.bundle_id is not null then false else bundle_active end
 where id=item.id or (item.category='bundles' and bundle_id=item.id);
 if item.bundle_id is not null and not exists(select 1 from public.rt_shop_products where bundle_id=item.bundle_id and published and bundle_active and archived_at is null) then
  update public.rt_shop_products set published=false where id=item.bundle_id;
 end if;
 delete from public.rt_shop_wishlist w where exists(select 1 from public.rt_shop_products p where p.id=w.item_id and p.archived_at is not null and (p.id=item.id or p.bundle_id=item.id));
 insert into rt_private.shop_staff_audit(actor_id,action,product_id) values(auth.uid(),'archive',p_product_id);
 return true;
end$$;
-- Narrow API wrappers. Only staff sessions pass the internal authorization check.
revoke all on function rt_private.shop_staff_user(uuid) from public,anon,authenticated;
grant execute on function rt_private.shop_staff_user(uuid) to authenticated;
create or replace function public.rt_shop_staff_user(p_user_id uuid) returns jsonb language sql security invoker set search_path='' as $$select rt_private.shop_staff_user(p_user_id)$$;
revoke all on function public.rt_shop_staff_user(uuid) from public,anon,authenticated;
grant execute on function public.rt_shop_staff_user(uuid) to authenticated;
revoke all on function rt_private.shop_staff_credit(uuid,bigint) from public,anon,authenticated;
grant execute on function rt_private.shop_staff_credit(uuid,bigint) to authenticated;
create or replace function public.rt_shop_staff_credit(p_user_id uuid,p_amount bigint) returns bigint language sql security invoker set search_path='' as $$select rt_private.shop_staff_credit(p_user_id,p_amount)$$;
revoke all on function public.rt_shop_staff_credit(uuid,bigint) from public,anon,authenticated;
grant execute on function public.rt_shop_staff_credit(uuid,bigint) to authenticated;
revoke all on function rt_private.shop_staff_revoke(uuid,text) from public,anon,authenticated;
grant execute on function rt_private.shop_staff_revoke(uuid,text) to authenticated;
create or replace function public.rt_shop_staff_revoke(p_user_id uuid,p_product_id text) returns boolean language sql security invoker set search_path='' as $$select rt_private.shop_staff_revoke(p_user_id,p_product_id)$$;
revoke all on function public.rt_shop_staff_revoke(uuid,text) from public,anon,authenticated;
grant execute on function public.rt_shop_staff_revoke(uuid,text) to authenticated;
revoke all on function rt_private.shop_staff_archive(text) from public,anon,authenticated;
grant execute on function rt_private.shop_staff_archive(text) to authenticated;
create or replace function public.rt_shop_staff_archive(p_product_id text) returns boolean language sql security invoker set search_path='' as $$select rt_private.shop_staff_archive(p_product_id)$$;
revoke all on function public.rt_shop_staff_archive(text) from public,anon,authenticated;
grant execute on function public.rt_shop_staff_archive(text) to authenticated;
CREATE OR REPLACE FUNCTION public.rt_shop_save_bundle(p_id text, p_bundle jsonb, p_parts jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare bid text; part jsonb; cat text; cats text[]:='{}'; pub boolean; feat boolean;
begin
 if auth.uid() is null or not public.rt_admin() or public.rt_frozen(auth.uid()) then raise exception 'Moderator access required' using errcode='42501';end if;
 if jsonb_typeof(p_bundle)<>'object' or jsonb_typeof(p_parts)<>'array' or jsonb_array_length(p_parts) not between 1 and 5 then raise exception 'Invalid bundle';end if;
 pub:=coalesce((p_bundle->>'published')::boolean,false);feat:=coalesce((p_bundle->>'featured')::boolean,false);
 if p_id is null then
  insert into public.rt_shop_products(category,name,price,description,image_url,published,featured)
  values('bundles',btrim(p_bundle->>'name'),(p_bundle->>'price')::integer,coalesce(p_bundle->>'description',''),coalesce(p_bundle->>'image_url',''),pub,feat) returning id into bid;
 else
  select id into bid from public.rt_shop_products where id=p_id and category='bundles' and bundle_id is null and archived_at is null for update;
  if bid is null then raise exception 'Bundle not found';end if;
  update public.rt_shop_products set name=btrim(p_bundle->>'name'),price=(p_bundle->>'price')::integer,description=coalesce(p_bundle->>'description',''),image_url=coalesce(p_bundle->>'image_url',''),published=pub,featured=feat,asset_url='' where id=bid;
 end if;
 for part in select value from jsonb_array_elements(p_parts) loop
  cat:=part->>'category';
  if cat is null or cat not in ('avatars','cards','effects','nameplates','notifications') or cat=any(cats) then raise exception 'Invalid or duplicate component';end if;
  cats:=array_append(cats,cat);
  if pub and ((cat='avatars' and (coalesce(part->>'avatar_square_url','')='' or coalesce(part->>'avatar_round_url','')='')) or (cat='cards' and coalesce(part->>'asset_url','')='' and btrim(coalesce(part->>'style_css','')||coalesce(part->>'style_html',''))='') or (cat in ('effects','nameplates','notifications') and btrim(coalesce(part->>'style_css','')||coalesce(part->>'style_html',''))='')) then raise exception 'Missing component asset or code';end if;
  insert into public.rt_shop_products(category,name,price,description,image_url,asset_url,avatar_square_url,avatar_round_url,style_html,style_css,featured,published,bundle_id,bundle_active)
  values(cat,btrim(part->>'name'),(part->>'price')::integer,coalesce(part->>'description',''),coalesce(part->>'image_url',''),case when cat='cards' then coalesce(part->>'asset_url','') else '' end,
  case when cat='avatars' then coalesce(part->>'avatar_square_url','') else '' end,case when cat='avatars' then coalesce(part->>'avatar_round_url','') else '' end,
  case when cat in ('cards','effects','nameplates','notifications') then coalesce(part->>'style_html','') else '' end,case when cat in ('cards','effects','nameplates','notifications') then coalesce(part->>'style_css','') else '' end,feat,pub,bid,true)
  on conflict(bundle_id,category) do update set name=excluded.name,price=excluded.price,description=excluded.description,image_url=excluded.image_url,archived_at=null,asset_url=excluded.asset_url,avatar_square_url=excluded.avatar_square_url,avatar_round_url=excluded.avatar_round_url,style_html=excluded.style_html,style_css=excluded.style_css,featured=excluded.featured,published=excluded.published,bundle_active=true;
 end loop;
 update public.rt_shop_products set published=false,bundle_active=false where bundle_id=bid and not(category=any(cats));
 return bid;
end $function$;
CREATE OR REPLACE FUNCTION public.rt_shop_acquire(p_product_id text, p_recipient uuid DEFAULT NULL::uuid)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=auth.uid(); recipient uuid; item public.rt_shop_products%rowtype; funds bigint; granting boolean:=p_recipient is not null; granted_count integer;
begin
 if uid is null or public.rt_frozen(uid) then raise exception 'Not permitted' using errcode='42501';end if;
 if granting and not public.rt_admin() then raise exception 'Moderator access required' using errcode='42501';end if;
 recipient:=coalesce(p_recipient,uid);
 if not exists(select 1 from public.profiles where id=recipient) then raise exception 'Recipient not found';end if;
 select * into item from public.rt_shop_products where id=p_product_id and (published or granting) and bundle_active and archived_at is null for share;
 if not found or (item.category='bundles' and not exists(select 1 from public.rt_shop_products where bundle_id=item.id and (published or granting) and bundle_active and archived_at is null)) or (item.category='avatars' and (item.avatar_square_url='' or item.avatar_round_url='')) or (item.category='cards' and item.asset_url='' and btrim(item.style_html||item.style_css)='') or (item.category in ('effects','nameplates','notifications') and item.style_html='' and item.style_css='') then raise exception 'Product unavailable';end if;
 if item.category='bundles' and exists(select 1 from public.rt_shop_products p where p.bundle_id=item.id and (p.published or granting) and p.bundle_active and p.archived_at is null and ((p.category='avatars' and (p.avatar_square_url='' or p.avatar_round_url='')) or (p.category='cards' and p.asset_url='' and btrim(p.style_html||p.style_css)='') or (p.category in ('effects','nameplates','notifications') and btrim(p.style_html||p.style_css)=''))) then raise exception 'Incomplete bundle';end if;
 insert into public.rt_shop_wallets(user_id) values(recipient) on conflict do nothing;
 select balance into funds from public.rt_shop_wallets where user_id=recipient for update;
 if not granting then
  if exists(select 1 from public.rt_shop_owned where user_id=recipient and product_id=item.id) then raise exception 'Already owned';end if;
  if funds<item.price then raise exception 'Not enough Thorns';end if;
  update public.rt_shop_wallets set balance=balance-item.price where user_id=recipient returning balance into funds;
 end if;
 insert into public.rt_shop_owned(user_id,product_id)
 select recipient,id from public.rt_shop_products where id=item.id or (item.category='bundles' and bundle_id=item.id and (published or granting) and bundle_active and archived_at is null)
 on conflict do nothing;
 get diagnostics granted_count = row_count;
 insert into public.rt_shop_avatar_inventory(user_id,product_id)
 select recipient,id from public.rt_shop_products where category='avatars' and (id=item.id or (item.category='bundles' and bundle_id=item.id and (published or granting) and bundle_active and archived_at is null))
 on conflict do nothing;
 if granting and granted_count>0 then
   insert into rt_private.shop_staff_audit(actor_id,recipient_id,action,product_id) values(uid,recipient,'grant',item.id);
   if recipient<>uid then insert into public.notifications(user_id,kind,payload) values(recipient,'shop_gift',jsonb_build_object('message','You received '||item.name||' as a gift from moderation.')); end if;
 end if;
 return case when granting then 0 else funds end;
end $function$;

-- Include a bounded, plain-text excerpt only in comment/reply notices.
create or replace function rt_private.notice_comment_excerpt(body text,media text) returns text
 language sql immutable set search_path='' as $$
 select case when btrim(replace(coalesce(body,''),chr(8203),''))<>'' then left(btrim(replace(body,chr(8203),'')),280) when coalesce(media,'')<>'' then 'GIF / sticker' else '' end
 $$;
revoke all on function rt_private.notice_comment_excerpt(text,text) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION rt_metrics.social_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor text; recipient uuid; label text; msg text; cid uuid; pid uuid; target text; parent_user uuid; excerpt text; comment_id uuid;
begin
 select username into actor from public.profiles where id=new.user_id;
 if tg_table_name='characters' then
   if not new.is_public then
     delete from rt_private.character_release_queue where character_id=new.id;
     return new;
   end if;
   if new.publish_at>now() then
     if tg_op='INSERT' or not old.is_public or old.publish_at is distinct from new.publish_at then
       insert into rt_private.character_release_queue(character_id,due_at) values(new.id,new.publish_at)
       on conflict(character_id) do update set due_at=excluded.due_at;
       perform rt_private.character_release_notice(new.id,false);
     end if;
     return new;
   end if;
   delete from rt_private.character_release_queue where character_id=new.id;
   if found then perform rt_private.character_release_notice(new.id,true);return new;end if;
   if tg_op='UPDATE' and old.is_public and coalesce(old.publish_at,now())<=now() then
     if row(new.name,new.chat_name,new.bio_html,new.avatar_url,new.banner_url,new.rating_type,new.card_color) is distinct from
        row(old.name,old.chat_name,old.bio_html,old.avatar_url,old.banner_url,old.rating_type,old.card_color) then
       insert into public.notifications(user_id,kind,payload)
       select f.user_id,'character_updated',jsonb_build_object('message','@'||actor||' updated '||new.name,'characterId',new.id,'author',actor)
       from public.follows f where f.creator_id=new.user_id and f.user_id<>new.user_id
         and not exists(select 1 from public.notifications n where n.user_id=f.user_id and n.kind='character_updated' and n.payload->>'characterId'=new.id::text and n.created_at>now()-interval '10 minutes');
     end if;
     return new;
   end if;
   cid:=new.id;msg:=' published a character: '||new.name;
   insert into public.notifications(user_id,kind,payload)
   select f.user_id,'characters',jsonb_build_object('message','@'||actor||msg,'characterId',cid,'author',actor)
    from public.follows f where f.creator_id=new.user_id and f.user_id<>new.user_id;
   return new;
 elsif tg_table_name='posts' then
   if not new.is_public or new.publish_at>now() then return new; end if;
   if tg_op='UPDATE' and old.is_public then return new;end if;
   pid:=new.id;msg:=' published a new post.';
   insert into public.notifications(user_id,kind,payload)
    select user_id,'posts',jsonb_build_object('message','@'||actor||msg,'postId',pid,'author',actor) from public.follows where creator_id=new.user_id;
   return new;
 elsif tg_table_name='follows' then recipient:=new.creator_id;target:=actor;msg:=' followed you.';
 elsif tg_table_name in ('character_likes','character_comments') then
   cid:=new.character_id;
   select user_id,name into recipient,label from public.characters where id=cid;
   msg:=case when tg_table_name='character_likes' then ' liked ' else ' commented on ' end || label;
   if tg_table_name='character_comments' then excerpt:=rt_private.notice_comment_excerpt(new.content,new.gif_url);comment_id:=new.id;end if;
 else
   pid:=new.post_id;
   select p.user_id,u.username into recipient,target from public.posts p join public.profiles u on u.id=p.user_id where p.id=pid;
   msg:=case when tg_table_name='post_likes' then ' liked your post.' else ' commented on your post.' end;
   if tg_table_name='post_comments' then
     excerpt:=rt_private.notice_comment_excerpt(new.content,new.gif_url);comment_id:=new.id;
     select user_id into parent_user from public.post_comments where id=new.parent_id and post_id=pid;
     if parent_user is not null and parent_user<>new.user_id then
       insert into public.notifications(user_id,kind,payload) values(parent_user,'reply',jsonb_build_object('message','@'||actor||' replied to your comment.','author',target,'postId',pid,'commentId',comment_id,'commentExcerpt',excerpt));
     end if;
     if parent_user=recipient then return new; end if;
   end if;
 end if;
 if recipient<>new.user_id then
 insert into public.notifications(user_id,kind,payload) values(recipient,tg_table_name,jsonb_build_object('message','@'||actor||msg,'characterId',cid,'postId',pid,'author',target,'commentId',comment_id,'commentExcerpt',excerpt));
 end if;
 return new;
end $function$;
CREATE OR REPLACE FUNCTION rt_private.thread(cid uuid, action text, item uuid, value_text text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=auth.uid(); owner_id uuid; label text; rid uuid; pid uuid; recipient uuid; msg text; k text; pref text; media text; doc jsonb;
begin
 if action is distinct from 'list' and public.rt_frozen(auth.uid()) then raise exception 'Account frozen' using errcode='42501';end if;
select user_id,name into owner_id,label from public.characters where id=cid and (user_id=me or (is_public and coalesce(publish_at,now())<=now()));
if owner_id is null or me is null then raise insufficient_privilege; end if;
if action<>'list' then
 if action='reply_media' then
   doc:=value_text::jsonb; media:=doc->>'gifUrl';value_text:=trim(coalesce(doc->>'text',''));
   if media is null or media !~* '^(https://|data:image/gif;base64,R0lGOD)' or not public.rt_image_limit(media) or length(value_text)>300 then raise exception 'Invalid GIF';end if;
   action:='reply';
 end if;
 select id,user_id into rid,recipient from public.character_comments where character_id=cid and id=item for update;
 if rid is null then
 select e.root,e.actor,e.id into rid,recipient,pid from rt_private.comment_events e join public.character_comments c on c.id=e.root where c.character_id=cid and e.id=item and e.kind='reply' for update of c;
 end if;
 if rid is null then raise insufficient_privilege; end if;
 if action='reply' and length(trim(value_text))<=300 and (length(trim(value_text))>0 or media is not null) then
 msg:=(select '@'||username||' replied to your comment on ' from public.profiles where id=me);pref:='comment-replied';
 elsif action='pin' and value_text in ('','1') and owner_id=me and pid is null then
 msg:='Your comment was pinned on ';pref:='review-pinned';
 elsif action='reaction' and value_text in ('','👍','❤️','🔥','😂','🌹','✨') then
 msg:='Someone reacted to your comment on ';pref:=case when pid is null then 'review-liked' else 'comment-liked' end;
 else raise insufficient_privilege; end if;
 if action<>'reply' then
 delete from rt_private.comment_events where root=rid and actor=me and kind=action and parent is not distinct from pid;
 end if;
 if action='reply' or value_text<>'' then
 insert into rt_private.comment_events(root,parent,actor,kind,body,gif_url) values(rid,pid,me,action,value_text,media);
 k:='character_'||action;
 if recipient<>me and not exists(select from public.rt_preferences where user_id=recipient and prefs->>pref='false') and
 (action='reply' or not exists(select from public.notifications where user_id=recipient and kind=k and payload->>'commentId'=item::text and created_at>now()-interval '30 seconds')) then
 insert into public.notifications(user_id,kind,payload) values(recipient,k,jsonb_build_object('characterId',cid,'commentId',item,'message',msg||label,'commentExcerpt',case when action='reply' then rt_private.notice_comment_excerpt(value_text,media) end));
 end if;
 end if;
end if;
return (select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'root',e.root,'parent',e.parent,'kind',e.kind,'body',e.body,'gifUrl',e.gif_url,'created',e.created_at,'author',case when e.kind='reply' then p.username end,'creator',e.kind='reply' and e.actor=owner_id,'active',e.actor=me) order by e.created_at),'[]') from rt_private.comment_events e join public.character_comments c on c.id=e.root join public.profiles p on p.id=e.actor where c.character_id=cid);
end $function$;
-- Older notices are backfilled only on an exact, unique timestamp/actor/target match.
with possible as (
 select n.id,c.id comment_id,rt_private.notice_comment_excerpt(c.content,c.gif_url) excerpt
 from public.notifications n join public.character_comments c on n.kind='character_comments' and n.payload->>'characterId'=c.character_id::text and n.created_at=c.created_at
 join public.profiles u on u.id=c.user_id and split_part(n.payload->>'message',' ',1)='@'||u.username
 where not (n.payload?'commentExcerpt')
 union all
 select n.id,c.id,rt_private.notice_comment_excerpt(c.content,c.gif_url)
 from public.notifications n join public.post_comments c on n.kind in ('post_comments','reply') and n.payload->>'postId'=c.post_id::text and n.created_at=c.created_at
 join public.profiles u on u.id=c.user_id and split_part(n.payload->>'message',' ',1)='@'||u.username
 where not (n.payload?'commentExcerpt')
 union all
 select n.id,e.id,rt_private.notice_comment_excerpt(e.body,e.gif_url)
 from public.notifications n join rt_private.comment_events e on n.kind='character_reply' and e.kind='reply' and n.payload->>'commentId'=coalesce(e.parent,e.root)::text and n.created_at=e.created_at
 join public.character_comments c on c.id=e.root and n.payload->>'characterId'=c.character_id::text
 join public.profiles u on u.id=e.actor and split_part(n.payload->>'message',' ',1)='@'||u.username
 where not (n.payload?'commentExcerpt')
), unique_matches as (select id,max(excerpt) excerpt from possible group by id having count(*)=1)
update public.notifications n set payload=n.payload||jsonb_build_object('commentExcerpt',m.excerpt) from unique_matches m where n.id=m.id and m.excerpt<>'';
