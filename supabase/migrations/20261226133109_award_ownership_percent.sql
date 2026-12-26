create schema rt_award_stats_private;
revoke all on schema rt_award_stats_private from public;
grant usage on schema rt_award_stats_private to anon, authenticated;

-- Only an aggregate percentage leaves this private, unexposed schema.
-- Guests may see the same public statistic as registered members.
create function rt_award_stats_private.ownership_percent(p_code text)
returns numeric
language sql stable security definer
set search_path = ''
as $$
  with registered as materialized (
    select id from auth.users
    where deleted_at is null and is_anonymous is not true
  )
  select 100.0 * (
    select count(distinct pa.recipient)
    from public.profile_awards pa
    join registered r on r.id = pa.recipient
    where pa.code = p_code and pa.revoked_at is null
  ) / nullif((select count(*) from registered),0)
  where exists (select 1 from public.award_catalog ac where ac.code = p_code);
$$;
revoke all on function rt_award_stats_private.ownership_percent(text) from public, anon, authenticated;
grant execute on function rt_award_stats_private.ownership_percent(text) to anon, authenticated;

create function public.rt_award_ownership_percent(p_code text)
returns numeric
language sql stable security invoker
set search_path = ''
as $$
  select rt_award_stats_private.ownership_percent(p_code);
$$;
revoke all on function public.rt_award_ownership_percent(text) from public, anon, authenticated;
grant execute on function public.rt_award_ownership_percent(text) to anon, authenticated;
