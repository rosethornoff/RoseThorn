create or replace function rt_award_stats_private.ownership_percent(p_code text)
returns numeric
language sql stable security definer
set search_path = ''
as $$
  with registered as materialized (
    select u.id from auth.users u
    join public.profiles p on p.id = u.id
    where u.deleted_at is null and u.is_anonymous is not true
  )
  select 100.0 * (
    select count(distinct pa.recipient)
    from public.profile_awards pa
    join registered r on r.id = pa.recipient
    where pa.code = p_code and pa.revoked_at is null
  ) / nullif((select count(*) from registered),0)
  where exists (select 1 from public.award_catalog ac where ac.code = p_code);
$$;
