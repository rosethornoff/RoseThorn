alter table public.rt_character_tag_styles
 add column if not exists tag_icon text check (char_length(tag_icon) <= 100000);
notify pgrst, 'reload schema';