CREATE OR REPLACE FUNCTION public.rt_chat_config(account_id uuid, slot_name text, known bigint DEFAULT '-1'::integer, changes jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=auth.uid(); secret text; v bigint; data bytea;
begin
 if uid is null or uid is distinct from account_id or slot_name is null or
 slot_name not in ('options','rules','list','plugins') and slot_name !~ '^prompt:[a-f0-9-]{36}$' then raise exception 'Invalid account or setting';end if;
 select version,payload into v,data from rt_private.chat_config where account=uid and slot=slot_name;
 v:=coalesce(v,0);
 if changes is null and (known=v or v=0) then return jsonb_build_object('version',v);end if;
 select decrypted_secret into strict secret from vault.decrypted_secrets where name='rt_chat_config_v1';
 if changes is null then
 return jsonb_build_object('version',v,'value',extensions.pgp_sym_decrypt(data,secret)::jsonb);
 end if;
 if v<>known then return jsonb_build_object('conflict',true);end if;
 if jsonb_typeof(changes)<>'object' or octet_length(changes::text)>16777216 then raise exception 'Invalid settings size';end if;
 insert into rt_private.chat_config as cfg(account,slot,version,payload)
 values(uid,slot_name,known+1,extensions.pgp_sym_encrypt(changes::text,secret,'cipher-algo=aes256,compress-algo=2,compress-level=6'))
 on conflict(account,slot) do update set version=excluded.version,payload=excluded.payload where cfg.version=known
 returning version into v;
 if not found then return jsonb_build_object('conflict',true);end if;
 return jsonb_build_object('version',v);
end $function$;
