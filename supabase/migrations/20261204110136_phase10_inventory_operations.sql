begin;
-- Available units remain the existing checkout balance; reserved is derived, never deducted twice.
create table dwellune_private.inventory_variant_settings (
 variant_id uuid primary key references public.catalog_variants(id) on delete cascade,
 low_threshold integer check(low_threshold between 0 and 10000),
 unit_cost_minor integer check(unit_cost_minor>=0),
 revision bigint not null default 1,
 updated_at timestamptz not null default now()
);
create table dwellune_private.inventory_batches (
 id uuid primary key, actor_id uuid not null, payload jsonb not null,
 created_at timestamptz not null default now()
);
create table dwellune_private.inventory_adjustment_details (
 movement_id uuid primary key references public.inventory_movements(id),
 batch_id uuid not null references dwellune_private.inventory_batches(id),
 kind text not null check(kind in ('receipt','count_correction','damage','other')),
 reference text not null check(length(reference) between 1 and 240)
);
create table dwellune_private.inventory_settings_history (
 id uuid primary key default gen_random_uuid(),variant_id uuid not null,actor_id uuid not null,
 old_threshold integer,new_threshold integer,old_cost_minor integer,new_cost_minor integer,
 created_at timestamptz not null default now()
);
alter table dwellune_private.inventory_variant_settings enable row level security;
alter table dwellune_private.inventory_batches enable row level security;
alter table dwellune_private.inventory_adjustment_details enable row level security;
alter table dwellune_private.inventory_settings_history enable row level security;
revoke all on dwellune_private.inventory_variant_settings,dwellune_private.inventory_batches,dwellune_private.inventory_adjustment_details,dwellune_private.inventory_settings_history from public,anon,authenticated;
create index inventory_settings_history_variant_idx on dwellune_private.inventory_settings_history(variant_id,created_at desc);
create index inventory_adjustment_batch_idx on dwellune_private.inventory_adjustment_details(batch_id);
create function dwellune_private.inventory_rows()
returns table(id uuid,product_id uuid,sku text,name text,product text,product_status text,active boolean,configured boolean,available integer,reserved bigint,in_transit bigint,threshold integer,threshold_override integer,unit_cost_minor integer,settings_revision bigint,removed_unsellable bigint,value_minor text)
language sql stable security definer set search_path='' as $$
 with reservations as (
  select i.variant_id,coalesce(sum(i.quantity) filter(where o.order_status in ('placed','confirmed')),0) reserved,
   coalesce(sum(i.quantity) filter(where o.order_status='shipped'),0) in_transit
  from public.order_items i join public.orders o on o.id=i.order_id
  where o.order_status in ('placed','confirmed','shipped') group by i.variant_id
 ), damaged as (
  select m.variant_id,sum(-m.delta::bigint) qty from public.inventory_movements m join dwellune_private.inventory_adjustment_details d on d.movement_id=m.id where d.kind='damage' group by m.variant_id
  union all select r.variant_id,sum(r.quantity-r.restock_quantity) from dwellune_private.order_returns r group by r.variant_id
  union all select i.variant_id,sum(i.quantity) from public.order_items i join public.orders o on o.id=i.order_id where o.order_status='returned'
   and exists(select 1 from dwellune_private.order_events e where e.order_id=o.id and e.event='return_received' and e.detail like 'Stock not restored: %') group by i.variant_id
 ), damage_totals as (select variant_id,sum(qty)::bigint qty from damaged group by variant_id)
 select v.id,v.product_id,v.sku,v.name,p.name,p.status,v.is_active and p.status<>'archived',b.variant_id is not null,coalesce(b.quantity,0),coalesce(r.reserved,0),coalesce(r.in_transit,0),
 coalesce(s.low_threshold,pref.low_stock_threshold),s.low_threshold,s.unit_cost_minor,coalesce(s.revision,0),coalesce(d.qty,0),
 case when s.unit_cost_minor is not null and b.variant_id is not null then ((b.quantity::numeric+coalesce(r.reserved,0))*s.unit_cost_minor)::text end
 from public.catalog_variants v join public.catalog_products p on p.id=v.product_id
 left join public.inventory_balances b on b.variant_id=v.id
 left join reservations r on r.variant_id=v.id
 left join damage_totals d on d.variant_id=v.id
 left join dwellune_private.inventory_variant_settings s on s.variant_id=v.id
 cross join dwellune_private.owner_preferences pref
 where pref.singleton and dwellune_private.is_owner()
$$;
revoke all on function dwellune_private.inventory_rows() from public,anon,authenticated;
grant execute on function dwellune_private.inventory_rows() to authenticated;

create function dwellune_private.inventory_read(p_query text,p_filter text,p_sort text,p_offset integer,p_export boolean)
returns jsonb language plpgsql stable security definer set search_path='' as $$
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
 return result;
end;$$;
revoke all on function dwellune_private.inventory_read(text,text,text,integer,boolean) from public,anon,authenticated;
grant execute on function dwellune_private.inventory_read(text,text,text,integer,boolean) to authenticated;
create function public.owner_inventory_read(p_query text default '',p_filter text default 'all',p_sort text default 'default',p_offset integer default 0,p_export boolean default false)
returns jsonb language sql stable security invoker set search_path='' as $$select dwellune_private.inventory_read(p_query,p_filter,p_sort,p_offset,p_export)$$;
revoke all on function public.owner_inventory_read(text,text,text,integer,boolean) from public,anon,authenticated;
grant execute on function public.owner_inventory_read(text,text,text,integer,boolean) to authenticated;

-- All batches are atomic; retrying an identical ID is a no-op; stale counts reject the entire batch.
create function dwellune_private.inventory_apply(p_request uuid,p_rows jsonb,p_verified boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare existing dwellune_private.inventory_batches%rowtype; item record; current_quantity integer; delta integer; movement uuid; kind text; reference text; actor uuid:=auth.uid();
begin
 if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501';end if;
 if p_verified is distinct from true or p_request is null or p_rows is null or jsonb_typeof(p_rows)<>'array' then raise exception 'Confirm actual physical stock' using errcode='22023';end if;
 if jsonb_array_length(p_rows) not between 1 and 50 then raise exception 'Use 1 to 50 variants' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_request::text,0));
 select * into existing from dwellune_private.inventory_batches where id=p_request;
 if found then
  if existing.actor_id is distinct from actor or existing.payload is distinct from p_rows then raise exception 'Batch request conflict' using errcode='23514';end if;
  return jsonb_build_object('applied',jsonb_array_length(p_rows),'replayed',true);
 end if;
 if exists(select 1 from jsonb_array_elements(p_rows) x where jsonb_typeof(x)<>'object' or coalesce(x->>'sku','') !~ '^[A-Z0-9][A-Z0-9_-]{0,63}$' or coalesce(x->>'expected','') !~ '^[0-9]{1,10}$' or coalesce(x->>'delta','') !~ '^-?[0-9]{1,7}$' or coalesce(x->>'kind','') not in ('receipt','count_correction','damage','other') or length(btrim(coalesce(x->>'reference',''))) not between 1 and 240)
 or (select count(distinct x->>'sku') from jsonb_array_elements(p_rows)x)<>jsonb_array_length(p_rows)
 then raise exception 'Invalid or duplicate inventory rows' using errcode='22023';end if;
 if (select count(*) from jsonb_array_elements(p_rows)x join public.catalog_variants v on v.sku=x->>'sku')<>jsonb_array_length(p_rows) then raise exception 'Unknown SKU' using errcode='22023';end if;
 -- Lock variants before balances, consistently ordered to avoid cross-batch lock inversions.
 perform 1 from public.catalog_variants v join jsonb_array_elements(p_rows)x on v.sku=x->>'sku' order by v.id for update of v;
 insert into dwellune_private.inventory_batches(id,actor_id,payload) values(p_request,actor,p_rows);
 for item in select v.id,v.sku,x as data from public.catalog_variants v join jsonb_array_elements(p_rows)x on v.sku=x->>'sku' order by v.id loop
  select quantity into current_quantity from public.inventory_balances where variant_id=item.id for update;
  if not found then raise exception 'Configure stock in Product Studio first' using errcode='23514';end if;
  if current_quantity::bigint<>(item.data->>'expected')::bigint then raise exception 'Stock changed; reload and review' using errcode='40001';end if;
  delta:=(item.data->>'delta')::integer;kind:=item.data->>'kind';reference:=btrim(item.data->>'reference');
  if delta=0 or abs(delta)>1000000 or (kind='receipt' and delta<1) or (kind='damage' and delta> -1) or current_quantity::bigint+delta not between 0 and 2147483647 then raise exception 'Invalid stock change' using errcode='23514';end if;
  movement:=md5(p_request::text||':'||item.id::text)::uuid;
  if exists(select 1 from public.inventory_movements where id=movement) then raise exception 'Movement ID conflict' using errcode='23514';end if;
  perform dwellune_private.adjust_inventory(item.id,delta,movement);
  insert into dwellune_private.inventory_adjustment_details(movement_id,batch_id,kind,reference) values(movement,p_request,kind,reference);
 end loop;
 return jsonb_build_object('applied',jsonb_array_length(p_rows),'replayed',false);
end;$$;
revoke all on function dwellune_private.inventory_apply(uuid,jsonb,boolean) from public,anon,authenticated;
grant execute on function dwellune_private.inventory_apply(uuid,jsonb,boolean) to authenticated;
create function public.owner_inventory_apply(p_request uuid,p_rows jsonb,p_verified boolean)
returns jsonb language sql security invoker set search_path='' as $$select dwellune_private.inventory_apply(p_request,p_rows,p_verified)$$;
revoke all on function public.owner_inventory_apply(uuid,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.owner_inventory_apply(uuid,jsonb,boolean) to authenticated;

create function dwellune_private.inventory_configure(p_id uuid,p_revision bigint,p_threshold integer,p_cost_minor integer,p_verified boolean)
returns void language plpgsql security definer set search_path='' as $$
declare old dwellune_private.inventory_variant_settings%rowtype;
begin
 if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501';end if;
 if p_verified is distinct from true or p_revision is null or p_revision<0 or (p_threshold is not null and p_threshold not between 0 and 10000) or (p_cost_minor is not null and p_cost_minor<0) then raise exception 'Invalid settings' using errcode='22023';end if;
 perform 1 from public.catalog_variants where id=p_id for update;
 if not found then raise exception 'Unknown variant' using errcode='22023';end if;
 select * into old from dwellune_private.inventory_variant_settings where variant_id=p_id;
 if coalesce(old.revision,0)<>p_revision then raise exception 'Settings changed; reload' using errcode='40001';end if;
 insert into dwellune_private.inventory_variant_settings(variant_id,low_threshold,unit_cost_minor) values(p_id,p_threshold,p_cost_minor)
 on conflict(variant_id) do update set low_threshold=excluded.low_threshold,unit_cost_minor=excluded.unit_cost_minor,revision=inventory_variant_settings.revision+1,updated_at=now();
 insert into dwellune_private.inventory_settings_history(variant_id,actor_id,old_threshold,new_threshold,old_cost_minor,new_cost_minor) values(p_id,auth.uid(),old.low_threshold,p_threshold,old.unit_cost_minor,p_cost_minor);
end;$$;
revoke all on function dwellune_private.inventory_configure(uuid,bigint,integer,integer,boolean) from public,anon,authenticated;
grant execute on function dwellune_private.inventory_configure(uuid,bigint,integer,integer,boolean) to authenticated;
create function public.owner_inventory_configure(p_id uuid,p_revision bigint,p_threshold integer,p_cost_minor integer,p_verified boolean)
returns void language sql security invoker set search_path='' as $$select dwellune_private.inventory_configure(p_id,p_revision,p_threshold,p_cost_minor,p_verified)$$;
revoke all on function public.owner_inventory_configure(uuid,bigint,integer,integer,boolean) from public,anon,authenticated;
grant execute on function public.owner_inventory_configure(uuid,bigint,integer,integer,boolean) to authenticated;

create or replace function public.owner_workspace(p_section text, p_days integer default 30, p_offset integer default 0, p_query text default '', p_filter text default 'all', p_sort text default 'default')
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Karachi')::date;
  needle text := lower(btrim(coalesce(p_query,'')));
  result jsonb;
  threshold integer;
begin
  if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501'; end if;
  if p_days is null or p_days not in (7,30,90) or p_offset is null or p_offset < 0 or p_offset > 1000000 or length(needle)>100
    or p_filter is null or p_sort is null or p_sort not in ('default','asc','desc') then
    raise exception 'Invalid workspace parameters' using errcode='22023';
  end if;
  select low_stock_threshold into strict threshold from dwellune_private.owner_preferences where singleton;
  case p_section
  when 'overview' then
    with daily as (
      select (created_at at time zone 'Asia/Karachi')::date as report_day,count(*) as orders,
        coalesce(sum(dwellune_private.collected_amount(id)) filter(where payment_status='paid' and order_status<>'cancelled'),0) paid
      from public.orders where created_at>=((today-p_days+1)::timestamp at time zone 'Asia/Karachi')
        and created_at<((today+1)::timestamp at time zone 'Asia/Karachi') group by 1
    ), report as (
      select d.report_day,coalesce(daily.orders,0) as orders,coalesce(daily.paid,0) as paid
      from (select today-p_days+1+n as report_day from generate_series(0,p_days-1)n)d left join daily using(report_day)
    )
    select jsonb_build_object('orders',sum(orders),'paid',sum(paid),
      'daily',jsonb_agg(jsonb_build_object('day',report_day,'orders',orders,'paid',paid) order by report_day),
      'products',(select count(*) from public.catalog_products),
      'low_stock',(select count(*) from dwellune_private.inventory_rows() r where r.active and r.available<=r.threshold and r.configured),
      'pending',(select count(*) from public.orders where order_status in ('placed','confirmed','shipped')),
      'customers',(select count(distinct phone) from public.orders),
      'delivery_cities',(select count(*) from public.delivery_rules where is_active))
    into result from report;
  when 'products' then
    with filtered as (
      select p.id,p.category_id,p.name,p.slug,p.description,p.seo_title,p.seo_description,p.specifications,p.status
      from public.catalog_products p where strpos(lower(concat_ws(' ',p.name,p.slug)),needle)>0
        and (p_filter='all' or p.status=p_filter)
    ), page as (
      select f.*,(select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'path',m.path,'alt_text',m.alt_text,'sort_order',m.sort_order,'provider',m.provider) order by m.sort_order),'[]'::jsonb) from public.catalog_media m where m.product_id=f.id) media
      from filtered f order by case when p_sort='desc' then name end desc,name,id limit 50 offset p_offset
    )
    select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),
      'total',(select count(*) from filtered),'categories',coalesce((select jsonb_agg(to_jsonb(c) order by c.name) from public.catalog_categories c),'[]'::jsonb))
    into result;
  when 'inventory' then
    with filtered as (
      select v.id,v.product_id,v.sku,v.name,v.price_minor,v.is_active,p.name product,coalesce(b.quantity,0) quantity
      from public.catalog_variants v join public.catalog_products p on p.id=v.product_id
        left join public.inventory_balances b on b.variant_id=v.id
      where strpos(lower(concat_ws(' ',v.sku,v.name,p.name)),needle)>0
        and (p_filter='all' or (p_filter='low' and v.is_active and coalesce(b.quantity,0)<=threshold) or (p_filter='inactive' and not v.is_active))
    ), page as (
      select * from filtered order by case when p_sort='desc' then sku end desc,sku,id limit 50 offset p_offset
    )
    select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),'total',(select count(*) from filtered),
      'movements',coalesce((select jsonb_agg(to_jsonb(m)) from (select i.id,v.sku,i.delta,i.quantity_after,i.created_at from public.inventory_movements i join public.catalog_variants v on v.id=i.variant_id order by i.created_at desc,i.id limit 30)m),'[]'::jsonb)) into result;
  when 'orders' then
    with filtered as (
      select o.id,o.order_reference,o.recipient_name,o.phone,o.address_line,o.city_name,o.postal_code,o.total_minor,o.order_status,o.payment_status,o.created_at
      from public.orders o where strpos(lower(concat_ws(' ',o.order_reference,o.recipient_name,o.phone,o.city_name)),needle)>0
        and (p_filter='all' or o.order_status=p_filter or o.payment_status=p_filter)
    ), page as (
      select f.*,(select coalesce(jsonb_agg(jsonb_build_object('sku',i.sku,'name',i.product_name,'variant',i.variant_name,'quantity',i.quantity,'total',i.line_total_minor) order by i.sku),'[]'::jsonb) from public.order_items i where i.order_id=f.id) items
      from filtered f order by case when p_sort='asc' then created_at end asc,created_at desc,id limit 50 offset p_offset
    )
    select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),'total',(select count(*) from filtered)) into result;
  when 'customers' then
    with grouped as (
      select phone,count(*) orders,max(created_at) last_order,coalesce(sum(dwellune_private.collected_amount(id)) filter(where payment_status='paid' and order_status<>'cancelled'),0) paid from public.orders group by phone
    ), contacts as (
      select g.*,o.recipient_name name,o.address_line,o.city_name,o.postal_code,coalesce(c.note,'') note
      from grouped g join lateral (select recipient_name,address_line,city_name,postal_code from public.orders where phone=g.phone order by created_at desc,id limit 1)o on true
      left join dwellune_private.customer_notes c on c.phone=g.phone
      where strpos(lower(concat_ws(' ',g.phone,o.recipient_name,o.city_name)),needle)>0
    ), page as (
      select c.*,(select coalesce(jsonb_agg(to_jsonb(h)),'[]'::jsonb) from (select order_reference,created_at,order_status,total_minor from public.orders where phone=c.phone order by created_at desc,id limit 20) h) history
      from contacts c order by case when p_sort='asc' then last_order end asc,last_order desc,phone limit 50 offset p_offset
    )
    select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),'total',(select count(*) from contacts),
      'registered_total',(select count(*) from public.customer_profiles)) into result;
  when 'delivery' then
    with filtered as (
      select id,city_slug,city_name,fee_minor,is_active from public.delivery_rules
      where strpos(lower(concat_ws(' ',city_slug,city_name)),needle)>0 and (p_filter='all' or (p_filter='active' and is_active) or (p_filter='inactive' and not is_active))
    ), page as (select * from filtered order by case when p_sort='desc' then city_name end desc,city_name,id limit 50 offset p_offset)
    select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),'total',(select count(*) from filtered)) into result;
  when 'settings' then
    select jsonb_build_object('threshold',low_stock_threshold,'fulfillment_note',fulfillment_note,'delivery_cities',(select count(*) from public.delivery_rules where is_active))
    into result from dwellune_private.owner_preferences where singleton;
  else raise exception 'Unknown workspace section' using errcode='22023';
  end case;
  return result;
end; $$;
commit;
