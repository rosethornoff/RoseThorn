create table public.rt_community_news (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references public.profiles(id),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  body text not null check (char_length(btrim(body)) between 1 and 20000),
  created_at timestamptz not null default now()
);
alter table public.rt_community_news enable row level security;
revoke all on public.rt_community_news from public, anon, authenticated;
grant select on public.rt_community_news to anon, authenticated;
grant insert (title, body) on public.rt_community_news to authenticated;
create policy "Public news is readable" on public.rt_community_news for select to anon, authenticated using (true);
create policy "Verified staff publish news" on public.rt_community_news for insert to authenticated with check (author_id = (select auth.uid()) and (select public.rt_admin()));
create index rt_community_news_created on public.rt_community_news (created_at desc, id desc);
create or replace function public.rt_community_stats()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'members', (select count(*) from public.profiles),
    'characters', (select count(*) from public.characters where is_public is true),
    'scripts', (select count(*) from public.scripts where is_public is true),
    'posts', (select count(*) from public.posts where is_public is true),
    'news', (select count(*) from public.rt_community_news)
  )
$$;
revoke all on function public.rt_community_stats() from public;
grant execute on function public.rt_community_stats() to anon, authenticated;
