-- Phase 9: private fulfillment records, audited state transitions, and COD remittance.
begin;
alter table public.orders drop constraint orders_order_status_check;
alter table public.orders add constraint orders_order_status_check
  check(order_status in ('placed','confirmed','shipped','delivered','cancelled','returned'));

create table dwellune_private.order_fulfillment (
  order_id uuid primary key references public.orders(id),
  packed_at timestamptz,
  courier text check(length(courier) between 1 and 100),
  tracking text check(length(tracking) between 1 and 120),
  delivery_failed boolean not null default false,
  collected_at timestamptz,
  settled_at timestamptz,
  settlement_minor bigint check(settlement_minor>=0),
  settlement_reference text check(length(settlement_reference) between 1 and 120),
  check ((courier is null)=(tracking is null)),
  check ((settled_at is null)=(settlement_minor is null)),
  check ((settled_at is null)=(settlement_reference is null))
);
create table dwellune_private.order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id),
  actor_id uuid,
  event text not null check(length(event) between 1 and 80),
  detail text not null default '' check(length(detail)<=500),
  created_at timestamptz not null default now()
);
create index order_events_order_idx on dwellune_private.order_events(order_id,id desc);
alter table dwellune_private.order_fulfillment enable row level security;
alter table dwellune_private.order_events enable row level security;
revoke all on dwellune_private.order_fulfillment,dwellune_private.order_events from public,anon,authenticated;

-- Log legacy and new order/payment transitions, without inventing historical events.
create function dwellune_private.audit_order_change() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='INSERT' then
    insert into dwellune_private.order_events(order_id,actor_id,event,detail)
      values(new.id,auth.uid(),'order_created',new.order_status);
    return new;
  end if;
  if old.order_status is distinct from new.order_status then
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
      insert into dwellune_private.order_fulfillment(order_id,collected_at) values(new.id,now())
        on conflict(order_id) do update set collected_at=excluded.collected_at;
    end if;
  end if;
  return new;
end;$$;
revoke all on function dwellune_private.audit_order_change() from public,anon,authenticated;
create trigger order_operations_audit after insert or update of order_status,payment_status on public.orders
for each row execute function dwellune_private.audit_order_change();

create function dwellune_private.order_ops_read(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501'; end if;
  if not exists(select 1 from public.orders where id=p_id) then raise exception 'Order not found' using errcode='22023'; end if;
  return jsonb_build_object(
    'fulfillment',coalesce((select to_jsonb(f)-'order_id' from dwellune_private.order_fulfillment f where order_id=p_id),'{}'::jsonb),
    'events',coalesce((select jsonb_agg(to_jsonb(e) order by e.id desc) from
      (select id,event,detail,created_at from dwellune_private.order_events where order_id=p_id order by id desc limit 100)e),'[]'::jsonb));
end;$$;
revoke all on function dwellune_private.order_ops_read(uuid) from public,anon,authenticated;
grant execute on function dwellune_private.order_ops_read(uuid) to authenticated;
create function public.owner_order_ops_read(p_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$select dwellune_private.order_ops_read(p_id)$$;
revoke all on function public.owner_order_ops_read(uuid) from public,anon,authenticated;
grant execute on function public.owner_order_ops_read(uuid) to authenticated;

create function dwellune_private.order_ops_mutate(p_id uuid,p_action text,p_data jsonb) returns void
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
    when 'note' then
      if reason='' then raise exception 'Note required' using errcode='22023'; end if;
      event_detail:=reason;
    else raise exception 'Unknown operation' using errcode='22023';
  end case;
  insert into dwellune_private.order_events(order_id,actor_id,event,detail) values(p_id,auth.uid(),p_action,event_detail);
end;$$;
revoke all on function dwellune_private.order_ops_mutate(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function dwellune_private.order_ops_mutate(uuid,text,jsonb) to authenticated;
create function public.owner_order_ops_mutate(p_id uuid,p_action text,p_data jsonb) returns void
language sql security invoker set search_path='' as $$select dwellune_private.order_ops_mutate(p_id,p_action,p_data)$$;
revoke all on function public.owner_order_ops_mutate(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.owner_order_ops_mutate(uuid,text,jsonb) to authenticated;

-- Only confirmation is a bulk operation; every row is checked and the batch is atomic.
create function public.owner_order_bulk_confirm(p_ids uuid[],p_verified boolean) returns void
language plpgsql security invoker set search_path='' as $$
declare target uuid;
begin
  if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501'; end if;
  if p_verified is distinct from true or coalesce(cardinality(p_ids),0) not between 1 and 50
    or array_position(p_ids,null) is not null or (select count(distinct id) from unnest(p_ids) id)<>cardinality(p_ids) then
    raise exception 'Select 1–50 distinct orders and confirm' using errcode='22023';
  end if;
  for target in select id from unnest(p_ids) id order by id loop
    perform dwellune_private.order_ops_mutate(target,'confirm','{"verified":true}'::jsonb);
  end loop;
end;$$;
revoke all on function public.owner_order_bulk_confirm(uuid[],boolean) from public,anon,authenticated;
grant execute on function public.owner_order_bulk_confirm(uuid[],boolean) to authenticated;
commit;
