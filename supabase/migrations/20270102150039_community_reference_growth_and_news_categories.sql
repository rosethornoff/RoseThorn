alter table public.rt_community_news add column category text not null default 'features' check (category in ('features','design','fixes')), add column version text check (version is null or char_length(btrim(version)) between 1 and 32);
grant insert (category, version) on public.rt_community_news to authenticated;

create schema rt_community_private;
revoke all on schema rt_community_private from public;
grant usage on schema rt_community_private to anon, authenticated;
create function rt_community_private.growth(p_range text)
returns jsonb language sql stable security definer set search_path = '' set timezone = 'UTC' as $$
with bounds as (
  select current_date as today,
  case p_range when '7d' then current_date-6 when '30d' then current_date-29
    else least(current_date,coalesce((select min(created_at)::date from public.profiles),current_date),coalesce((select min(created_at)::date from public.characters),current_date),coalesce((select min(created_at)::date from public.rt_community_news),current_date)) end as start_day
  where p_range in ('7d','30d','all')
), ranges as (
  select *, greatest(1,ceil((today-start_day+1)::numeric/(case p_range when '7d' then 7 when '30d' then 8 else 12 end))::integer) as step,
  today-start_day+1 as span from bounds
), buckets as (
  select r.*, r.start_day + s.i*r.step as bucket_start, least(r.start_day+(s.i+1)*r.step,r.today+1) as bucket_end
  from ranges r cross join lateral generate_series(0,(r.today-r.start_day)/r.step) s(i)
), series as (
  select bucket_start, (select count(*) from public.profiles p where p.created_at>=bucket_start and p.created_at<bucket_end) as users,
  (select count(*) from public.characters c where c.created_at>=bucket_start and c.created_at<bucket_end) as bots from buckets
)
select jsonb_build_object(
  'members',(select count(*) from public.profiles),
  'users',(select count(*) from public.profiles p where p.created_at>=r.start_day and p.created_at<r.today+1),
  'bots',(select count(*) from public.characters c where c.created_at>=r.start_day and c.created_at<r.today+1),
  'public_bots',(select count(*) from public.characters c where c.is_public is true and c.created_at>=r.start_day and c.created_at<r.today+1),
  'updates',(select count(*) from public.rt_community_news n where n.created_at>=r.start_day and n.created_at<r.today+1),
  'users_prev',case when p_range='all' then null else (select count(*) from public.profiles p where p.created_at>=r.start_day-r.span and p.created_at<r.start_day) end,
  'bots_prev',case when p_range='all' then null else (select count(*) from public.characters c where c.created_at>=r.start_day-r.span and c.created_at<r.start_day) end,
  'latest_version',(select n.version from public.rt_community_news n where n.version is not null and n.created_at>=r.start_day and n.created_at<r.today+1 order by n.created_at desc,n.id desc limit 1),
  'series',(select coalesce(jsonb_agg(jsonb_build_object('date',bucket_start,'users',users,'bots',bots) order by bucket_start),'[]'::jsonb) from series)
) from ranges r
$$;
revoke all on function rt_community_private.growth(text) from public;
grant execute on function rt_community_private.growth(text) to anon, authenticated;
create function public.rt_community_growth(p_range text) returns jsonb language sql stable security invoker set search_path = '' as $$ select rt_community_private.growth(p_range) $$;
revoke all on function public.rt_community_growth(text) from public;
grant execute on function public.rt_community_growth(text) to anon, authenticated;
