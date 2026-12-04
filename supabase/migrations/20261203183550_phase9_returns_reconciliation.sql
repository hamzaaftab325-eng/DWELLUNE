-- Additive order finance ledger. No historical collection dates are invented.
begin;
alter table dwellune_private.order_fulfillment add column collected_minor bigint check(collected_minor>=0);
create table dwellune_private.order_returns(
 id uuid primary key,order_id uuid not null,variant_id uuid not null,
 quantity integer not null check(quantity>0),restock_quantity integer not null check(restock_quantity between 0 and quantity),
 credit_minor bigint not null check(credit_minor>0),reason text not null check(length(reason) between 1 and 400),
 actor_id uuid not null,created_at timestamptz not null default now(),
 foreign key(order_id,variant_id) references public.order_items(order_id,variant_id)
);
create index order_returns_order_idx on dwellune_private.order_returns(order_id,variant_id);
create table dwellune_private.order_refunds(
 id uuid primary key,order_id uuid not null references public.orders(id),
 amount_minor bigint not null check(amount_minor>0),reference text not null check(length(reference) between 1 and 120),
 reason text not null check(length(reason) between 1 and 400),actor_id uuid not null,created_at timestamptz not null default now(),
 unique(order_id,reference)
);
create index order_refunds_created_idx on dwellune_private.order_refunds(created_at);
alter table dwellune_private.order_returns enable row level security;
alter table dwellune_private.order_refunds enable row level security;
revoke all on dwellune_private.order_returns,dwellune_private.order_refunds from public,anon,authenticated;
create function dwellune_private.order_finance(p_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 with o as (select o.total_minor,o.order_status,o.payment_status,f.collected_minor,f.settlement_minor
 from public.orders o left join dwellune_private.order_fulfillment f on f.order_id=o.id where o.id=p_id),
 r as (select coalesce(sum(credit_minor),0) credit,coalesce(sum(quantity),0) units from dwellune_private.order_returns where order_id=p_id),
 q as (select coalesce(sum(amount_minor),0) refunded from dwellune_private.order_refunds where order_id=p_id),
 i as (select coalesce(sum(quantity),0) units from public.order_items where order_id=p_id)
 select jsonb_build_object('credit_minor',r.credit,'returned_units',r.units,'ordered_units',i.units,
 'collected_minor',case when o.payment_status='paid' then coalesce(o.collected_minor,o.total_minor) else 0 end,
 'refunded_minor',q.refunded,
 'refund_due_minor',case when o.payment_status='paid' then greatest(0,coalesce(o.collected_minor,o.total_minor)-o.total_minor+r.credit-q.refunded) else 0 end,
 'cod_due_minor',case when o.payment_status='unpaid' and o.order_status not in ('cancelled','returned') then o.total_minor-r.credit else 0 end,
 'settlement_minor',o.settlement_minor)
 from o cross join r cross join q cross join i
 where dwellune_private.is_owner()
$$;
revoke all on function dwellune_private.order_finance(uuid) from public,anon,authenticated;

create function dwellune_private.record_order_return(p_id uuid,p_data jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare target uuid; request_id uuid; item public.order_items%rowtype; existing dwellune_private.order_returns%rowtype;
 received integer; sellable integer; already integer; balance integer; reason text:=btrim(coalesce(p_data->>'reason','')); status text;
begin
 if not dwellune_private.is_owner() then raise exception 'Owner required' using errcode='42501';end if;
 if p_data->>'verified' is distinct from 'true' or reason='' or length(reason)>400
 or coalesce(p_data->>'quantity','') !~ '^[0-9]{1,2}$' or coalesce(p_data->>'restock_quantity','') !~ '^[0-9]{1,2}$' then raise exception 'Invalid return' using errcode='22023';end if;
 target:=(p_data->>'variant_id')::uuid;request_id:=(p_data->>'request_id')::uuid;received:=(p_data->>'quantity')::integer;sellable:=(p_data->>'restock_quantity')::integer;
 if target is null or request_id is null or received<1 or sellable>received then raise exception 'Invalid return quantity' using errcode='22023';end if;
 select order_status into strict status from public.orders where id=p_id for update;
 if status<>'delivered' then raise exception 'Only delivered line returns supported here' using errcode='23514';end if;
 select * into existing from dwellune_private.order_returns where id=request_id;
 if found then
  if (existing.order_id,existing.variant_id,existing.quantity,existing.restock_quantity,existing.reason) is distinct from (p_id,target,received,sellable,reason) then raise exception 'Return request conflict' using errcode='23514';end if;
  return;
 end if;
 select * into strict item from public.order_items where order_id=p_id and variant_id=target;
 select coalesce(sum(quantity),0) into already from dwellune_private.order_returns where order_id=p_id and variant_id=target;
 if already+received>item.quantity then raise exception 'Return exceeds ordered quantity' using errcode='23514';end if;
 insert into dwellune_private.order_returns(id,order_id,variant_id,quantity,restock_quantity,credit_minor,reason,actor_id)
 values(request_id,p_id,target,received,sellable,received::bigint*item.unit_price_minor,reason,auth.uid());
 if sellable>0 then
  update public.inventory_balances set quantity=quantity+sellable where variant_id=target returning quantity into strict balance;
  insert into public.inventory_movements(id,variant_id,delta,quantity_after,order_id) values(gen_random_uuid(),target,sellable,balance,p_id);
 end if;
 insert into dwellune_private.order_events(order_id,actor_id,event,detail) values(p_id,auth.uid(),'line_return','Received '||received||', sellable '||sellable||' — '||reason);
end;$$;
revoke all on function dwellune_private.record_order_return(uuid,jsonb) from public,anon,authenticated;

create function dwellune_private.record_order_refund(p_id uuid,p_data jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare request_id uuid; existing dwellune_private.order_refunds%rowtype; amount bigint; due bigint; status text; payment text;
 reference text:=btrim(coalesce(p_data->>'refund_reference','')); reason text:=btrim(coalesce(p_data->>'reason',''));
begin
 if not dwellune_private.is_owner() then raise exception 'Owner required' using errcode='42501';end if;
 if p_data->>'verified' is distinct from 'true' or reason='' or length(reason)>400 or reference='' or length(reference)>120
 or coalesce(p_data->>'refund_minor','') !~ '^[0-9]{1,15}$' then raise exception 'Invalid refund' using errcode='22023';end if;
 request_id:=(p_data->>'request_id')::uuid;amount:=(p_data->>'refund_minor')::bigint;
 if request_id is null or amount<=0 then raise exception 'Invalid refund amount' using errcode='22023';end if;
 select order_status,payment_status into strict status,payment from public.orders where id=p_id for update;
 if status<>'delivered' or payment<>'paid' then raise exception 'Collected delivery required' using errcode='23514';end if;
 select * into existing from dwellune_private.order_refunds where id=request_id;
 if found then
  if (existing.order_id,existing.amount_minor,existing.reference,existing.reason) is distinct from (p_id,amount,reference,reason) then raise exception 'Refund request conflict' using errcode='23514';end if;
  return;
 end if;
 due:=(dwellune_private.order_finance(p_id)->>'refund_due_minor')::bigint;
 if amount>due then raise exception 'Refund exceeds verified return credit' using errcode='23514';end if;
 insert into dwellune_private.order_refunds(id,order_id,amount_minor,reference,reason,actor_id) values(request_id,p_id,amount,reference,reason,auth.uid());
 insert into dwellune_private.order_events(order_id,actor_id,event,detail) values(p_id,auth.uid(),'refund','Manual refund recorded — '||reason);
end;$$;
revoke all on function dwellune_private.record_order_refund(uuid,jsonb) from public,anon,authenticated;
create or replace function dwellune_private.audit_order_change() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='INSERT' then
    insert into dwellune_private.order_events(order_id,actor_id,event,detail)
      values(new.id,auth.uid(),'order_created',new.order_status);
    return new;
  end if;
  if old.order_status is distinct from new.order_status then
    if new.order_status='shipped' and not exists(select 1 from dwellune_private.order_fulfillment where order_id=new.id and packed_at is not null and courier is not null and tracking is not null) then
      raise exception 'Packing and tracking required' using errcode='23514';
    end if;
    if new.order_status='delivered' and exists(select 1 from dwellune_private.order_fulfillment where order_id=new.id and delivery_failed) then
      raise exception 'Resolve failed delivery before confirming delivery' using errcode='23514';
    end if;
    insert into dwellune_private.order_events(order_id,actor_id,event,detail)
      values(new.id,auth.uid(),'order_status',old.order_status||' → '||new.order_status);
  end if;
  if old.payment_status is distinct from new.payment_status then
    insert into dwellune_private.order_events(order_id,actor_id,event,detail)
      values(new.id,auth.uid(),'payment_status',old.payment_status||' → '||new.payment_status);
    if new.payment_status='paid' then
      insert into dwellune_private.order_fulfillment(order_id,collected_at,collected_minor) values(new.id,now(),new.total_minor-coalesce((select sum(credit_minor) from dwellune_private.order_returns where order_id=new.id),0))
        on conflict(order_id) do update set collected_at=excluded.collected_at,collected_minor=excluded.collected_minor;
    end if;
  end if;
  return new;
end;$$;

create or replace function dwellune_private.order_ops_mutate(p_id uuid,p_action text,p_data jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare
  current_status text; payment text; order_total bigint; f dwellune_private.order_fulfillment%rowtype;
  courier_name text:=btrim(coalesce(p_data->>'courier','')); tracking_no text:=btrim(coalesce(p_data->>'tracking',''));
  reason text:=btrim(coalesce(p_data->>'reason','')); reference text:=btrim(coalesce(p_data->>'settlement_reference',''));
  amount bigint; item record; balance integer; event_detail text:='';
begin
  if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501'; end if;
  if p_data is null or jsonb_typeof(p_data)<>'object' or p_data->>'verified' is distinct from 'true'
    or length(reason)>400 or length(courier_name)>100 or length(tracking_no)>120 or length(reference)>120 then
    raise exception 'Invalid or unconfirmed operation' using errcode='22023';
  end if;
  select order_status,payment_status,total_minor into strict current_status,payment,order_total from public.orders where id=p_id for update;
  insert into dwellune_private.order_fulfillment(order_id) values(p_id) on conflict do nothing;
  select * into strict f from dwellune_private.order_fulfillment where order_id=p_id for update;
  if p_action='settle' then order_total:=coalesce(f.collected_minor,order_total); end if;
  case p_action
    when 'confirm' then perform dwellune_private.owner_order_transition(p_id,'confirmed'); return;
    when 'cancel' then
      if reason='' then raise exception 'Cancellation reason required' using errcode='22023'; end if;
      perform dwellune_private.owner_order_transition(p_id,'cancelled'); event_detail:=reason;
    when 'pack' then
      if current_status<>'confirmed' or f.packed_at is not null then raise exception 'Only confirmed unpacked orders can be packed' using errcode='23514'; end if;
      update dwellune_private.order_fulfillment set packed_at=now() where order_id=p_id;
    when 'ship' then
      if current_status<>'confirmed' or f.packed_at is null or courier_name='' or tracking_no='' then raise exception 'Packing and tracking required' using errcode='23514'; end if;
      update dwellune_private.order_fulfillment set courier=courier_name,tracking=tracking_no where order_id=p_id;
      perform dwellune_private.owner_order_transition(p_id,'shipped'); event_detail:='Courier handover recorded';
    when 'delivery_failed' then
      if current_status<>'shipped' or f.delivery_failed or reason='' then raise exception 'Shipped order and failure reason required' using errcode='23514'; end if;
      update dwellune_private.order_fulfillment set delivery_failed=true where order_id=p_id; event_detail:=reason;
    when 'retry_delivery' then
      if current_status<>'shipped' or not f.delivery_failed then raise exception 'No failed delivery to retry' using errcode='23514'; end if;
      update dwellune_private.order_fulfillment set delivery_failed=false where order_id=p_id;
    when 'deliver' then
      if f.delivery_failed then raise exception 'Resolve failed delivery first' using errcode='23514'; end if;
      perform dwellune_private.owner_order_transition(p_id,'delivered'); return;
    when 'collect' then perform dwellune_private.owner_order_transition(p_id,'paid'); return;
    when 'settle' then
      if current_status<>'delivered' or payment<>'paid' or f.settled_at is not null or reference='' or
         coalesce(p_data->>'settlement_minor','') !~ '^[0-9]{1,15}$' then
        raise exception 'Collected, unsettled COD and a valid remittance reference required' using errcode='23514';
      end if;
      amount:=(p_data->>'settlement_minor')::bigint;
      if amount>order_total or (amount<>order_total and reason='') then raise exception 'Check amount and explain any deduction' using errcode='23514'; end if;
      update dwellune_private.order_fulfillment set settled_at=now(),settlement_minor=amount,settlement_reference=reference where order_id=p_id;
      event_detail:=case when reason='' then 'Full remittance confirmed' else reason end;
    when 'return_received' then
      if current_status<>'shipped' or payment<>'unpaid' or not f.delivery_failed or reason='' or
        coalesce(p_data->>'restock','') not in ('true','false') then raise exception 'Confirm physical return, condition and reason first' using errcode='23514'; end if;
      if p_data->>'restock'='true' then
        for item in select variant_id,sum(quantity)::integer qty from public.order_items where order_id=p_id group by variant_id order by variant_id loop
          update public.inventory_balances set quantity=quantity+item.qty where variant_id=item.variant_id returning quantity into strict balance;
          insert into public.inventory_movements(id,variant_id,delta,quantity_after,order_id) values(gen_random_uuid(),item.variant_id,item.qty,balance,p_id);
        end loop;
      end if;
      update dwellune_private.order_fulfillment set delivery_failed=false where order_id=p_id;
      update public.orders set order_status='returned' where id=p_id;
      event_detail:=case when p_data->>'restock'='true' then 'Sellable stock restored: ' else 'Stock not restored: ' end||reason;
    when 'line_return' then perform dwellune_private.record_order_return(p_id,p_data); return;
    when 'refund' then perform dwellune_private.record_order_refund(p_id,p_data); return;
    when 'note' then
      if reason='' then raise exception 'Note required' using errcode='22023'; end if;
      event_detail:=reason;
    else raise exception 'Unknown operation' using errcode='22023';
  end case;
  insert into dwellune_private.order_events(order_id,actor_id,event,detail) values(p_id,auth.uid(),p_action,event_detail);
end;$$;

create or replace function dwellune_private.order_ops_read(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501'; end if;
  if not exists(select 1 from public.orders where id=p_id) then raise exception 'Order not found' using errcode='22023'; end if;
  return jsonb_build_object(
    'fulfillment',coalesce((select to_jsonb(f)-'order_id' from dwellune_private.order_fulfillment f where order_id=p_id),'{}'::jsonb),
    'finance',dwellune_private.order_finance(p_id),
    'returns',coalesce((select jsonb_agg(jsonb_build_object('sku',i.sku,'quantity',r.quantity,'restock_quantity',r.restock_quantity,'credit_minor',r.credit_minor,'reason',r.reason,'created_at',r.created_at) order by r.created_at,r.id) from dwellune_private.order_returns r join public.order_items i on i.order_id=r.order_id and i.variant_id=r.variant_id where r.order_id=p_id),'[]'::jsonb),
    'refunds',coalesce((select jsonb_agg(jsonb_build_object('amount_minor',r.amount_minor,'reference',r.reference,'reason',r.reason,'created_at',r.created_at) order by r.created_at,r.id) from dwellune_private.order_refunds r where r.order_id=p_id),'[]'::jsonb),
    'events',coalesce((select jsonb_agg(to_jsonb(e) order by e.id desc) from
      (select id,event,detail,created_at from dwellune_private.order_events where order_id=p_id order by id desc limit 100)e),'[]'::jsonb));
end;$$;

-- Aggregate actual recorded cash events over Pakistan-local dates; undated historical collections remain explicit.
create function dwellune_private.order_reconciliation(p_days integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare start_at timestamptz;end_at timestamptz;
begin
 if not dwellune_private.is_owner() then raise exception 'Owner required' using errcode='42501';end if;
 if p_days is null or p_days not in (7,30,90) then raise exception 'Invalid period' using errcode='22023';end if;
 start_at:=(((now() at time zone 'Asia/Karachi')::date-p_days+1)::timestamp at time zone 'Asia/Karachi');
 end_at:=(((now() at time zone 'Asia/Karachi')::date+1)::timestamp at time zone 'Asia/Karachi');
 return jsonb_build_object(
 'collected',(select coalesce(sum(coalesce(f.collected_minor,o.total_minor)),0) from public.orders o join dwellune_private.order_fulfillment f on f.order_id=o.id where f.collected_at>=start_at and f.collected_at<end_at and o.payment_status='paid'),
 'remitted',(select coalesce(sum(settlement_minor),0) from dwellune_private.order_fulfillment where settled_at>=start_at and settled_at<end_at),
 'refunds',(select coalesce(sum(amount_minor),0) from dwellune_private.order_refunds where created_at>=start_at and created_at<end_at),
 'outstanding',(select coalesce(sum(coalesce(f.collected_minor,o.total_minor)),0) from public.orders o left join dwellune_private.order_fulfillment f on f.order_id=o.id where o.payment_status='paid' and f.settled_at is null),
 'undated_collections',(select count(*) from public.orders o left join dwellune_private.order_fulfillment f on f.order_id=o.id where o.payment_status='paid' and f.collected_at is null),
 'couriers',(select coalesce(jsonb_agg(to_jsonb(c) order by c.courier),'[]'::jsonb) from (select coalesce(f.courier,'Unrecorded courier') courier,count(*) orders,coalesce(sum(f.settlement_minor),0) remitted from dwellune_private.order_fulfillment f where f.settled_at>=start_at and f.settled_at<end_at group by 1)c));
end;$$;
revoke all on function dwellune_private.order_reconciliation(integer) from public,anon,authenticated;
grant execute on function dwellune_private.order_reconciliation(integer) to authenticated;
create function public.owner_order_reconciliation(p_days integer) returns jsonb language sql stable security invoker set search_path='' as $$select dwellune_private.order_reconciliation(p_days)$$;
revoke all on function public.owner_order_reconciliation(integer) from public,anon,authenticated;
grant execute on function public.owner_order_reconciliation(integer) to authenticated;

-- Single snapshot, explicit export size ceiling (never silently truncates).
create function public.owner_order_export(p_query text,p_filter text,p_sort text) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare needle text:=lower(btrim(coalesce(p_query,'')));result jsonb;
begin
 if not dwellune_private.is_owner() then raise exception 'Owner required' using errcode='42501';end if;
 if length(needle)>100 or p_filter is null or p_filter not in ('all','placed','confirmed','shipped','delivered','cancelled','returned','paid','unpaid') or p_sort is null or p_sort not in ('default','asc','desc') then raise exception 'Invalid filters' using errcode='22023';end if;
 select coalesce(jsonb_agg(to_jsonb(t) order by case when p_sort='asc' then t.created_at end asc,t.created_at desc,t.order_reference),'[]'::jsonb) into result
 from (select order_reference,created_at,order_status,payment_status,total_minor from public.orders
 where strpos(lower(concat_ws(' ',order_reference,recipient_name,phone,city_name)),needle)>0 and (p_filter='all' or order_status=p_filter or payment_status=p_filter)
 order by case when p_sort='asc' then created_at end asc,created_at desc,order_reference limit 20001)t;
 if jsonb_array_length(result)>20000 then raise exception 'Narrow filters before exporting over 20000 records' using errcode='22023';end if;
 return result;
end;$$;
revoke all on function public.owner_order_export(text,text,text) from public,anon,authenticated;
grant execute on function public.owner_order_export(text,text,text) to authenticated;
-- Keep existing overview/CRM paid-order amounts consistent with actual recorded collection.
create function dwellune_private.collected_amount(p_id uuid) returns bigint
language sql stable security definer set search_path='' as $$
 select coalesce(f.collected_minor,o.total_minor) from public.orders o
 left join dwellune_private.order_fulfillment f on f.order_id=o.id
 where o.id=p_id and o.payment_status='paid' and dwellune_private.is_owner()
$$;
revoke all on function dwellune_private.collected_amount(uuid) from public,anon,authenticated;
grant execute on function dwellune_private.collected_amount(uuid) to authenticated;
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
      'low_stock',(select count(*) from public.catalog_variants v left join public.inventory_balances b on b.variant_id=v.id where v.is_active and coalesce(b.quantity,0)<=threshold),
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
