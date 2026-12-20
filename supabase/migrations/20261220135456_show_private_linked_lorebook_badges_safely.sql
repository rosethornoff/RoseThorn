-- Leave script visibility and source access unchanged. An attached private
-- script exposes only badge metadata on a character visible to the caller.
create or replace function rt_metrics.linked_lorebooks(cid uuid)
returns jsonb
language sql stable security definer
set search_path to ''
as $function$
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',case when perm.is_owner or perm.is_visible then s.id else null end,
   'title',s.name,'type',s.script_type,'themeColor',s.theme_color,
   'depth',case when perm.is_owner or perm.is_visible then s.message_depth else null end,
   'description',case when perm.is_owner or perm.is_visible then s.description else null end,
   'updatedAt',case when perm.is_owner or perm.is_visible then s.updated_at else null end,
   'isPublic',perm.is_visible,'isOwner',perm.is_owner,
   'allowCopyDownload',perm.is_visible and s.allow_copy_download and s.shared_entries is not null,
   'entries',case when s.script_type<>'lorebook' then null
                 when perm.is_owner then coalesce(d.entries,s.entries,'[]'::jsonb)
                 when perm.is_visible and s.allow_copy_download then s.shared_entries else null end
 ) order by cs.created_at,s.id),'[]'::jsonb)
 from public.character_scripts cs
 join public.characters c on c.id=cs.character_id
 join public.scripts s on s.id=cs.script_id and s.user_id=c.user_id
 cross join lateral (select coalesce(s.user_id=auth.uid(),false) as is_owner,
   (s.is_public and (s.publish_at is null or s.publish_at<=now())) as is_visible) perm
 left join public.rt_library_drafts d on d.script_id=s.id and perm.is_owner
 where c.id=cid
 and (c.user_id=auth.uid() or (c.is_public and (c.publish_at is null or c.publish_at<=now())));
$function$;
-- Existing permissions on the helper and wrapper remain in place.
