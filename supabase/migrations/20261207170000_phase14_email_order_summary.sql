begin;
alter table dwellune_private.notification_outbox add column order_summary jsonb;
create or replace function public.notification_claim() returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare picked dwellune_private.notification_outbox%rowtype;
begin
 -- A worker that lost its lease may already have sent the email. SMTP cannot deduplicate it.
 update dwellune_private.notification_outbox set status='failed',last_failure='delivery_uncertain',lease_until=null,lease_id=null
 where status='sending' and lease_until<now();
 update dwellune_private.notification_outbox set status='failed',last_failure='retry_window_expired',lease_until=null,lease_id=null
 where status='pending'
  and (attempts>=3 or created_at<now()-interval '6 hours');
 select * into picked from dwellune_private.notification_outbox
 where status='pending' and next_attempt<=now()
  and attempts<3 and created_at>=now()-interval '6 hours'
 order by created_at,id limit 1 for update skip locked;
 if not found then return null;end if;
 update dwellune_private.notification_outbox set status='sending',attempts=attempts+1,lease_until=now()+interval '2 minutes',lease_id=gen_random_uuid()
 where id=picked.id returning * into picked;
 -- At first claim the order and all line items exist. Freeze the original
 -- order amounts and current payment state for deterministic retry content.
 if picked.order_summary is null then
   update dwellune_private.notification_outbox n set order_summary=(
     select jsonb_build_object('items',(select coalesce(jsonb_agg(jsonb_build_object(
       'product_name',i.product_name,'variant_name',i.variant_name,'quantity',i.quantity,
       'line_total_minor',i.line_total_minor,'discount_minor',i.discount_minor) order by i.sku,i.variant_id),'[]'::jsonb)
       from public.order_items i where i.order_id=o.id),
       'subtotal_minor',o.subtotal_minor,'delivery_minor',o.delivery_minor,
       'merchandise_discount_minor',o.merchandise_discount_minor,
       'address_line',o.address_line,'city_name',o.city_name,'postal_code',o.postal_code,
       'payment_method',o.payment_method,'payment_status',o.payment_status)
     from public.orders o where o.id=n.order_id
   ) where n.id=picked.id returning * into picked;
 end if;
 return to_jsonb(picked);
end;$$;
revoke all on function public.notification_claim() from public,anon,authenticated;
grant execute on function public.notification_claim() to service_role;
commit;
