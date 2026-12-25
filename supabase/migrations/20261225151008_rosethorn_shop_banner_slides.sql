create table public.rt_shop_banner_slides (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 1000),
  image_url text not null default '' check (char_length(image_url) <= 2048 and (image_url = '' or image_url ~ '^https://[^[:space:]''"<>]+$')),
  bundle_id text references public.rt_shop_products(id) on delete set null,
  sort_order integer not null default 0 check (sort_order between 0 and 9999),
  published boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.rt_shop_banner_slides enable row level security;
revoke all on public.rt_shop_banner_slides from public, anon, authenticated;
grant select on public.rt_shop_banner_slides to anon, authenticated;
grant insert (title,description,image_url,bundle_id,sort_order,published), update (title,description,image_url,bundle_id,sort_order,published), delete on public.rt_shop_banner_slides to authenticated;
create policy banner_public_read on public.rt_shop_banner_slides for select to anon, authenticated using (published);
create policy banner_staff_read on public.rt_shop_banner_slides for select to authenticated using ((select public.rt_admin()) and not (select public.rt_frozen(auth.uid())));
create policy banner_staff_insert on public.rt_shop_banner_slides for insert to authenticated with check ((select public.rt_admin()) and not (select public.rt_frozen(auth.uid())));
create policy banner_staff_update on public.rt_shop_banner_slides for update to authenticated using ((select public.rt_admin()) and not (select public.rt_frozen(auth.uid()))) with check ((select public.rt_admin()) and not (select public.rt_frozen(auth.uid())));
create policy banner_staff_delete on public.rt_shop_banner_slides for delete to authenticated using ((select public.rt_admin()) and not (select public.rt_frozen(auth.uid())));
create index rt_shop_banner_slides_bundle_idx on public.rt_shop_banner_slides(bundle_id);
insert into public.rt_shop_banner_slides (title,description) values ('Custom Cosmetics','Find your style and preview decorations for your avatar, profile and nameplate before unlocking them.');
