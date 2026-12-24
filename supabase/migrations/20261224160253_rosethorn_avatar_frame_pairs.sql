-- One avatar decoration SKU contains a square frame and a round frame.
alter table public.rt_shop_products
  add column avatar_square_url text not null default '' check (char_length(avatar_square_url)<=2048 and (avatar_square_url='' or avatar_square_url ~ '^https://[^[:space:]''"<>]+$')),
  add column avatar_round_url text not null default '' check (char_length(avatar_round_url)<=2048 and (avatar_round_url='' or avatar_round_url ~ '^https://[^[:space:]''"<>]+$')),
  add constraint shop_avatar_pair check (category<>'avatars' or not published or ((avatar_square_url='')=(avatar_round_url='')));
grant insert (avatar_square_url,avatar_round_url) on public.rt_shop_products to authenticated;
grant update (avatar_square_url,avatar_round_url) on public.rt_shop_products to authenticated;

-- One inventory row grants both shapes. Only a trusted purchase service can create it.
create table public.rt_shop_avatar_inventory (
  user_id uuid not null references public.profiles(id) on delete cascade,
  product_id text not null references public.rt_shop_products(id) on delete restrict,
  equipped boolean not null default false,
  primary key(user_id,product_id)
);
create unique index rt_shop_one_avatar_equipped on public.rt_shop_avatar_inventory(user_id) where equipped;
alter table public.rt_shop_avatar_inventory enable row level security;
revoke all on public.rt_shop_avatar_inventory from public,anon,authenticated;
grant select on public.rt_shop_avatar_inventory to anon,authenticated;
grant update(equipped) on public.rt_shop_avatar_inventory to authenticated;
grant select,insert,update,delete on public.rt_shop_avatar_inventory to service_role;
create policy avatar_inventory_public_equipped on public.rt_shop_avatar_inventory for select to anon,authenticated using (equipped);
create policy avatar_inventory_owner_read on public.rt_shop_avatar_inventory for select to authenticated using ((select auth.uid())=user_id);
create policy avatar_inventory_owner_equip on public.rt_shop_avatar_inventory for update to authenticated
using ((select auth.uid())=user_id and not (select public.rt_frozen(auth.uid())))
with check ((select auth.uid())=user_id and not (select public.rt_frozen(auth.uid())) and
 (not equipped or exists(select 1 from public.rt_shop_products p where p.id=product_id and p.category='avatars' and p.published and p.avatar_square_url<>'' and p.avatar_round_url<>'')));

create function public.rt_shop_equip_avatar(p_product_id text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare uid uuid:=auth.uid();
begin
  if uid is null or public.rt_frozen(uid) then raise exception 'Not permitted' using errcode='42501';end if;
  perform 1 from public.rt_shop_avatar_inventory where user_id=uid for update;
  if p_product_id is not null and not exists(
    select 1 from public.rt_shop_avatar_inventory i join public.rt_shop_products p on p.id=i.product_id
    where i.user_id=uid and i.product_id=p_product_id and p.category='avatars' and p.published and p.avatar_square_url<>'' and p.avatar_round_url<>''
  ) then raise exception 'Avatar decoration is not owned or unavailable' using errcode='42501';end if;
  update public.rt_shop_avatar_inventory set equipped=false where user_id=uid and equipped;
  if p_product_id is not null then
    update public.rt_shop_avatar_inventory set equipped=true where user_id=uid and product_id=p_product_id;
  end if;
  return true;
end $$;
revoke all on function public.rt_shop_equip_avatar(text) from public,anon,authenticated;
grant execute on function public.rt_shop_equip_avatar(text) to authenticated;

-- The public display endpoint returns only the selected, equipped decoration, not ownership history.
create function public.rt_shop_avatar_frames(requested text[])
returns table(user_id uuid,username text,square_url text,round_url text)
language sql stable security invoker set search_path='' as $$
  select i.user_id,u.username,p.avatar_square_url,p.avatar_round_url
  from public.rt_shop_avatar_inventory i
  join public.profiles u on u.id=i.user_id
  join public.rt_shop_products p on p.id=i.product_id
  where i.equipped and p.category='avatars' and p.published and p.avatar_square_url<>'' and p.avatar_round_url<>''
  and coalesce(cardinality(requested),0) between 1 and 100
  and (i.user_id::text=any(requested) or lower(u.username)=any(requested))
$$;
revoke all on function public.rt_shop_avatar_frames(text[]) from public,anon,authenticated;
grant execute on function public.rt_shop_avatar_frames(text[]) to anon,authenticated;
