-- Allow profile card frames to use the same isolated code fields as other cosmetics.
-- Preserve compatibility with previously published image frames.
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
  select id into bid from public.rt_shop_products where id=p_id and category='bundles' and bundle_id is null for update;
  if bid is null then raise exception 'Bundle not found';end if;
  update public.rt_shop_products set name=btrim(p_bundle->>'name'),price=(p_bundle->>'price')::integer,description=coalesce(p_bundle->>'description',''),image_url=coalesce(p_bundle->>'image_url',''),published=pub,featured=feat,asset_url='' where id=bid;
 end if;
 for part in select value from jsonb_array_elements(p_parts) loop
  cat:=part->>'category';
  if cat is null or cat not in ('avatars','cards','effects','nameplates','notifications') or cat=any(cats) then raise exception 'Invalid or duplicate component';end if;
  cats:=array_append(cats,cat);
  if pub and ((cat='avatars' and (coalesce(part->>'avatar_square_url','')='' or coalesce(part->>'avatar_round_url','')='')) or (cat='cards' and coalesce(part->>'asset_url','')='' and btrim(coalesce(part->>'style_css','')||coalesce(part->>'style_html',''))='') or (cat in ('effects','nameplates','notifications') and btrim(coalesce(part->>'style_css','')||coalesce(part->>'style_html',''))='')) then raise exception 'Missing component asset or code';end if;
  insert into public.rt_shop_products(category,name,price,description,image_url,asset_url,avatar_square_url,avatar_round_url,style_html,style_css,featured,published,bundle_id,bundle_active)
  values(cat,btrim(part->>'name'),(part->>'price')::integer,'','',case when cat='cards' then coalesce(part->>'asset_url','') else '' end,
  case when cat='avatars' then coalesce(part->>'avatar_square_url','') else '' end,case when cat='avatars' then coalesce(part->>'avatar_round_url','') else '' end,
  case when cat in ('cards','effects','nameplates','notifications') then coalesce(part->>'style_html','') else '' end,case when cat in ('cards','effects','nameplates','notifications') then coalesce(part->>'style_css','') else '' end,feat,pub,bid,true)
  on conflict(bundle_id,category) do update set name=excluded.name,price=excluded.price,asset_url=excluded.asset_url,avatar_square_url=excluded.avatar_square_url,avatar_round_url=excluded.avatar_round_url,style_html=excluded.style_html,style_css=excluded.style_css,featured=excluded.featured,published=excluded.published,bundle_active=true;
 end loop;
 update public.rt_shop_products set published=false,bundle_active=false where bundle_id=bid and not(category=any(cats));
 return bid;
end $function$;

CREATE OR REPLACE FUNCTION public.rt_shop_acquire(p_product_id text, p_recipient uuid DEFAULT NULL::uuid)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=auth.uid(); recipient uuid; item public.rt_shop_products%rowtype; funds bigint; granting boolean:=p_recipient is not null;
begin
 if uid is null or public.rt_frozen(uid) then raise exception 'Not permitted' using errcode='42501';end if;
 if granting and not public.rt_admin() then raise exception 'Moderator access required' using errcode='42501';end if;
 recipient:=coalesce(p_recipient,uid);
 if not exists(select 1 from public.profiles where id=recipient) then raise exception 'Recipient not found';end if;
 select * into item from public.rt_shop_products where id=p_product_id and published and bundle_active for share;
 if not found or (item.category='bundles' and not exists(select 1 from public.rt_shop_products where bundle_id=item.id and published and bundle_active)) or (item.category='avatars' and (item.avatar_square_url='' or item.avatar_round_url='')) or (item.category='cards' and item.asset_url='' and btrim(item.style_html||item.style_css)='') or (item.category in ('effects','nameplates','notifications') and item.style_html='' and item.style_css='') then raise exception 'Product unavailable';end if;
 insert into public.rt_shop_wallets(user_id) values(recipient) on conflict do nothing;
 select balance into funds from public.rt_shop_wallets where user_id=recipient for update;
 if not granting then
  if exists(select 1 from public.rt_shop_owned where user_id=recipient and product_id=item.id) then raise exception 'Already owned';end if;
  if funds<item.price then raise exception 'Not enough Thorns';end if;
  update public.rt_shop_wallets set balance=balance-item.price where user_id=recipient returning balance into funds;
 end if;
 insert into public.rt_shop_owned(user_id,product_id)
 select recipient,id from public.rt_shop_products where id=item.id or (item.category='bundles' and bundle_id=item.id and published and bundle_active)
 on conflict do nothing;
 insert into public.rt_shop_avatar_inventory(user_id,product_id)
 select recipient,id from public.rt_shop_products where category='avatars' and (id=item.id or (item.category='bundles' and bundle_id=item.id and published and bundle_active))
 on conflict do nothing;
 return case when granting then 0 else funds end;
end $function$;

-- Standalone cosmetics use moderator-only RLS already present on rt_shop_products.
grant insert (style_html,style_css), update (style_html,style_css) on public.rt_shop_products to authenticated;
