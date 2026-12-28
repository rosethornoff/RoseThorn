alter table public.rt_policy_pages
  add column banner_color text check (banner_color is null or char_length(banner_color) between 1 and 1000),
  add column rules_color text check (rules_color is null or char_length(rules_color) between 1 and 1000);
grant insert (banner_color, rules_color), update (banner_color, rules_color) on public.rt_policy_pages to authenticated;
