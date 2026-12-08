-- Record successful full register exports without storing search terms or exported PII.
begin;
create table dwellune_private.register_export_events(
 id uuid primary key default gen_random_uuid(),actor_id uuid not null,
 register_name text not null check(register_name in ('orders','inventory')),
 record_count integer not null check(record_count between 0 and 20000),
 created_at timestamptz not null default now()
);
alter table dwellune_private.register_export_events enable row level security;
revoke all on dwellune_private.register_export_events from public,anon,authenticated;
create or replace function public.owner_order_export(p_query text,p_filter text,p_sort text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare needle text:=lower(btrim(coalesce(p_query,'')));result jsonb;
begin
 if not dwellune_private.is_owner() then raise exception 'Owner required' using errcode='42501';end if;
 if length(needle)>100 or p_filter is null or p_filter not in ('all','placed','confirmed','shipped','delivered','cancelled','returned','paid','unpaid') or p_sort is null or p_sort not in ('default','asc','desc') then raise exception 'Invalid filters' using errcode='22023';end if;
 select coalesce(jsonb_agg(to_jsonb(t) order by case when p_sort='asc' then t.created_at end asc,t.created_at desc,t.order_reference),'[]'::jsonb) into result
 from (select order_reference,created_at,order_status,payment_status,total_minor from public.orders
 where strpos(lower(concat_ws(' ',order_reference,recipient_name,phone,city_name)),needle)>0 and (p_filter='all' or order_status=p_filter or payment_status=p_filter)
 order by case when p_sort='asc' then created_at end asc,created_at desc,order_reference limit 20001)t;
 if jsonb_array_length(result)>20000 then raise exception 'Narrow filters before exporting over 20000 records' using errcode='22023';end if;
 insert into dwellune_private.register_export_events(actor_id,register_name,record_count) values(auth.uid(),'orders',jsonb_array_length(result));
 return result;
end;$$;
create or replace function dwellune_private.inventory_read(p_query text,p_filter text,p_sort text,p_offset integer,p_export boolean)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare needle text:=lower(btrim(coalesce(p_query,''))); result jsonb; cap integer;
begin
 if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501';end if;
 if length(needle)>100 or p_filter is null or p_filter not in ('all','low','out','reserved','inactive','unconfigured','missing_cost') or p_sort is null or p_sort not in ('default','asc','desc') or p_offset is null or p_offset not between 0 and 1000000 or p_export is null then raise exception 'Invalid inventory filters' using errcode='22023';end if;
 cap:=case when p_export then 20001 else 50 end;
 with all_rows as materialized(select * from dwellune_private.inventory_rows()),
 filtered as materialized(select * from all_rows r where strpos(lower(concat_ws(' ',r.sku,r.name,r.product)),needle)>0 and
 (p_filter='all' or p_filter='low' and r.active and r.configured and r.available<=r.threshold or p_filter='out' and r.active and r.configured and r.available=0 or p_filter='reserved' and r.reserved>0 or p_filter='inactive' and not r.active or p_filter='unconfigured' and not r.configured or p_filter='missing_cost' and r.unit_cost_minor is null)),
 page as (select * from filtered order by case when p_sort='desc' then sku end desc,sku,id limit cap offset case when p_export then 0 else p_offset end)
 select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(page) order by case when p_sort='desc' then page.sku end desc,page.sku,page.id) from page),'[]'::jsonb),
 'total',(select count(*) from filtered),
 'summary',case when p_export then null else (select jsonb_build_object('variants',count(*),'available',coalesce(sum(available),0),'reserved',coalesce(sum(reserved),0),'in_transit',coalesce(sum(in_transit),0),'low',count(*) filter(where active and configured and available<=threshold),'out',count(*) filter(where active and configured and available=0),'unconfigured',count(*) filter(where not configured),'missing_cost',count(*) filter(where configured and unit_cost_minor is null and available+reserved>0),'removed_unsellable',coalesce(sum(removed_unsellable),0),'known_value_minor',coalesce(sum(value_minor::numeric),0)::text) from all_rows) end,
 'movements',case when p_export then '[]'::jsonb else coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at desc,m.id) from (
 select i.id,v.sku,i.delta,i.quantity_after,i.created_at,coalesce(d.kind,case when i.order_id is null then 'legacy_adjustment' when i.delta<0 then 'order_reserved' when o.order_status='cancelled' then 'order_cancelled' else 'order_return' end) kind,
 coalesce(d.reference,o.order_reference,'') reference from public.inventory_movements i join public.catalog_variants v on v.id=i.variant_id left join dwellune_private.inventory_adjustment_details d on d.movement_id=i.id left join public.orders o on o.id=i.order_id
 where exists(select 1 from filtered f where f.id=i.variant_id) order by i.created_at desc,i.id limit 100)m),'[]'::jsonb) end)
 into result;
 if p_export and (result->>'total')::bigint>20000 then raise exception 'Narrow filters before exporting more than 20000 variants' using errcode='22023';end if;
 if p_export then insert into dwellune_private.register_export_events(actor_id,register_name,record_count) values(auth.uid(),'inventory',jsonb_array_length(result->'rows'));end if;
 return result;
end;$$;
create or replace function public.owner_inventory_read(p_query text default '',p_filter text default 'all',p_sort text default 'default',p_offset integer default 0,p_export boolean default false)
returns jsonb language sql volatile security invoker set search_path='' as $$select dwellune_private.inventory_read(p_query,p_filter,p_sort,p_offset,p_export)$$;
commit;
