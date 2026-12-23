BEGIN;
CREATE TABLE IF NOT EXISTS public.rt_media_archive (
  marker text PRIMARY KEY,
  src text NOT NULL,
  sha256 text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.rt_media_archive ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rt_media_archive FROM PUBLIC, anon, authenticated;
GRANT SELECT (marker, src) ON public.rt_media_archive TO anon, authenticated;

CREATE OR REPLACE FUNCTION rt_private.rt_media_privileged_can_read(ref text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN false; END IF;
  IF EXISTS (SELECT 1 FROM rt_private.chat_portraits p JOIN public.chats c ON c.id=p.chat_id WHERE c.user_id=auth.uid() AND p.src=ref) THEN RETURN true; END IF;
  IF NOT rt_private.admin_ok() THEN RETURN false; END IF;
  RETURN EXISTS(SELECT 1 FROM public.characters c WHERE ref IN (c.avatar_url,c.avatar_display,c.banner_url) OR strpos(coalesce(c.bio_html,''),ref)>0)
    OR EXISTS(SELECT 1 FROM public.posts p WHERE strpos(coalesce(p.content,''),ref)>0 OR strpos(coalesce(p.attachments::text,''),ref)>0)
    OR EXISTS(SELECT 1 FROM public.character_comments c WHERE c.gif_url=ref)
    OR EXISTS(SELECT 1 FROM public.post_comments c WHERE c.gif_url=ref)
    OR EXISTS(SELECT 1 FROM public.scripts s WHERE ref IN (s.thumbnail_url,s.cover_url) OR strpos(coalesce(s.about_html,''),ref)>0 OR strpos(coalesce(s.description,''),ref)>0);
END $$;
REVOKE ALL ON FUNCTION rt_private.rt_media_privileged_can_read(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION rt_private.rt_media_privileged_can_read(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.rt_media_allowed(refs text[])
RETURNS text[] LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE ref text; allowed text[] := ARRAY[]::text[];
BEGIN
  IF coalesce(cardinality(refs),0)>100 THEN RAISE EXCEPTION 'Too many references'; END IF;
  FOREACH ref IN ARRAY coalesce(refs,ARRAY[]::text[]) LOOP
    IF ref IS NULL OR ref !~ '^https://media[.]rosethornoff[.]workers[.]dev/ref/[a-f0-9]{64}[.](jpg|png|gif|webp)[?]proof=[a-f0-9]{64}$' THEN CONTINUE; END IF;
    IF EXISTS (SELECT 1 FROM public.characters c WHERE ref IN (c.avatar_url,c.avatar_display,c.banner_url) OR strpos(coalesce(c.bio_html,''),ref)>0)
      OR EXISTS(SELECT 1 FROM public.profiles p WHERE ref IN (p.avatar_url,p.avatar_display) OR strpos(coalesce(p.bio,''),ref)>0 OR strpos(coalesce(p.customization::text,''),ref)>0)
      OR EXISTS(SELECT 1 FROM public.scripts s WHERE ref IN (s.thumbnail_url,s.cover_url) OR strpos(coalesce(s.about_html,''),ref)>0 OR strpos(coalesce(s.description,''),ref)>0)
      OR EXISTS(SELECT 1 FROM public.character_comments c WHERE c.gif_url=ref)
    THEN allowed:=array_append(allowed,ref); CONTINUE; END IF;
    IF auth.uid() IS NOT NULL THEN
      IF EXISTS(SELECT 1 FROM public.chats c WHERE ref IN (c.character_avatar,c.persona_avatar))
        OR EXISTS(SELECT 1 FROM public.personas p WHERE p.avatar_url=ref)
        OR EXISTS(SELECT 1 FROM public.posts p WHERE strpos(coalesce(p.content,''),ref)>0 OR strpos(coalesce(p.attachments::text,''),ref)>0)
        OR EXISTS(SELECT 1 FROM public.post_comments c WHERE c.gif_url=ref)
        OR EXISTS(SELECT 1 FROM public.rt_saved_gifs g WHERE g.src=ref)
        OR EXISTS(SELECT 1 FROM public.messages m WHERE m.persona_avatar=ref)
        OR rt_private.rt_media_privileged_can_read(ref)
      THEN allowed:=array_append(allowed,ref); END IF;
    END IF;
  END LOOP;
  RETURN allowed;
END $$;
REVOKE ALL ON FUNCTION public.rt_media_allowed(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rt_media_allowed(text[]) TO anon, authenticated;
DROP POLICY IF EXISTS rt_media_archive_read ON public.rt_media_archive;
CREATE POLICY rt_media_archive_read ON public.rt_media_archive FOR SELECT TO anon, authenticated USING (marker=ANY(public.rt_media_allowed(ARRAY[marker])));

CREATE TABLE IF NOT EXISTS rt_private.rt_media_upload_quota (
  account uuid NOT NULL, day date NOT NULL, count integer NOT NULL CHECK (count>=0), PRIMARY KEY(account,day)
);
REVOKE ALL ON rt_private.rt_media_upload_quota FROM PUBLIC, anon, authenticated;
ALTER TABLE rt_private.rt_media_upload_quota ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION rt_private.rt_media_upload_reserve()
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE uid uuid:=auth.uid(); d date:=(now() AT TIME ZONE 'UTC')::date;
BEGIN
  IF uid IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=uid) THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(752314608);
  IF coalesce((SELECT sum(count) FROM rt_private.rt_media_upload_quota WHERE day=d),0)>=700 THEN RETURN false; END IF;
  INSERT INTO rt_private.rt_media_upload_quota AS q(account,day,count) VALUES(uid,d,1)
  ON CONFLICT(account,day) DO UPDATE SET count=q.count+1 WHERE q.count<50;
  RETURN found;
END $$;
REVOKE ALL ON FUNCTION rt_private.rt_media_upload_reserve() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION rt_private.rt_media_upload_reserve() TO authenticated;
CREATE OR REPLACE FUNCTION public.rt_media_upload_reserve()
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT rt_private.rt_media_upload_reserve()$$;
REVOKE ALL ON FUNCTION public.rt_media_upload_reserve() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rt_media_upload_reserve() TO authenticated;
COMMIT;
