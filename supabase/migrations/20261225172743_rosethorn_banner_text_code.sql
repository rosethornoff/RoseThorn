alter table public.rt_shop_banner_slides
  add column title_code text not null default '' check (char_length(title_code) <= 30000),
  add column description_code text not null default '' check (char_length(description_code) <= 30000);
grant insert (title_code, description_code), update (title_code, description_code) on public.rt_shop_banner_slides to authenticated;
