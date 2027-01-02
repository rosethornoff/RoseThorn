alter table public.rt_community_news alter column author_id drop not null;
alter table public.rt_community_news drop constraint rt_community_news_author_id_fkey;
alter table public.rt_community_news add constraint rt_community_news_author_id_fkey foreign key (author_id) references public.profiles(id) on delete set null;
