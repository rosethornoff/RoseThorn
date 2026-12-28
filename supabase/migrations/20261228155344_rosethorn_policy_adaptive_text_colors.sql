alter table public.rt_policy_pages
  add column banner_text_colors jsonb not null default '{}'::jsonb check (jsonb_typeof(banner_text_colors)='object' and octet_length(banner_text_colors::text)<=128),
  add column rules_text_colors jsonb not null default '{}'::jsonb check (jsonb_typeof(rules_text_colors)='object' and octet_length(rules_text_colors::text)<=128);
grant insert (banner_text_colors, rules_text_colors), update (banner_text_colors, rules_text_colors) on public.rt_policy_pages to authenticated;
