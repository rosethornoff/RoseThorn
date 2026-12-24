create table public.rt_shop_wishlist (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  item_id text not null check (item_id ~ '^[a-z0-9][a-z0-9_-]{0,95}$'),
  created_at timestamptz not null default now(),
  primary key (user_id, item_id)
);
alter table public.rt_shop_wishlist enable row level security;
revoke all on table public.rt_shop_wishlist from public, anon, authenticated;
grant select, insert, delete on table public.rt_shop_wishlist to authenticated;
create policy rt_shop_wishlist_read_own on public.rt_shop_wishlist
  for select to authenticated using ((select auth.uid()) = user_id);
create policy rt_shop_wishlist_add_own on public.rt_shop_wishlist
  for insert to authenticated with check (
    (select auth.uid()) = user_id and not (select public.rt_frozen(auth.uid()))
  );
create policy rt_shop_wishlist_remove_own on public.rt_shop_wishlist
  for delete to authenticated using (
    (select auth.uid()) = user_id and not (select public.rt_frozen(auth.uid()))
  );
