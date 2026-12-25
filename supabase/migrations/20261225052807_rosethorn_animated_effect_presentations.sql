-- Independent animated catalog presentation (never equipped on the user's actual profile).
alter table public.rt_shop_products add column if not exists presentation jsonb not null default '{}'::jsonb;
alter table public.rt_shop_products add constraint rt_shop_effect_presentation_shape check (
 jsonb_typeof(presentation)='object' and octet_length(presentation::text)<=65000
 and (category='effects' or presentation='{}'::jsonb)
 and char_length(coalesce(presentation->>'style_html',''))<=20000
 and char_length(coalesce(presentation->>'style_css',''))<=30000
);
CREATE OR REPLACE FUNCTION public.rt_shop_save_bundle(p_id text, p_bundle jsonb, p_parts jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare bid text; part jsonb; cat text; cats text[]:='{}'; pub boolean; feat boolean;
begin
 if auth.uid() is null or not public.rt_admin() or public.rt_frozen(auth.uid()) then raise exception 'Moderator access required' using errcode='42501';end if;
 if jsonb_typeof(p_bundle)<>'object' or jsonb_typeof(p_parts)<>'array' or jsonb_array_length(p_parts) not between 1 and 5 then raise exception 'Invalid bundle';end if;
 pub:=coalesce((p_bundle->>'published')::boolean,false);feat:=coalesce((p_bundle->>'featured')::boolean,false);
 if p_id is null then
  insert into public.rt_shop_products(category,name,price,description,image_url,published,featured)
  values('bundles',btrim(p_bundle->>'name'),(p_bundle->>'price')::integer,coalesce(p_bundle->>'description',''),coalesce(p_bundle->>'image_url',''),pub,feat) returning id into bid;
 else
  select id into bid from public.rt_shop_products where id=p_id and category='bundles' and bundle_id is null and archived_at is null for update;
  if bid is null then raise exception 'Bundle not found';end if;
  update public.rt_shop_products set name=btrim(p_bundle->>'name'),price=(p_bundle->>'price')::integer,description=coalesce(p_bundle->>'description',''),image_url=coalesce(p_bundle->>'image_url',''),published=pub,featured=feat,asset_url='' where id=bid;
 end if;
 for part in select value from jsonb_array_elements(p_parts) loop
  cat:=part->>'category';
  if cat is null or cat not in ('avatars','cards','effects','nameplates','notifications') or cat=any(cats) then raise exception 'Invalid or duplicate component';end if;
  cats:=array_append(cats,cat);
  if pub and ((cat='avatars' and (coalesce(part->>'avatar_square_url','')='' or coalesce(part->>'avatar_round_url','')='')) or (cat='cards' and coalesce(part->>'asset_url','')='' and btrim(coalesce(part->>'style_css','')||coalesce(part->>'style_html',''))='') or (cat in ('effects','nameplates','notifications') and btrim(coalesce(part->>'style_css','')||coalesce(part->>'style_html',''))='')) then raise exception 'Missing component asset or code';end if;
  insert into public.rt_shop_products as existing(category,name,price,description,image_url,asset_url,avatar_square_url,avatar_round_url,style_html,style_css,featured,published,bundle_id,bundle_active,presentation)
  values(cat,btrim(part->>'name'),(part->>'price')::integer,coalesce(part->>'description',''),coalesce(part->>'image_url',''),case when cat='cards' then coalesce(part->>'asset_url','') else '' end,
  case when cat='avatars' then coalesce(part->>'avatar_square_url','') else '' end,case when cat='avatars' then coalesce(part->>'avatar_round_url','') else '' end,
  case when cat in ('cards','effects','nameplates','notifications') then coalesce(part->>'style_html','') else '' end,case when cat in ('cards','effects','nameplates','notifications') then coalesce(part->>'style_css','') else '' end,feat,pub,bid,true,case when cat='effects' then coalesce(part->'presentation','{}'::jsonb) else '{}'::jsonb end)
  on conflict(bundle_id,category) do update set name=excluded.name,price=excluded.price,description=excluded.description,image_url=excluded.image_url,archived_at=null,asset_url=excluded.asset_url,avatar_square_url=excluded.avatar_square_url,avatar_round_url=excluded.avatar_round_url,style_html=excluded.style_html,style_css=excluded.style_css,featured=excluded.featured,published=excluded.published,bundle_active=true,presentation=case when part ? 'presentation' then excluded.presentation else existing.presentation end;
 end loop;
 update public.rt_shop_products set published=false,bundle_active=false where bundle_id=bid and not(category=any(cats));
 return bid;
end $function$
;
