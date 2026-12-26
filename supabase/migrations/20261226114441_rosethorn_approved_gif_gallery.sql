
create table public.rt_approved_gifs (
 id uuid primary key,
 name text not null check (length(name) between 1 and 120),
 src text generated always as ('https://wuebrdrxozateabercxv.supabase.co/storage/v1/object/public/approved-gifs/' || id::text || '.gif') stored,
 active boolean not null default true,
 created_at timestamptz not null default now()
);
alter table public.rt_approved_gifs enable row level security;
revoke all on public.rt_approved_gifs from anon, authenticated;
grant select on public.rt_approved_gifs to anon,authenticated;
grant insert (id,name), update (active,name) on public.rt_approved_gifs to authenticated;
create policy approved_gif_read on public.rt_approved_gifs for select to anon,authenticated using (active);
create policy approved_gif_staff_read on public.rt_approved_gifs for select to authenticated using ((select public.rt_admin()));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values ('approved-gifs','approved-gifs',true,5242880,array['image/gif']);
create policy approved_gif_staff_upload on storage.objects for insert to authenticated with check (
 bucket_id='approved-gifs' and (select public.rt_admin()) and not (select public.rt_frozen(auth.uid())) and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.gif$'
);
create policy approved_gif_staff_storage_read on storage.objects for select to authenticated using (bucket_id='approved-gifs' and (select public.rt_admin()));
create policy approved_gif_staff_add on public.rt_approved_gifs for insert to authenticated with check (
 (select public.rt_admin()) and not (select public.rt_frozen(auth.uid())) and active and
 exists(select 1 from storage.objects o where o.bucket_id='approved-gifs' and o.name=rt_approved_gifs.id::text||'.gif')
);
create policy approved_gif_staff_update on public.rt_approved_gifs for update to authenticated using ((select public.rt_admin()) and not (select public.rt_frozen(auth.uid()))) with check ((select public.rt_admin()) and not (select public.rt_frozen(auth.uid())));
create index rt_approved_gifs_active_order_idx on public.rt_approved_gifs(created_at desc,id) where active;
create function rt_private.require_approved_gif(p_src text) returns void language plpgsql stable security invoker set search_path='' as $$
begin
 if p_src is not null and p_src<>'' and not exists(select 1 from public.rt_approved_gifs g where g.active and g.src=p_src) then
  raise exception 'Choose a GIF from the approved gallery.' using errcode='23514';
 end if;
end $$;
create function rt_private.check_comment_gif() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='INSERT' then perform rt_private.require_approved_gif(new.gif_url);
 elsif new.gif_url is distinct from old.gif_url then perform rt_private.require_approved_gif(new.gif_url); end if;
 return new;
end $$;
create trigger rt_approved_character_comment_gif before insert or update of gif_url on public.character_comments for each row execute function rt_private.check_comment_gif();
create trigger rt_approved_post_comment_gif before insert or update of gif_url on public.post_comments for each row execute function rt_private.check_comment_gif();
create trigger rt_approved_character_reply_gif before insert or update of gif_url on rt_private.comment_events for each row execute function rt_private.check_comment_gif();
create function rt_private.is_gif_url(src text) returns boolean language sql immutable security invoker set search_path='' as $$
 select coalesce(src ~* '(^data:image/gif[;,]|\.gif([?#]|$)|[?&](format|fm)=gif([&#]|$))',false)
$$;
create function rt_private.markup_gifs(markup text) returns setof text language sql immutable security invoker set search_path='' as $$
 select replace(coalesce(m[1],m[2],m[3]),'&amp;','&')
 from regexp_matches(coalesce(markup,''),$rx$<img\M[^>]*>$rx$,'gi') as tags(t)
 cross join lateral regexp_match(t[1],$rx$\msrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))$rx$,'i') as x(m)
 where rt_private.is_gif_url(replace(coalesce(m[1],m[2],m[3]),'&amp;','&'))
 or t[1] ~* $rx$\malt\s*=\s*['"]?gif\M$rx$
$$;
create function rt_private.check_new_markup_gifs() returns trigger language plpgsql security invoker set search_path='' as $$
declare after_text text; before_text text; src text;
begin
 after_text:=to_jsonb(new)->>tg_argv[0];
 if tg_op='UPDATE' then before_text:=to_jsonb(old)->>tg_argv[0];end if;
 if after_text is not distinct from before_text then return new;end if;
 for src in select rt_private.markup_gifs(after_text) except select rt_private.markup_gifs(before_text) loop
  perform rt_private.require_approved_gif(src);
 end loop;
 return new;
end $$;
create trigger rt_approved_post_inline_gif before insert or update of content on public.posts for each row execute function rt_private.check_new_markup_gifs('content');
create trigger rt_approved_character_bio_gif before insert or update of bio_html on public.characters for each row execute function rt_private.check_new_markup_gifs('bio_html');
create trigger rt_approved_profile_bio_gif before insert or update of bio on public.profiles for each row execute function rt_private.check_new_markup_gifs('bio');
create trigger rt_approved_script_about_gif before insert or update of about_html on public.scripts for each row execute function rt_private.check_new_markup_gifs('about_html');
create function rt_private.attachment_gifs(items jsonb) returns setof text language sql immutable security invoker set search_path='' as $$
 select a->>'url' from jsonb_array_elements(case when jsonb_typeof(items)='array' then items else '[]'::jsonb end) a
 where lower(coalesce(a->>'mimeType',a->>'mime_type',''))='image/gif' or rt_private.is_gif_url(a->>'url')
$$;
create function rt_private.check_new_attachment_gifs() returns trigger language plpgsql security invoker set search_path='' as $$
declare prev jsonb; src text;
begin
 if tg_op='UPDATE' then prev:=old.attachments;end if;
 if new.attachments is not distinct from prev then return new;end if;
 for src in select rt_private.attachment_gifs(new.attachments) except select rt_private.attachment_gifs(prev) loop
  perform rt_private.require_approved_gif(src);
 end loop;
 return new;
end $$;
create trigger rt_approved_post_attachment_gif before insert or update of attachments on public.posts for each row execute function rt_private.check_new_attachment_gifs();
