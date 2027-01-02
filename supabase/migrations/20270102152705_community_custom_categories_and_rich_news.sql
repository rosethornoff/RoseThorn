create table public.rt_community_news_categories (
  id text generated always as (lower(btrim(label))) stored primary key,
  label text not null check (label=btrim(label) and char_length(label) between 1 and 40 and lower(label)<>'all'),
  created_at timestamptz not null default now()
);
alter table public.rt_community_news_categories enable row level security;
revoke all on public.rt_community_news_categories from public, anon, authenticated;
grant select on public.rt_community_news_categories to anon, authenticated;
grant insert (label) on public.rt_community_news_categories to authenticated;
create policy "Public news categories are readable" on public.rt_community_news_categories for select to anon, authenticated using (true);
create policy "Verified staff create news categories" on public.rt_community_news_categories for insert to authenticated with check ((select public.rt_admin()));
insert into public.rt_community_news_categories(label) values ('Features'),('Design'),('Fixes');
alter table public.rt_community_news drop constraint rt_community_news_category_check;
alter table public.rt_community_news add constraint rt_community_news_category_fkey foreign key(category) references public.rt_community_news_categories(id);
alter table public.rt_community_news add column body_html text check (body_html is null or char_length(btrim(body_html)) between 1 and 100000);
grant insert (body_html) on public.rt_community_news to authenticated;
