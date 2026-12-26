create table public.award_categories (
  id uuid primary key default gen_random_uuid(),
  title text not null unique check (char_length(btrim(title)) between 1 and 80),
  sort_order integer not null default 0
);
alter table public.award_categories enable row level security;
grant select on public.award_categories to anon, authenticated;
grant insert (title,sort_order), update (title,sort_order) on public.award_categories to authenticated;
create policy award_categories_read on public.award_categories for select to anon, authenticated using (true);
create policy award_categories_insert on public.award_categories for insert to authenticated with check ((select public.rt_admin()));
create policy award_categories_update on public.award_categories for update to authenticated using ((select public.rt_admin())) with check ((select public.rt_admin()));
alter table public.award_catalog
  add column description text not null default '' check (char_length(description) <= 12000),
  add column category_id uuid references public.award_categories(id),
  add column sort_order integer not null default 0;
create index award_catalog_category_idx on public.award_catalog(category_id);
grant insert (code,title,image_url,description,category_id,sort_order), update (title,image_url,description,category_id,sort_order) on public.award_catalog to authenticated;
create policy award_catalog_admin_insert on public.award_catalog for insert to authenticated with check ((select public.rt_admin()));
create policy award_catalog_admin_update on public.award_catalog for update to authenticated using ((select public.rt_admin())) with check ((select public.rt_admin()));
insert into public.award_categories(title,sort_order) values ('Poll Awards',10),('Slay Awards',20),('Community',30),('Other',40);
update public.award_catalog a set category_id=c.id
from public.award_categories c where c.title=case
  when a.code like 'best-%' then 'Poll Awards'
  when a.code like 'slay-%' then 'Slay Awards'
  when a.code in ('staff','tester') then 'Community'
  else 'Other' end;
update public.award_catalog set description=case
  when code='best-character-week' then 'Weekly character poll award.'
  when code='best-character-month' then 'Monthly character poll award.'
  when code='best-creator-week' then 'Weekly creator poll award.'
  when code='best-creator-month' then 'Monthly creator poll award.'
  when code like 'slay-%' and tag is not null then 'Slay award for the '||tag||' category.'
  else '' end;
