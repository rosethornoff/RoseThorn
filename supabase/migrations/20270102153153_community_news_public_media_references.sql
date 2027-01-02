CREATE OR REPLACE FUNCTION public.rt_media_allowed(refs text[])
 RETURNS text[]
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE ref text; allowed text[] := ARRAY[]::text[];
BEGIN
  IF coalesce(cardinality(refs),0)>100 THEN RAISE EXCEPTION 'Too many references'; END IF;
  FOREACH ref IN ARRAY coalesce(refs,ARRAY[]::text[]) LOOP
    IF ref IS NULL OR ref !~ '^https://media[.]rosethornoff[.]workers[.]dev/ref/[a-f0-9]{64}[.](jpg|png|gif|webp)[?]proof=[a-f0-9]{64}$' THEN CONTINUE; END IF;
    IF EXISTS (SELECT 1 FROM public.characters c WHERE ref IN (c.avatar_url,c.avatar_display,c.banner_url) OR strpos(coalesce(c.bio_html,''),ref)>0)
      OR EXISTS(SELECT 1 FROM public.profiles p WHERE ref IN (p.avatar_url,p.avatar_display) OR strpos(coalesce(p.bio,''),ref)>0 OR strpos(coalesce(p.customization::text,''),ref)>0)
      OR EXISTS(SELECT 1 FROM public.scripts s WHERE ref IN (s.thumbnail_url,s.cover_url) OR strpos(coalesce(s.about_html,''),ref)>0 OR strpos(coalesce(s.description,''),ref)>0)
      OR EXISTS(SELECT 1 FROM public.character_comments c WHERE c.gif_url=ref)
      OR EXISTS(SELECT 1 FROM public.rt_community_news n WHERE strpos(coalesce(n.body_html,''),ref)>0)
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
END $function$;
