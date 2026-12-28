begin;
do $$
begin
 if not exists (select 1 from vault.secrets where name='rt_custom_proxy_relay_v1') then
  perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'rt_custom_proxy_relay_v1','Authentication token for the isolated protected-chat egress worker');
 end if;
end $$;
create or replace function public.rt_custom_proxy_relay_secret()
returns text
language plpgsql
security definer
set search_path=''
as $$
declare relay_secret text;
begin
 if (select auth.role()) is distinct from 'service_role' then
  raise exception 'Service access required' using errcode='42501';
 end if;
 select decrypted_secret into strict relay_secret from vault.decrypted_secrets where name='rt_custom_proxy_relay_v1';
 return relay_secret;
end $$;
revoke all on function public.rt_custom_proxy_relay_secret() from public, anon, authenticated;
grant execute on function public.rt_custom_proxy_relay_secret() to service_role;
commit;