alter table public.rt_character_tag_styles
 add column stats_code text not null default '' check (char_length(stats_code) <= 30000),
 add column banner_code text not null default '' check (char_length(banner_code) <= 30000);
notify pgrst, 'reload schema';