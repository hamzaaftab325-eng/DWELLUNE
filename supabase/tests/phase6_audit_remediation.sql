-- Run only on a disposable database. Existing Phase 3–6 suites check actual row access and mutations.
begin;
do $$
begin
 if exists (
    select 1 from pg_policies where schemaname='public'
      and tablename in ('catalog_categories','catalog_media','catalog_products','catalog_variants','delivery_rules','customer_addresses','customer_profiles')
      and permissive='PERMISSIVE' and cmd in ('ALL','SELECT')
      and 'authenticated'=any(roles)
    group by tablename having count(*)<>1
 ) then raise exception 'Overlapping signed-in SELECT policies remain'; end if;
 if (select count(*) from pg_policies where schemaname='public'
      and tablename in ('catalog_categories','catalog_media','catalog_products','catalog_variants','delivery_rules','customer_addresses','customer_profiles')
      and cmd='SELECT' and 'authenticated'=any(roles))<>7 then
    raise exception 'Missing signed-in SELECT policy';
 end if;
 if not exists(select 1 from pg_indexes where schemaname='public' and tablename='order_items' and indexname='order_items_variant_id_idx') then raise exception 'Missing variant FK index'; end if;
 if exists(select 1 from pg_proc where oid=to_regprocedure('public.rls_auto_enable()') and prorettype='event_trigger'::regtype and (has_function_privilege('anon',oid,'execute') or has_function_privilege('authenticated',oid,'execute'))) then raise exception 'Unexpected event trigger execution grant'; end if;
 if has_table_privilege('anon','dwellune_private.media_proxy_key','select') or has_table_privilege('authenticated','dwellune_private.media_proxy_key','select') then raise exception 'Proxy secret digest accessible'; end if;
end; $$;
rollback;
