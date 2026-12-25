-- Persist only changed notification preferences so separate devices and
-- older clients cannot erase newly introduced settings.
create or replace function public.rt_save_preferences(settings jsonb)
returns void
language sql
set search_path to ''
as $function$
  insert into public.rt_preferences as existing(prefs) values(settings)
  on conflict(user_id) do update
    set prefs=existing.prefs || excluded.prefs
$function$;

-- Both new shop event types use the same server-side opt-out filter as the
-- existing inbox. Missing preferences mean enabled.
create or replace function rt_private.filter_activity()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare k text;
begin
 k:=case new.kind
  when 'posts' then 'new-post'
  when 'post_likes' then 'post-like'
  when 'post_comments' then 'post-comment'
  when 'reply' then 'post-reply'
  when 'post_reaction' then 'post-reaction'
  when 'reply_reaction' then 'reply-reaction'
  when 'characters' then 'new-character-created'
  when 'character_comments' then 'new-review-to-creator'
  when 'character_likes' then 'character-favorited'
  when 'follows' then 'new-follower'
  when 'character_countdown' then 'character-scheduled-countdown'
  when 'character_release' then case when new.payload->>'owner'='true' then 'character-scheduled-countdown' else 'new-character-created' end
  when 'character_updated' then 'character-updated'
  when 'community_poll' then 'community-poll-created'
  when 'shop_collection' then 'shop-new-collections'
  when 'shop_gift' then 'shop-gifts'
 end;
 if k is not null and exists(select from public.rt_preferences where user_id=new.user_id and prefs->>k='false') then return null; end if;
 return new;
end
$function$;

-- Exactly one first-publication event per top-level collection, even if it is
-- edited, temporarily hidden, or later published again. No historical broadcast.
create table if not exists rt_private.shop_collection_announcements (
  product_id text primary key references public.rt_shop_products(id) on delete cascade,
  announced_at timestamptz not null default now()
);
alter table rt_private.shop_collection_announcements enable row level security;
revoke all on table rt_private.shop_collection_announcements from public, anon, authenticated;

insert into rt_private.shop_collection_announcements(product_id)
select id from public.rt_shop_products
where category='bundles' and bundle_id is null and published and bundle_active and archived_at is null
on conflict do nothing;

create or replace function rt_private.announce_shop_collection()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
 if new.category <> 'bundles' or new.bundle_id is not null or not new.published
    or not new.bundle_active or new.archived_at is not null then
  return new;
 end if;

 insert into rt_private.shop_collection_announcements(product_id) values(new.id)
 on conflict do nothing;
 if not found then return new; end if;

 insert into public.notifications(user_id,kind,payload)
 select p.id,'shop_collection',jsonb_build_object(
   'message','New collection in the shop: '||new.name||'.',
   'shopProductId',new.id,
   'shopImage',new.image_url
 )
 from public.profiles p
 where not exists(
   select 1 from public.rt_preferences pref
   where pref.user_id=p.id and pref.prefs->>'shop-new-collections'='false'
 );
 return new;
end
$function$;
revoke all on function rt_private.announce_shop_collection() from public, anon, authenticated;

drop trigger if exists rt_shop_collection_published on public.rt_shop_products;
create trigger rt_shop_collection_published
after insert or update of published,bundle_active,archived_at,category,bundle_id
on public.rt_shop_products
for each row execute function rt_private.announce_shop_collection();
