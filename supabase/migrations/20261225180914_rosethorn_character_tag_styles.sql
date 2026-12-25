create table public.rt_character_tag_styles (
 tag text primary key check (tag = lower(tag) and char_length(tag) between 2 and 26 and tag !~ '[[:space:]#]'),
 card_code text not null default '' check (char_length(card_code)<=30000),
 bio_code text not null default '' check (char_length(bio_code)<=30000),
 title_code text not null default '' check (char_length(title_code)<=30000),
 author_code text not null default '' check (char_length(author_code)<=30000),
 bio_color text check (bio_color ~ '^#[0-9a-fA-F]{6}$'),
 priority integer not null default 0,
 enabled boolean not null default true,
 updated_at timestamptz not null default now()
);
alter table public.rt_character_tag_styles enable row level security;
revoke all on public.rt_character_tag_styles from public, anon, authenticated;
grant select on public.rt_character_tag_styles to anon, authenticated;
grant insert,update,delete on public.rt_character_tag_styles to authenticated;
create policy tag_styles_public on public.rt_character_tag_styles for select to anon,authenticated using (enabled);
create policy tag_styles_staff on public.rt_character_tag_styles for all to authenticated
 using ((select public.rt_admin()) and not (select public.rt_frozen(auth.uid())))
 with check ((select public.rt_admin()) and not (select public.rt_frozen(auth.uid())));
notify pgrst, 'reload schema';