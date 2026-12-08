-- Keep saved CRM contact email separate from the latest order snapshot.
begin;
create or replace function dwellune_private.customer_directory(p_query text,p_filter text,p_sort text,p_offset integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare needle text:=lower(btrim(coalesce(p_query,''))); result jsonb;
begin
 if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501';end if;
 if length(needle)>100 or p_filter is null or p_filter not in ('all','open','completed') or p_sort is null or p_sort not in ('default','asc','desc') or p_offset is null or p_offset not between 0 and 1000000 then raise exception 'Invalid customer filters' using errcode='22023';end if;
 with refunds as (select order_id,sum(amount_minor)::bigint amount from dwellune_private.order_refunds group by order_id),
 grouped as (
 select o.phone,count(*) orders,count(*) filter(where o.order_status in ('placed','confirmed','shipped')) open_orders,
 count(*) filter(where o.order_status='placed') unprocessed,
 max(o.created_at) last_order,
 coalesce(sum(case when o.payment_status='paid' and o.order_status<>'cancelled' then coalesce(f.collected_minor,o.total_minor)-coalesce(r.amount,0) else 0 end),0)::text net_minor
 from public.orders o left join dwellune_private.order_fulfillment f on f.order_id=o.id left join refunds r on r.order_id=o.id group by o.phone
 ), contacts as materialized (
 select g.*,o.recipient_name name,o.address_line,o.city_name,o.postal_code,o.order_status latest_status,
 o.payment_status latest_payment,c.email,o.recipient_email order_email,coalesce(c.note,'') note,coalesce(c.revision,0) revision
 from grouped g join lateral(select recipient_name,address_line,city_name,postal_code,order_status,payment_status,recipient_email from public.orders where phone=g.phone order by created_at desc,id limit 1)o on true
 left join dwellune_private.customer_notes c on c.phone=g.phone
 ), filtered as materialized (
 select * from contacts c where strpos(lower(concat_ws(' ',c.phone,c.name,c.email,c.order_email,c.city_name)),needle)>0
 and (p_filter='all' or p_filter='open' and c.open_orders>0 or p_filter='completed' and c.open_orders=0)
 ), page as (
 select c.*,(select coalesce(jsonb_agg(to_jsonb(h) order by h.created_at desc,h.id),'[]'::jsonb) from (
 select o.id,o.order_reference,o.created_at,o.order_status,o.payment_status,o.total_minor,
 (case when o.payment_status='paid' and o.order_status<>'cancelled' then coalesce(f.collected_minor,o.total_minor)-coalesce(r.amount,0) else 0 end)::text net_minor
 from public.orders o left join dwellune_private.order_fulfillment f on f.order_id=o.id left join refunds r on r.order_id=o.id
 where o.phone=c.phone order by o.created_at desc,o.id limit 20)h) history
 from filtered c order by case when p_sort='asc' then c.last_order end asc,c.last_order desc,c.phone limit 50 offset p_offset
 )
 select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(page) order by case when p_sort='asc' then page.last_order end asc,page.last_order desc,page.phone) from page),'[]'::jsonb),
 'total',(select count(*) from filtered),
 'summary',(select jsonb_build_object('customers',count(*),'open_customers',count(*) filter(where open_orders>0),'unprocessed',coalesce(sum(unprocessed),0),'net_minor',coalesce(sum(net_minor::numeric),0)::text) from contacts))
 into result;
 return result;
end;$$;
commit;
