-- Preserve legacy public source in the existing owner-only draft storage.
lock table public.scripts in share row exclusive mode;
lock table public.rt_library_drafts in share row exclusive mode;
do $$
begin
 if exists (
   select 1 from public.scripts s join public.rt_library_drafts d on d.script_id=s.id
   where s.is_public and (
     (s.entries<>'[]'::jsonb and s.entries is distinct from d.entries)
     or (s.versions<>'[]'::jsonb and s.versions is distinct from d.versions)
     or (nullif(s.code,'') is not null and s.code is distinct from d.code)
   )
 ) then raise exception 'Conflicting public and owner-only script drafts; migration stopped without data changes'; end if;
end $$;
insert into public.rt_library_drafts(script_id,entries,versions,code)
 select id,entries,versions,code from public.scripts
 where is_public
 on conflict(script_id) do nothing;
update public.scripts set entries='[]'::jsonb,versions='[]'::jsonb,code=null
 where is_public and (entries<>'[]'::jsonb or versions<>'[]'::jsonb or code is not null);
update public.scripts set shared_entries=null
 where shared_entries is not null and not (is_public and allow_copy_download);
-- Prevent a legacy direct write from making owner-only source publicly readable.
alter table public.scripts add constraint rt_public_source_is_owner_only
 check (not is_public or (entries='[]'::jsonb and versions='[]'::jsonb and nullif(code,'') is null));
alter table public.scripts add constraint rt_shared_source_requires_permission
 check (shared_entries is null or (is_public and allow_copy_download));

-- Public linked scripts and lorebooks expose metadata even when source sharing is disabled.
-- Include the type, and keep source entries exclusive to lorebooks and authorized viewers.
create or replace function rt_metrics.linked_lorebooks(cid uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',s.id,'title',s.name,'type',s.script_type,'themeColor',s.theme_color,'depth',s.message_depth,
   'description',s.description,'updatedAt',s.updated_at,'isPublic',s.is_public,
   'isOwner',s.user_id=auth.uid(),
   'allowCopyDownload',s.is_public and s.allow_copy_download and s.shared_entries is not null,
   'entries',case when s.script_type<>'lorebook' then null
                 when s.user_id=auth.uid() then coalesce(d.entries,s.entries,'[]'::jsonb)
                 when s.is_public and s.allow_copy_download then s.shared_entries else null end
 ) order by cs.created_at,s.id),'[]'::jsonb)
 from public.character_scripts cs
 join public.characters c on c.id=cs.character_id
 join public.scripts s on s.id=cs.script_id and s.user_id=c.user_id
 left join public.rt_library_drafts d on d.script_id=s.id and s.user_id=auth.uid()
 where c.id=cid
 and (c.user_id=auth.uid() or (c.is_public and (c.publish_at is null or c.publish_at<=now())))
 and (s.user_id=auth.uid() or (s.is_public and (s.publish_at is null or s.publish_at<=now())));
$$;
