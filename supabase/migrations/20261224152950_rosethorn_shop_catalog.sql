-- Shared catalog. Public can read published products; existing verified moderation accounts manage them.
create table public.rt_shop_products (
  id text primary key default gen_random_uuid()::text check (id ~ '^[a-z0-9][a-z0-9_-]{0,95}$'),
  category text not null check (category in ('avatars','cards','effects','nameplates','bundles')),
  name text not null check (char_length(btrim(name)) between 1 and 100),
  description text not null default '' check (char_length(description) <= 1500),
  price integer not null check (price between 0 and 100000000),
  featured boolean not null default false,
  published boolean not null default false,
  image_url text not null default '' check (char_length(image_url) <= 2048 and (image_url = '' or image_url ~ '^https://[^[:space:]''"<>]+$')),
  asset_url text not null default '' check (char_length(asset_url) <= 2048 and (asset_url = '' or asset_url ~ '^https://[^[:space:]''"<>]+$')),
  created_at timestamptz not null default now()
);
alter table public.rt_shop_products enable row level security;
revoke all on public.rt_shop_products from public, anon, authenticated;
grant select on public.rt_shop_products to anon, authenticated;
grant insert (category,name,description,price,featured,published,image_url,asset_url) on public.rt_shop_products to authenticated;
grant update (category,name,description,price,featured,published,image_url,asset_url) on public.rt_shop_products to authenticated;
create policy shop_public_read on public.rt_shop_products for select to anon, authenticated using (published);
create policy shop_staff_read on public.rt_shop_products for select to authenticated using ((select public.rt_admin()) and not (select public.rt_frozen(auth.uid())));
create policy shop_staff_insert on public.rt_shop_products for insert to authenticated with check ((select public.rt_admin()) and not (select public.rt_frozen(auth.uid())));
create policy shop_staff_update on public.rt_shop_products for update to authenticated using ((select public.rt_admin()) and not (select public.rt_frozen(auth.uid()))) with check ((select public.rt_admin()) and not (select public.rt_frozen(auth.uid())));
insert into public.rt_shop_products (id,category,name,description,price,featured,published) values
('avatar-slot-1','avatars','Avatar Slot 01','Placeholder slot for a custom avatar decoration.',450,true,true),
('card-slot-1','cards','Card Frame 01','Placeholder slot for a profile card border or frame.',700,true,true),
('effect-slot-1','effects','Profile Effect 01','Placeholder slot for a profile card overlay effect.',900,true,true),
('nameplate-slot-1','nameplates','Nameplate 01','Placeholder slot for profile, notification, and post nameplates.',550,false,true),
('bundle-slot-1','bundles','Creator Bundle 01','Bundle slot combining card, nameplate, and notification styling.',1600,true,true);
-- Public product images; only existing moderation accounts can upload, no overwrite/delete.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('shop-cosmetics','shop-cosmetics',true,5242880,array['image/png','image/jpeg','image/webp','image/gif']);
create policy shop_staff_image_insert on storage.objects for insert to authenticated
with check (bucket_id = 'shop-cosmetics' and (select public.rt_admin()) and not (select public.rt_frozen(auth.uid())) and name ~ '^[a-f0-9-]{36}\.(png|jpg|webp|gif)$');
