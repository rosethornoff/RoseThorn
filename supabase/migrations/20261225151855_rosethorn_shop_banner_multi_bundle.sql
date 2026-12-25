alter table public.rt_shop_banner_slides
  add column bundle_ids text[] not null default '{}'::text[],
  add constraint rt_shop_banner_bundle_ids_valid check (
    cardinality(bundle_ids) <= 50
    and array_position(bundle_ids, null) is null
    and (cardinality(bundle_ids) = 0 or array_to_string(bundle_ids, ',') ~ '^[a-z0-9][a-z0-9_-]{0,95}(,[a-z0-9][a-z0-9_-]{0,95})*$')
  );
update public.rt_shop_banner_slides set bundle_ids = array[bundle_id] where bundle_id is not null;
grant insert (bundle_ids), update (bundle_ids) on public.rt_shop_banner_slides to authenticated;
