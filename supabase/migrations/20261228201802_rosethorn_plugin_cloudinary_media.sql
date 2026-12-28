begin;
create table if not exists rt_private.plugin_media_grants (
 account uuid not null references auth.users(id) on delete cascade,
 ref text not null check (ref ~ '^https://media[.]rosethornoff[.]workers[.]dev/ref/[a-f0-9]{64}[.](jpg|png|gif|webp)[?]proof=[a-f0-9]{64}$'),
 created_at timestamptz not null default now(),
 primary key(account,ref)
);
alter table rt_private.plugin_media_grants enable row level security;
revoke all on rt_private.plugin_media_grants from public,anon,authenticated;
create table if not exists rt_private.plugin_chat_images (
 account uuid not null references auth.users(id) on delete cascade,
 chat_id uuid not null references public.chats(id) on delete cascade,
 message_id uuid not null references public.messages(id) on delete cascade,
 source_hash text not null check (source_hash ~ '^[a-f0-9]{64}$'),
 prompt_hash text not null check (prompt_hash ~ '^[a-f0-9]{64}$'),
 prompt_cipher bytea not null,
 ref text not null,
 updated_at timestamptz not null default now(),
 primary key(chat_id,message_id,source_hash,prompt_hash),
 foreign key(account,ref) references rt_private.plugin_media_grants(account,ref) on delete cascade
);
alter table rt_private.plugin_chat_images enable row level security;
revoke all on rt_private.plugin_chat_images from public,anon,authenticated;
create index if not exists plugin_chat_images_account_ref on rt_private.plugin_chat_images(account,ref);
do $$
declare secret text; cfg record; doc jsonb; item record;
begin
 if not exists(select 1 from vault.secrets where name='rt_plugin_media_grant_v1') then
  perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'rt_plugin_media_grant_v1','Issue account-bound plugin image receipts from the media gateway');
 end if;
 select decrypted_secret into strict secret from vault.decrypted_secrets where name='rt_chat_config_v1';
 for cfg in select account,payload from rt_private.chat_config where slot='plugins' loop
  doc:=extensions.pgp_sym_decrypt(cfg.payload,secret)::jsonb;
  if jsonb_typeof(doc->'references')='object' then
   for item in select value from jsonb_each(doc->'references') loop
    if item.value->>'ref' ~ '^https://media[.]rosethornoff[.]workers[.]dev/ref/[a-f0-9]{64}[.](jpg|png|gif|webp)[?]proof=[a-f0-9]{64}$' then
     insert into rt_private.plugin_media_grants(account,ref) values(cfg.account,item.value->>'ref') on conflict do nothing;
    end if;
   end loop;
  end if;
 end loop;
end $$;
create or replace function public.rt_plugin_media_grant(media_ref text,receipt text)
returns boolean language plpgsql security definer set search_path=''
as $$
declare uid uuid:=auth.uid(); secret text; expected text;
begin
 if uid is null or media_ref is null or media_ref !~ '^https://media[.]rosethornoff[.]workers[.]dev/ref/[a-f0-9]{64}[.](jpg|png|gif|webp)[?]proof=[a-f0-9]{64}$' or receipt is null or receipt !~ '^[a-f0-9]{64}$' then return false;end if;
 select decrypted_secret into strict secret from vault.decrypted_secrets where name='rt_plugin_media_grant_v1';
 expected:=encode(extensions.hmac(convert_to(uid::text||E'\n'||media_ref,'UTF8'),decode(secret,'hex'),'sha256'),'hex');
 if expected is distinct from receipt then return false;end if;
 insert into rt_private.plugin_media_grants(account,ref) values(uid,media_ref) on conflict do nothing;
 return true;
end $$;
revoke all on function public.rt_plugin_media_grant(text,text) from public,anon,authenticated;
grant execute on function public.rt_plugin_media_grant(text,text) to authenticated;
create or replace function public.rt_plugin_chat_images_read(chat_ref uuid,message_refs uuid[])
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare uid uuid:=auth.uid(); secret text;
begin
 if uid is null or not exists(select 1 from public.chats c where c.id=chat_ref and c.user_id=uid) then raise exception 'Chat unavailable' using errcode='42501';end if;
 if coalesce(cardinality(message_refs),0)>100 then raise exception 'Too many messages';end if;
 select decrypted_secret into strict secret from vault.decrypted_secrets where name='rt_chat_config_v1';
 return coalesce((select jsonb_agg(jsonb_build_object('message_id',i.message_id,'source_hash',i.source_hash,'prompt',extensions.pgp_sym_decrypt(i.prompt_cipher,secret),'ref',i.ref)) from rt_private.plugin_chat_images i where i.account=uid and i.chat_id=chat_ref and i.message_id=any(message_refs)),'[]'::jsonb);
end $$;
revoke all on function public.rt_plugin_chat_images_read(uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.rt_plugin_chat_images_read(uuid,uuid[]) to authenticated;
create or replace function public.rt_plugin_chat_image_put(chat_ref uuid,message_ref uuid,message_hash text,image_prompt text,media_ref text,replace_existing boolean default true)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare uid uuid:=auth.uid(); secret text; ph text; actual text;
begin
 if uid is null or not exists(select 1 from public.chats c join public.messages m on m.chat_id=c.id where c.id=chat_ref and c.user_id=uid and m.id=message_ref) then raise exception 'Message unavailable' using errcode='42501';end if;
 if message_hash is null or message_hash !~ '^[a-f0-9]{64}$' or image_prompt is null or octet_length(image_prompt)>262144 or image_prompt='' or media_ref is null or not exists(select 1 from rt_private.plugin_media_grants g where g.account=uid and g.ref=media_ref) then raise exception 'Invalid image link';end if;
 select decrypted_secret into strict secret from vault.decrypted_secrets where name='rt_chat_config_v1';
 ph:=encode(extensions.digest(convert_to(image_prompt,'UTF8'),'sha256'),'hex');
 insert into rt_private.plugin_chat_images as i(account,chat_id,message_id,source_hash,prompt_hash,prompt_cipher,ref)
 values(uid,chat_ref,message_ref,message_hash,ph,extensions.pgp_sym_encrypt(image_prompt,secret,'cipher-algo=aes256,compress-algo=2,compress-level=6'),media_ref)
 on conflict(chat_id,message_id,source_hash,prompt_hash) do update set ref=excluded.ref,updated_at=now() where i.account=uid and replace_existing;
 select i.ref into strict actual from rt_private.plugin_chat_images i where i.account=uid and i.chat_id=chat_ref and i.message_id=message_ref and i.source_hash=message_hash and i.prompt_hash=ph;
 return jsonb_build_object('ref',actual);
end $$;
revoke all on function public.rt_plugin_chat_image_put(uuid,uuid,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.rt_plugin_chat_image_put(uuid,uuid,text,text,text,boolean) to authenticated;
CREATE OR REPLACE FUNCTION rt_private.rt_media_privileged_can_read(ref text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF auth.uid() IS NULL THEN RETURN false; END IF;
 IF EXISTS (SELECT 1 FROM rt_private.plugin_media_grants g WHERE g.account=auth.uid() AND g.ref=rt_media_privileged_can_read.ref) THEN RETURN true; END IF;
 IF EXISTS (SELECT 1 FROM rt_private.chat_portraits p JOIN public.chats c ON c.id=p.chat_id WHERE c.user_id=auth.uid() AND p.src=ref) THEN RETURN true; END IF;
 IF EXISTS (SELECT 1 FROM rt_private.comment_events e JOIN public.character_comments cc ON cc.id=e.root JOIN public.characters c ON c.id=cc.character_id WHERE e.gif_url=ref AND e.kind='reply' AND (c.user_id=auth.uid() OR (c.is_public AND coalesce(c.publish_at,now())<=now()))) THEN RETURN true; END IF;
 IF NOT rt_private.admin_ok() THEN RETURN false; END IF;
 RETURN EXISTS(SELECT 1 FROM public.characters c WHERE ref IN (c.avatar_url,c.avatar_display,c.banner_url) OR strpos(coalesce(c.bio_html,''),ref)>0)
 OR EXISTS(SELECT 1 FROM public.posts p WHERE strpos(coalesce(p.content,''),ref)>0 OR strpos(coalesce(p.attachments::text,''),ref)>0)
 OR EXISTS(SELECT 1 FROM public.character_comments c WHERE c.gif_url=ref)
 OR EXISTS(SELECT 1 FROM public.post_comments c WHERE c.gif_url=ref)
 OR EXISTS(SELECT 1 FROM public.scripts s WHERE ref IN (s.thumbnail_url,s.cover_url) OR strpos(coalesce(s.about_html,''),ref)>0 OR strpos(coalesce(s.description,''),ref)>0);
END $function$;
commit;