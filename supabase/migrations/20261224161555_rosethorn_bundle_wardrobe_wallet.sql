-- Bundle catalog, inventory and real wallet (zero starting balance).
alter table public.rt_shop_products drop constraint rt_shop_products_category_check,
 add constraint rt_shop_products_category_check check(category in ('avatars','cards','effects','nameplates','notifications','bundles')),
 add column bundle_id text references public.rt_shop_products(id) on delete restrict,
 add column bundle_active boolean not null default true,
 add column style_html text not null default '' check(char_length(style_html)<=20000),
 add column style_css text not null default '' check(char_length(style_css)<=30000),
 add constraint shop_bundle_child check(bundle_id is null or (category<>'bundles' and id<>bundle_id)),
 add constraint shop_bundle_component_unique unique(bundle_id,category);
-- Only the bundle RPC writes grouped fields; old clients may still edit legacy independent items.
create or replace function public.rt_shop_save_bundle(p_id text,p_bundle jsonb,p_parts jsonb)
returns text language plpgsql security definer set search_path='' as $$
declare bid text; part jsonb; cat text; cats text[]:='{}'; pub boolean; feat boolean;
begin
 if auth.uid() is null or not public.rt_admin() or public.rt_frozen(auth.uid()) then raise exception 'Moderator access required' using errcode='42501';end if;
 if jsonb_typeof(p_bundle)<>'object' or jsonb_typeof(p_parts)<>'array' or jsonb_array_length(p_parts) not between 1 and 5 then raise exception 'Invalid bundle';end if;
 pub:=coalesce((p_bundle->>'published')::boolean,false);feat:=coalesce((p_bundle->>'featured')::boolean,false);
 if p_id is null then
  insert into public.rt_shop_products(category,name,price,description,image_url,published,featured)
  values('bundles',btrim(p_bundle->>'name'),(p_bundle->>'price')::integer,coalesce(p_bundle->>'description',''),coalesce(p_bundle->>'image_url',''),pub,feat) returning id into bid;
 else
  select id into bid from public.rt_shop_products where id=p_id and category='bundles' and bundle_id is null for update;
  if bid is null then raise exception 'Bundle not found';end if;
  update public.rt_shop_products set name=btrim(p_bundle->>'name'),price=(p_bundle->>'price')::integer,description=coalesce(p_bundle->>'description',''),image_url=coalesce(p_bundle->>'image_url',''),published=pub,featured=feat,asset_url='' where id=bid;
 end if;
 for part in select value from jsonb_array_elements(p_parts) loop
  cat:=part->>'category';
  if cat is null or cat not in ('avatars','cards','effects','nameplates','notifications') or cat=any(cats) then raise exception 'Invalid or duplicate component';end if;
  cats:=array_append(cats,cat);
  if pub and ((cat='avatars' and (coalesce(part->>'avatar_square_url','')='' or coalesce(part->>'avatar_round_url','')='')) or (cat='cards' and coalesce(part->>'asset_url','')='') or (cat in ('effects','nameplates','notifications') and btrim(coalesce(part->>'style_css','')||coalesce(part->>'style_html',''))='')) then raise exception 'Missing component asset or code';end if;
  insert into public.rt_shop_products(category,name,price,description,image_url,asset_url,avatar_square_url,avatar_round_url,style_html,style_css,featured,published,bundle_id,bundle_active)
  values(cat,btrim(part->>'name'),(part->>'price')::integer,'','',case when cat='cards' then coalesce(part->>'asset_url','') else '' end,
  case when cat='avatars' then coalesce(part->>'avatar_square_url','') else '' end,case when cat='avatars' then coalesce(part->>'avatar_round_url','') else '' end,
  case when cat in ('effects','nameplates','notifications') then coalesce(part->>'style_html','') else '' end,case when cat in ('effects','nameplates','notifications') then coalesce(part->>'style_css','') else '' end,feat,pub,bid,true)
  on conflict(bundle_id,category) do update set name=excluded.name,price=excluded.price,asset_url=excluded.asset_url,avatar_square_url=excluded.avatar_square_url,avatar_round_url=excluded.avatar_round_url,style_html=excluded.style_html,style_css=excluded.style_css,featured=excluded.featured,published=excluded.published,bundle_active=true;
 end loop;
 update public.rt_shop_products set published=false,bundle_active=false where bundle_id=bid and not(category=any(cats));
 return bid;
end $$;
revoke all on function public.rt_shop_save_bundle(text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.rt_shop_save_bundle(text,jsonb,jsonb) to authenticated;

create table public.rt_shop_wallets (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 balance bigint not null default 0 check(balance>=0)
);
create table public.rt_shop_owned (
 user_id uuid not null references public.profiles(id) on delete cascade,
 product_id text not null references public.rt_shop_products(id) on delete restrict,
 acquired_at timestamptz not null default now(), primary key(user_id,product_id)
);
create table public.rt_shop_equipped (
 user_id uuid not null references public.profiles(id) on delete cascade,
 category text not null check(category in ('cards','effects','notifications','nameplates')),
 product_id text not null references public.rt_shop_products(id) on delete restrict,
 primary key(user_id,category), foreign key(user_id,product_id) references public.rt_shop_owned(user_id,product_id)
);
alter table public.rt_shop_wallets enable row level security;
alter table public.rt_shop_owned enable row level security;
alter table public.rt_shop_equipped enable row level security;
revoke all on public.rt_shop_wallets,public.rt_shop_owned,public.rt_shop_equipped from public,anon,authenticated;
grant select on public.rt_shop_wallets,public.rt_shop_owned,public.rt_shop_equipped to authenticated;
grant select,insert,update,delete on public.rt_shop_wallets,public.rt_shop_owned,public.rt_shop_equipped to service_role;
create policy wallet_owner_read on public.rt_shop_wallets for select to authenticated using(user_id=(select auth.uid()));
create policy shop_owned_read on public.rt_shop_owned for select to authenticated using(user_id=(select auth.uid()));
create policy shop_equipped_owner_read on public.rt_shop_equipped for select to authenticated using(user_id=(select auth.uid()));
insert into public.rt_shop_owned(user_id,product_id) select user_id,product_id from public.rt_shop_avatar_inventory on conflict do nothing;

-- Central transaction for purchases and moderator grants. All grants are FROM the server catalog.
create function public.rt_shop_acquire(p_product_id text,p_recipient uuid default null)
returns bigint language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); recipient uuid; item public.rt_shop_products%rowtype; funds bigint; granting boolean:=p_recipient is not null;
begin
 if uid is null or public.rt_frozen(uid) then raise exception 'Not permitted' using errcode='42501';end if;
 if granting and not public.rt_admin() then raise exception 'Moderator access required' using errcode='42501';end if;
 recipient:=coalesce(p_recipient,uid);
 if not exists(select 1 from public.profiles where id=recipient) then raise exception 'Recipient not found';end if;
 select * into item from public.rt_shop_products where id=p_product_id and published and bundle_active for share;
 if not found or (item.category='bundles' and not exists(select 1 from public.rt_shop_products where bundle_id=item.id and published and bundle_active)) or (item.category='avatars' and (item.avatar_square_url='' or item.avatar_round_url='')) or (item.category='cards' and item.asset_url='') or (item.category in ('effects','nameplates','notifications') and item.style_html='' and item.style_css='') then raise exception 'Product unavailable';end if;
 insert into public.rt_shop_wallets(user_id) values(recipient) on conflict do nothing;
 select balance into funds from public.rt_shop_wallets where user_id=recipient for update;
 if not granting then
  if exists(select 1 from public.rt_shop_owned where user_id=recipient and product_id=item.id) then raise exception 'Already owned';end if;
  if funds<item.price then raise exception 'Not enough Thorns';end if;
  update public.rt_shop_wallets set balance=balance-item.price where user_id=recipient returning balance into funds;
 end if;
 insert into public.rt_shop_owned(user_id,product_id)
 select recipient,id from public.rt_shop_products where id=item.id or (item.category='bundles' and bundle_id=item.id and published and bundle_active)
 on conflict do nothing;
 insert into public.rt_shop_avatar_inventory(user_id,product_id)
 select recipient,id from public.rt_shop_products where category='avatars' and (id=item.id or (item.category='bundles' and bundle_id=item.id and published and bundle_active))
 on conflict do nothing;
 return case when granting then 0 else funds end;
end $$;
revoke all on function public.rt_shop_acquire(text,uuid) from public,anon,authenticated;
grant execute on function public.rt_shop_acquire(text,uuid) to authenticated;

-- Private wardrobe retrieval, including previously bought products that have been delisted.
create function public.rt_shop_wardrobe()
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('balance',coalesce((select balance from public.rt_shop_wallets where user_id=auth.uid()),0),
 'items',coalesce((select jsonb_agg(to_jsonb(p)||jsonb_build_object('equipped',case when p.category='avatars' then exists(select 1 from public.rt_shop_avatar_inventory a where a.user_id=auth.uid() and a.product_id=p.id and a.equipped) else exists(select 1 from public.rt_shop_equipped e where e.user_id=auth.uid() and e.product_id=p.id) end) order by p.created_at desc) from public.rt_shop_owned o join public.rt_shop_products p on p.id=o.product_id where o.user_id=auth.uid()),'[]'::jsonb))
$$;
revoke all on function public.rt_shop_wardrobe() from public,anon,authenticated;
grant execute on function public.rt_shop_wardrobe() to authenticated;

create function public.rt_shop_apply(p_product_id text,p_category text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); item public.rt_shop_products%rowtype; part public.rt_shop_products%rowtype;
begin
 if uid is null or public.rt_frozen(uid) then raise exception 'Not permitted' using errcode='42501';end if;
 insert into public.rt_shop_wallets(user_id) values(uid) on conflict do nothing;
 perform 1 from public.rt_shop_wallets where user_id=uid for update;
 if p_product_id is null then
  if p_category not in ('avatars','cards','effects','notifications','nameplates') then raise exception 'Invalid category';end if;
  if p_category='avatars' then update public.rt_shop_avatar_inventory set equipped=false where user_id=uid and equipped;
  else delete from public.rt_shop_equipped where user_id=uid and category=p_category;end if;
  return true;
 end if;
 select p.* into item from public.rt_shop_owned o join public.rt_shop_products p on p.id=o.product_id where o.user_id=uid and p.id=p_product_id;
 if not found then raise exception 'Product is not owned' using errcode='42501';end if;
 for part in select p.* from public.rt_shop_owned o join public.rt_shop_products p on p.id=o.product_id where o.user_id=uid and (p.id=item.id or (item.category='bundles' and p.bundle_id=item.id and p.bundle_active)) and p.category<>'bundles' loop
  if part.category='avatars' then
   update public.rt_shop_avatar_inventory set equipped=false where user_id=uid and equipped;
   insert into public.rt_shop_avatar_inventory(user_id,product_id,equipped) values(uid,part.id,true) on conflict(user_id,product_id) do update set equipped=true;
  else
   insert into public.rt_shop_equipped(user_id,category,product_id) values(uid,part.category,part.id) on conflict(user_id,category) do update set product_id=excluded.product_id;
  end if;
 end loop;
 return true;
end $$;
revoke all on function public.rt_shop_apply(text,text) from public,anon,authenticated;
grant execute on function public.rt_shop_apply(text,text) to authenticated;

-- Only equipped cosmetics are public, not inventory or balance.
create function public.rt_shop_public_equipped(requested text[])
returns table(user_id uuid,username text,category text,product_id text,asset_url text,style_html text,style_css text)
language sql stable security definer set search_path='' as $$
 select u.id,u.username,e.category,p.id,p.asset_url,p.style_html,p.style_css
 from public.rt_shop_equipped e join public.profiles u on u.id=e.user_id join public.rt_shop_products p on p.id=e.product_id
 where cardinality(requested) between 1 and 100 and (u.id::text=any(requested) or lower(u.username)=any(requested))
$$;
revoke all on function public.rt_shop_public_equipped(text[]) from public,anon,authenticated;
grant execute on function public.rt_shop_public_equipped(text[]) to anon,authenticated;

-- Delisting an already-owned avatar frame does not remove its visual decoration.
create or replace function public.rt_shop_avatar_frames(requested text[])
returns table(user_id uuid,username text,square_url text,round_url text)
language sql stable security definer set search_path='' as $$
 select i.user_id,u.username,p.avatar_square_url,p.avatar_round_url
 from public.rt_shop_avatar_inventory i join public.profiles u on u.id=i.user_id join public.rt_shop_products p on p.id=i.product_id
 where i.equipped and p.category='avatars' and p.avatar_square_url<>'' and p.avatar_round_url<>''
 and coalesce(cardinality(requested),0) between 1 and 100 and (i.user_id::text=any(requested) or lower(u.username)=any(requested))
$$;
