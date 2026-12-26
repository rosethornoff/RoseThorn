alter table public.rt_approved_gifs
  add column external_src text
  check (external_src is null or (
    length(external_src) <= 2048 and
    external_src ~* $rx$^https://[a-z0-9][a-z0-9.-]*(:[0-9]+)?/[^[:space:]<>"']*\.gif([?#][^[:space:]<>"']*)?$$rx$
  ));
alter table public.rt_approved_gifs alter column src set expression as (
  coalesce(external_src,'https://wuebrdrxozateabercxv.supabase.co/storage/v1/object/public/approved-gifs/' || id::text || '.gif')
);
grant insert (external_src) on public.rt_approved_gifs to authenticated;
alter policy approved_gif_staff_add on public.rt_approved_gifs with check (
  (select public.rt_admin()) and not (select public.rt_frozen(auth.uid())) and active
  and (external_src is not null or exists (
    select 1 from storage.objects o
    where o.bucket_id='approved-gifs' and o.name=rt_approved_gifs.id::text || '.gif'
  ))
);
create unique index rt_approved_gifs_active_external_unique
  on public.rt_approved_gifs(external_src) where active and external_src is not null;

create table public.rt_approved_gif_favorites (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  gif_id uuid not null references public.rt_approved_gifs(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(user_id,gif_id)
);
alter table public.rt_approved_gif_favorites enable row level security;
revoke all on public.rt_approved_gif_favorites from anon, authenticated;
grant select, delete on public.rt_approved_gif_favorites to authenticated;
grant insert (gif_id) on public.rt_approved_gif_favorites to authenticated;
create policy approved_gif_favorites_read on public.rt_approved_gif_favorites for select to authenticated
  using (user_id=(select auth.uid()));
create policy approved_gif_favorites_add on public.rt_approved_gif_favorites for insert to authenticated
  with check (user_id=(select auth.uid()) and not (select public.rt_frozen(auth.uid()))
    and exists(select 1 from public.rt_approved_gifs g where g.id=gif_id and g.active));
create policy approved_gif_favorites_remove on public.rt_approved_gif_favorites for delete to authenticated
  using (user_id=(select auth.uid()) and not (select public.rt_frozen(auth.uid())));
create index rt_approved_gif_favorites_gif_idx on public.rt_approved_gif_favorites(gif_id);
