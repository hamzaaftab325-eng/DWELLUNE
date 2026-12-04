begin;
-- Immutable snapshots: legacy order lines remain explicitly unknown.
create table dwellune_private.order_item_cost_snapshots(
 order_id uuid not null,variant_id uuid not null,product_id uuid not null,category_id uuid,
 category_name text,unit_cost_minor integer check(unit_cost_minor>=0),
 captured_at timestamptz not null default now(),
 primary key(order_id,variant_id),foreign key(order_id,variant_id) references public.order_items(order_id,variant_id)
);
alter table dwellune_private.order_item_cost_snapshots enable row level security;
revoke all on dwellune_private.order_item_cost_snapshots from public,anon,authenticated;
create function dwellune_private.snapshot_order_cost() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into dwellune_private.order_item_cost_snapshots(order_id,variant_id,product_id,category_id,category_name,unit_cost_minor)
 select new.order_id,new.variant_id,p.id,p.category_id,c.name,s.unit_cost_minor
 from public.catalog_variants v join public.catalog_products p on p.id=v.product_id
 left join public.catalog_categories c on c.id=p.category_id
 left join dwellune_private.inventory_variant_settings s on s.variant_id=v.id
 where v.id=new.variant_id;
 return new;
end;$$;
revoke all on function dwellune_private.snapshot_order_cost() from public,anon,authenticated;
create trigger snapshot_order_cost after insert on public.order_items for each row execute function dwellune_private.snapshot_order_cost();
create index order_returns_created_idx on dwellune_private.order_returns(created_at);
create index order_fulfillment_collected_idx on dwellune_private.order_fulfillment(collected_at) where collected_at is not null;
create index order_fulfillment_settled_idx on dwellune_private.order_fulfillment(settled_at) where settled_at is not null;

-- Cohort sales by placement date; status and return adjustments reflect the latest recorded state.
-- Cash and credit events use their own event dates. No historical dates/costs are inferred.
create function dwellune_private.analytics_period(p_start date,p_end date,p_grain text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare lo timestamptz:=p_start::timestamp at time zone 'Asia/Karachi';
 hi timestamptz:=(p_end+1)::timestamp at time zone 'Asia/Karachi'; result jsonb;
begin
 if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501';end if;
 if p_start is null or p_end is null or p_end<p_start or p_end-p_start>365 or p_grain is null or p_grain not in ('day','week','month') then raise exception 'Invalid reporting period' using errcode='22023';end if;
 with cohort as materialized(select * from public.orders where created_at>=lo and created_at<hi),
 returns as materialized(select r.order_id,r.variant_id,sum(r.quantity)::bigint qty,sum(r.restock_quantity)::bigint restocked,sum(r.credit_minor)::bigint credit from dwellune_private.order_returns r join cohort o on o.id=r.order_id group by r.order_id,r.variant_id),
 order_credits as (select order_id,sum(credit) credit from returns group by order_id),
 booked as materialized(select o.*,coalesce(r.credit,0) credit,o.subtotal_minor-o.merchandise_discount_minor-coalesce(r.credit,0) net from cohort o left join order_credits r on r.order_id=o.id where o.order_status not in ('cancelled','returned')),
 lines as materialized(select i.*,o.created_at,o.order_status,coalesce(r.qty,0) returned_units,coalesce(r.restocked,0) restocked,coalesce(r.credit,0) credit,
 s.unit_cost_minor,s.product_id,s.category_id,s.category_name
 from public.order_items i join booked o on o.id=i.order_id
 left join returns r on r.order_id=i.order_id and r.variant_id=i.variant_id
 left join dwellune_private.order_item_cost_snapshots s on s.order_id=i.order_id and s.variant_id=i.variant_id),
 first_orders as (select o.phone,min(o.created_at) first_at from public.orders o where o.order_status not in ('cancelled','returned') and o.phone in(select phone from booked) group by o.phone),
 contacts as (select distinct phone from booked),
 contact_periods as (select date_trunc(p_grain,timezone('Asia/Karachi',b.created_at))::date bucket,b.phone,min(f.first_at) first_at from booked b join first_orders f using(phone) group by 1,2),
 customer_days as (select bucket,count(*) filter(where first_at>=lo and date_trunc(p_grain,timezone('Asia/Karachi',first_at))::date=bucket) new_contacts,count(*) filter(where first_at<lo or date_trunc(p_grain,timezone('Asia/Karachi',first_at))::date<bucket) returning_contacts from contact_periods group by bucket),
 cash_events as materialized(
 select f.collected_at event_at,coalesce(f.collected_minor,o.total_minor)::bigint collected,0::bigint refunded,0::bigint remitted,0::bigint credits
 from dwellune_private.order_fulfillment f join public.orders o on o.id=f.order_id where f.collected_at>=lo and f.collected_at<hi and o.payment_status='paid'
 union all select created_at,0,amount_minor,0,0 from dwellune_private.order_refunds where created_at>=lo and created_at<hi
 union all select settled_at,0,0,settlement_minor,0 from dwellune_private.order_fulfillment where settled_at>=lo and settled_at<hi
 union all select created_at,0,0,0,credit_minor from dwellune_private.order_returns where created_at>=lo and created_at<hi
 ),
 profit as (select count(*) filter(where order_status='delivered') delivered_lines,count(*) filter(where order_status='delivered' and unit_cost_minor is not null) known_lines,
 coalesce(sum(line_total_minor-discount_minor-credit) filter(where order_status='delivered' and unit_cost_minor is not null),0) known_revenue,
 coalesce(sum((quantity-restocked)*unit_cost_minor::bigint) filter(where order_status='delivered' and unit_cost_minor is not null),0) known_cost
 from lines),
 timeline as (select date_trunc(p_grain,d::timestamp)::date bucket from generate_series(p_start::timestamp,p_end::timestamp,interval '1 day') d group by 1),
 sales_days as (select date_trunc(p_grain,timezone('Asia/Karachi',created_at))::date bucket,count(*) orders,sum(net) net from booked group by 1),
 order_days as (select date_trunc(p_grain,timezone('Asia/Karachi',created_at))::date bucket,count(*) orders from cohort group by 1),
 cash_days as (select date_trunc(p_grain,timezone('Asia/Karachi',event_at))::date bucket,sum(collected) collected,sum(refunded) refunded,sum(remitted) remitted,sum(credits) credits from cash_events group by 1),
 product_rows as (select product_slug key, max(product_name) label,sum(quantity)::bigint booked_units,
 sum(quantity-returned_units) filter(where order_status='delivered') delivered_units,sum(quantity) filter(where order_status='delivered') delivered_gross_units,sum(returned_units) returned_units,sum(line_total_minor-discount_minor-credit) net
 from lines group by product_slug),
 category_rows as (select coalesce(category_id::text,'unknown') key,coalesce(max(category_name),'Unknown historical category') label,sum(quantity) units,sum(line_total_minor-discount_minor-credit) net from lines group by category_id),
 city_rows as (select city_slug key,max(city_name) label,count(*) orders,sum(net) net from booked group by city_slug),
 promotion_rows as (select promotion_id::text key,max(promotion_label) label,count(*) orders,sum(merchandise_discount_minor+shipping_discount_minor) savings,sum(net) net from booked where promotion_id is not null group by promotion_id)
 select jsonb_build_object(
 'summary',jsonb_build_object(
 'orders',(select count(*) from cohort),'booked_orders',(select count(*) from booked),
 'placed',(select count(*) from cohort where order_status='placed'),'confirmed',(select count(*) from cohort where order_status='confirmed'),'shipped',(select count(*) from cohort where order_status='shipped'),
 'delivered',(select count(*) from cohort where order_status='delivered'),'cancelled',(select count(*) from cohort where order_status='cancelled'),'returned',(select count(*) from cohort where order_status='returned'),
 'gross',(select coalesce(sum(subtotal_minor),0)::text from booked),'discounts',(select coalesce(sum(merchandise_discount_minor),0)::text from booked),
 'shipping_discounts',(select coalesce(sum(shipping_discount_minor),0)::text from booked),'return_credits',(select coalesce(sum(credit),0)::text from booked),
 'net',(select coalesce(sum(net),0)::text from booked),'delivery',(select coalesce(sum(delivery_minor),0)::text from booked),
 'cancelled_value',(select coalesce(sum(total_minor),0)::text from cohort where order_status='cancelled'),'rto_value',(select coalesce(sum(total_minor),0)::text from cohort where order_status='returned'),
 'aov',(select case when count(*)>0 then round(sum(net)/count(*)::numeric)::text end from booked),
 'delivered_units',(select coalesce(sum(quantity-returned_units),0) from lines where order_status='delivered'),'returned_units',(select coalesce(sum(returned_units),0) from lines),
 'delivered_gross_units',(select coalesce(sum(quantity),0) from lines where order_status='delivered'),
 'customers',(select count(*) from contacts),'new_customers',(select count(*) from first_orders where first_at>=lo and first_at<hi),'returning_customers',(select count(*) from first_orders where first_at<lo),
 'repeat_contacts',(select count(*) from (select phone from booked group by phone having count(*)>1)x),
 'promotion_orders',(select count(*) from booked where promotion_id is not null),'promotion_savings',(select coalesce(sum(merchandise_discount_minor+shipping_discount_minor),0)::text from booked),
 'collected',(select coalesce(sum(collected),0)::text from cash_events),'refunds',(select coalesce(sum(refunded),0)::text from cash_events),'remitted',(select coalesce(sum(remitted),0)::text from cash_events),
 'credit_events',(select coalesce(sum(credits),0)::text from cash_events),'net_cash',(select coalesce(sum(collected-refunded),0)::text from cash_events),
 'known_lines',(select known_lines from profit),'delivered_lines',(select delivered_lines from profit),
 'known_revenue',(select known_revenue::text from profit),'known_cost',(select known_cost::text from profit),
 'known_profit',(select case when known_lines>0 then (known_revenue-known_cost)::text end from profit),
 'gross_profit',(select case when delivered_lines>0 and known_lines=delivered_lines then (known_revenue-known_cost)::text end from profit)),
 'daily',(select coalesce(jsonb_agg(jsonb_build_object('day',t.bucket,'orders',coalesce(o.orders,0),'net',coalesce(s.net,0)::text,'collected',coalesce(c.collected,0)::text,'refunds',coalesce(c.refunded,0)::text,'remitted',coalesce(c.remitted,0)::text,'credits',coalesce(c.credits,0)::text,'new_contacts',coalesce(cd.new_contacts,0),'returning_contacts',coalesce(cd.returning_contacts,0)) order by t.bucket),'[]') from timeline t left join sales_days s using(bucket) left join order_days o using(bucket) left join cash_days c using(bucket) left join customer_days cd using(bucket)),
 'products',(select coalesce(jsonb_agg(to_jsonb(x) order by x.net::numeric desc,x.key),'[]') from (select key,label,booked_units,coalesce(delivered_units,0) delivered_units,coalesce(delivered_gross_units,0) delivered_gross_units,returned_units,net::text from product_rows order by product_rows.net desc,key limit 100)x),
 'categories',(select coalesce(jsonb_agg(to_jsonb(x) order by x.net::numeric desc,x.key),'[]') from (select key,label,units,net::text from category_rows order by category_rows.net desc,key limit 100)x),
 'cities',(select coalesce(jsonb_agg(to_jsonb(x) order by x.net::numeric desc,x.key),'[]') from (select key,label,orders,net::text from city_rows order by city_rows.net desc,key limit 100)x),
 'promotions',(select coalesce(jsonb_agg(to_jsonb(x) order by x.net::numeric desc,x.key),'[]') from (select key,label,orders,savings::text,net::text from promotion_rows order by promotion_rows.net desc,key limit 100)x),
 'group_counts',jsonb_build_object('products',(select count(*) from product_rows),'categories',(select count(*) from category_rows),'cities',(select count(*) from city_rows),'promotions',(select count(*) from promotion_rows))
 ) into result;
 return result;
end;$$;
revoke all on function dwellune_private.analytics_period(date,date,text) from public,anon,authenticated;
create function dwellune_private.analytics_report(p_start date,p_end date,p_grain text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare current_report jsonb; prior_report jsonb; stock jsonb; aging jsonb; today date:=timezone('Asia/Karachi',now())::date; span integer; begin
 if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501';end if;
 if p_start is null or p_end is null or p_end<p_start or p_end-p_start>365 or p_end>today or p_grain not in ('day','week','month') then raise exception 'Invalid report range' using errcode='22023';end if;
 span:=p_end-p_start+1;
 current_report:=dwellune_private.analytics_period(p_start,p_end,p_grain);
 prior_report:=dwellune_private.analytics_period(p_start-span,p_start-1,p_grain);
 with stock_rows as materialized(select * from dwellune_private.inventory_rows()),
 delivered as (select i.variant_id,sum(i.quantity-coalesce(r.qty,0)) sold from public.order_items i join public.orders o on o.id=i.order_id
 left join lateral(select sum(quantity) qty from dwellune_private.order_returns r where r.order_id=i.order_id and r.variant_id=i.variant_id)r on true
 where o.order_status='delivered' and o.created_at>=p_start::timestamp at time zone 'Asia/Karachi' and o.created_at<(p_end+1)::timestamp at time zone 'Asia/Karachi' group by i.variant_id),
 slow as (select s.sku,s.product label,s.available from stock_rows s left join delivered d on d.variant_id=s.id where s.active and s.configured and s.available>0 and coalesce(d.sold,0)=0 order by s.available desc,s.sku limit 100)
 select jsonb_build_object('available',coalesce(sum(available),0),'reserved',coalesce(sum(reserved),0),'transit',coalesce(sum(in_transit),0),
 'low',count(*) filter(where active and configured and available<=threshold),'out',count(*) filter(where active and configured and available=0),
 'unknown_cost',count(*) filter(where configured and available+reserved>0 and unit_cost_minor is null),
 'known_value',coalesce(sum(value_minor::numeric),0)::text,
 'slow',(select coalesce(jsonb_agg(to_jsonb(slow) order by available desc,sku),'[]') from slow),
 'sell_through_proxy',case when p_end=today and (current_report->'summary'->>'delivered_units')::numeric+coalesce(sum(available+reserved+in_transit),0)>0 then round(100*(current_report->'summary'->>'delivered_units')::numeric/((current_report->'summary'->>'delivered_units')::numeric+coalesce(sum(available+reserved+in_transit),0)),1) end)
 into stock from stock_rows;
 with outstanding as (select coalesce(f.collected_minor,o.total_minor) amount,case when f.collected_at is null then 'Unknown date' when today-timezone('Asia/Karachi',f.collected_at)::date<=7 then '0–7 days' when today-timezone('Asia/Karachi',f.collected_at)::date<=14 then '8–14 days' when today-timezone('Asia/Karachi',f.collected_at)::date<=30 then '15–30 days' else '31+ days' end label
 from public.orders o left join dwellune_private.order_fulfillment f on f.order_id=o.id where o.payment_status='paid' and f.settled_at is null),
 groups as (select label,count(*) orders,sum(amount)::text amount from outstanding group by label)
 select jsonb_build_object('outstanding',coalesce(sum(amount),0)::text,'undated',count(*) filter(where label='Unknown date'),'buckets',(select coalesce(jsonb_agg(to_jsonb(groups) order by case label when '0–7 days' then 1 when '8–14 days' then 2 when '15–30 days' then 3 when '31+ days' then 4 else 5 end),'[]') from groups)) into aging from outstanding;
 return current_report||jsonb_build_object('previous',prior_report->'summary','previous_daily',prior_report->'daily','stock',stock,'aging',aging,'start',p_start,'end',p_end,'prior_start',p_start-span,'prior_end',p_start-1,'grain',p_grain,'as_of',today);
end;$$;
revoke all on function dwellune_private.analytics_report(date,date,text) from public,anon,authenticated;
grant execute on function dwellune_private.analytics_report(date,date,text) to authenticated;
create function public.owner_analytics_report(p_start date,p_end date,p_grain text default 'day')
returns jsonb language sql stable security invoker set search_path='' as $$select dwellune_private.analytics_report(p_start,p_end,p_grain)$$;
revoke all on function public.owner_analytics_report(date,date,text) from public,anon,authenticated;
grant execute on function public.owner_analytics_report(date,date,text) to authenticated;
create table dwellune_private.analytics_export_events(
 id uuid primary key default gen_random_uuid(),actor_id uuid not null,
 start_date date not null,end_date date not null,grain text not null,report_view text not null,
 created_at timestamptz not null default now()
);
alter table dwellune_private.analytics_export_events enable row level security;
revoke all on dwellune_private.analytics_export_events from public,anon,authenticated;
create function dwellune_private.analytics_export(p_start date,p_end date,p_grain text,p_view text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare report jsonb;
begin
 if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501';end if;
 if p_view is null or p_view not in ('overview','sales','products','customers','finance') then raise exception 'Invalid report view' using errcode='22023';end if;
 report:=dwellune_private.analytics_report(p_start,p_end,p_grain);
 insert into dwellune_private.analytics_export_events(actor_id,start_date,end_date,grain,report_view) values(auth.uid(),p_start,p_end,p_grain,p_view);
 return report;
end;$$;
revoke all on function dwellune_private.analytics_export(date,date,text,text) from public,anon,authenticated;
grant execute on function dwellune_private.analytics_export(date,date,text,text) to authenticated;
create function public.owner_analytics_export(p_start date,p_end date,p_grain text,p_view text)
returns jsonb language sql volatile security invoker set search_path='' as $$select dwellune_private.analytics_export(p_start,p_end,p_grain,p_view)$$;
revoke all on function public.owner_analytics_export(date,date,text,text) from public,anon,authenticated;
grant execute on function public.owner_analytics_export(date,date,text,text) to authenticated;
commit;
