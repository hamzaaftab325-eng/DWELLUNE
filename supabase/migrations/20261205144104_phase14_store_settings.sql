alter table dwellune_private.owner_preferences
  add column settings_revision integer not null default 0 check (settings_revision >= 0),
  add column business_name text not null default '' check (length(business_name) <= 120),
  add column description text not null default '' check (length(description) <= 1000),
  add column support_email text not null default '' check (length(support_email) <= 254),
  add column support_phone text not null default '' check (length(support_phone) <= 20),
  add column whatsapp text not null default '' check (length(whatsapp) <= 20),
  add column business_address text not null default '' check (length(business_address) <= 500),
  add column business_hours text not null default '' check (length(business_hours) <= 250),
  add column policy_privacy text not null default '' check (length(policy_privacy) <= 8000),
  add column policy_terms text not null default '' check (length(policy_terms) <= 8000),
  add column policy_shipping text not null default '' check (length(policy_shipping) <= 8000),
  add column policy_returns text not null default '' check (length(policy_returns) <= 8000),
  add column checkout_allowed boolean not null default true,
  add column cod_allowed boolean not null default true,
  add column maintenance_mode boolean not null default false,
  add column free_shipping_minor bigint check (free_shipping_minor between 1 and 1000000000),
  add column auto_confirm_orders boolean not null default false,
  add column cancel_confirmed_orders boolean not null default true,
  add column returns_allowed boolean not null default true,
  add column return_window_days integer check(return_window_days between 1 and 365),
  add column inclusive_tax_bps integer check(inclusive_tax_bps between 0 and 10000),
  add column notification_events jsonb not null default '{"placed":false,"confirmed":false,"shipped":false,"delivered":false,"cancelled":false}'::jsonb,
  add column sender_name text not null default 'Dwellune' check(length(sender_name) between 1 and 100 and sender_name !~ '[[:cntrl:]<>]'),
  add column sender_email text not null default '' check(length(sender_email)<=254 and (sender_email='' or sender_email ~ '^[^[:space:]<>@]+@[^[:space:]<>@]+[.][^[:space:]<>@]+$')),
  add column reply_to text not null default '' check(length(reply_to)<=254 and (reply_to='' or reply_to ~ '^[^[:space:]<>@]+@[^[:space:]<>@]+[.][^[:space:]<>@]+$')),
  add column email_footer text not null default '' check(length(email_footer)<=500),
  add column published_profile jsonb not null default '{}'::jsonb,
  add column published_policies jsonb not null default '{}'::jsonb,
  add constraint settings_contact_format check (
    (support_email='' or support_email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$') and
    (support_phone='' or support_phone ~ '^[+][1-9][0-9]{7,14}$') and
    (whatsapp='' or whatsapp ~ '^[+][1-9][0-9]{7,14}$')
  );
-- Threshold-only savings have no promotion ID. Keep existing promotion integrity.
alter table public.orders drop constraint orders_promotion_snapshot;
alter table public.orders add constraint orders_promotion_snapshot check(
 (promotion_id is null and merchandise_discount_minor=0 and
   ((shipping_discount_minor=0 and promotion_label is null) or (shipping_discount_minor>0 and promotion_label='Free shipping')))
 or (promotion_id is not null and promotion_label is not null and merchandise_discount_minor+shipping_discount_minor>0)
);
-- Public snapshot contains only expressly published customer-facing fields.
create table public.store_public_settings (
  singleton boolean primary key default true check(singleton),
  profile jsonb not null default '{}'::jsonb,
  policies jsonb not null default '{}'::jsonb,
  ordering_allowed boolean not null default true
);
insert into public.store_public_settings(singleton) values(true);
alter table public.store_public_settings enable row level security;
revoke all on public.store_public_settings from public,anon,authenticated;
grant select on public.store_public_settings to anon,authenticated,service_role;
create policy store_public_settings_read on public.store_public_settings for select to anon,authenticated using(true);
create function dwellune_private.sync_public_settings() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not dwellune_private.is_owner() then
    raise exception 'Owner access required' using errcode='42501';
  end if;
  update public.store_public_settings set profile=new.published_profile,
    policies=new.published_policies,
    ordering_allowed=new.checkout_allowed and new.cod_allowed and not new.maintenance_mode
  where singleton;
  return new;
end; $$;
revoke all on function dwellune_private.sync_public_settings() from public,anon,authenticated;
create trigger owner_public_settings_sync after update of published_profile,published_policies,checkout_allowed,cod_allowed,maintenance_mode
on dwellune_private.owner_preferences for each row execute function dwellune_private.sync_public_settings();

create table dwellune_private.settings_events (
  revision integer primary key check(revision>0),
  actor uuid not null,
  changed_at timestamptz not null default now(),
  changed_fields text[] not null,
  previous_values jsonb not null,
  current_values jsonb not null
);
alter table dwellune_private.settings_events enable row level security;
revoke all on dwellune_private.settings_events from public,anon,authenticated;
grant select on dwellune_private.settings_events to authenticated;
create policy settings_events_owner_read on dwellune_private.settings_events for select to authenticated
  using ((select dwellune_private.is_owner()));

-- Audit all owner updates, including legacy writes during rollback. No owner can forge or delete events through the Data API.
create function dwellune_private.record_settings_change() returns trigger
language plpgsql security definer set search_path='' as $$
declare before_values jsonb; after_values jsonb; changed text[];
begin
  if auth.uid() is null or not dwellune_private.is_owner() then
    raise exception 'Owner access required' using errcode='42501';
  end if;
  before_values := to_jsonb(old) - 'settings_revision';
  after_values := to_jsonb(new) - 'settings_revision';
  new.settings_revision := old.settings_revision;
  if before_values is distinct from after_values then
    select array_agg(k order by k) into changed
    from jsonb_object_keys(after_values) as keys(k)
    where before_values->k is distinct from after_values->k;
    new.settings_revision := old.settings_revision + 1;
    insert into dwellune_private.settings_events(revision,actor,changed_fields,previous_values,current_values)
      values(new.settings_revision,auth.uid(),changed,before_values,after_values);
  end if;
  return new;
end; $$;
revoke all on function dwellune_private.record_settings_change() from public,anon,authenticated;
create trigger owner_settings_record before update on dwellune_private.owner_preferences
for each row execute function dwellune_private.record_settings_change();

create function public.owner_settings_read() returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare result jsonb;
begin
  if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501'; end if;
  select jsonb_build_object('revision',settings_revision,'threshold',low_stock_threshold,
    'fulfillment_note',fulfillment_note,'delivery_cities',(select count(*) from public.delivery_rules where is_active),
    'profile',jsonb_build_object('business_name',business_name,'description',description,'support_email',support_email,'support_phone',support_phone,'whatsapp',whatsapp,'business_address',business_address,'business_hours',business_hours),
    'policies',jsonb_build_object('privacy',policy_privacy,'terms',policy_terms,'shipping',policy_shipping,'returns',policy_returns),
    'published_profile',published_profile,'published_policies',published_policies,
    'commerce_settings',jsonb_build_object('checkout_allowed',checkout_allowed,'cod_allowed',cod_allowed,'maintenance_mode',maintenance_mode,'free_shipping_minor',free_shipping_minor),
    'order_settings',jsonb_build_object('auto_confirm_orders',auto_confirm_orders,'cancel_confirmed_orders',cancel_confirmed_orders,'returns_allowed',returns_allowed,'return_window_days',return_window_days,'inclusive_tax_bps',inclusive_tax_bps),
    'notification_settings',jsonb_build_object('events',notification_events,'sender_name',sender_name,'sender_email',sender_email,'reply_to',reply_to,'email_footer',email_footer),
    'settings_events',coalesce((select jsonb_agg(to_jsonb(e) order by e.revision desc) from
      (select revision,changed_at,changed_fields from dwellune_private.settings_events order by revision desc limit 20) e),'[]'::jsonb))
  into result from dwellune_private.owner_preferences where singleton;
  return result;
end; $$;
revoke all on function public.owner_settings_read() from public,anon,authenticated;
grant execute on function public.owner_settings_read() to authenticated;

create function public.owner_settings_write(p_revision integer,p_group text,p_values jsonb) returns text
language plpgsql security invoker set search_path='' as $$
declare affected integer;
begin
  if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501'; end if;
  if p_revision is null or p_revision<0 or jsonb_typeof(p_values) is distinct from 'object' or length(p_values::text)>24000 then
    raise exception 'Invalid settings' using errcode='22023';
  end if;
  case p_group
    when 'profile' then
      if not (p_values ?& array['business_name','description','support_email','support_phone','whatsapp','business_address','business_hours']) or p_values-array['business_name','description','support_email','support_phone','whatsapp','business_address','business_hours']<>'{}'::jsonb
        or exists(select 1 from jsonb_each(p_values) v where jsonb_typeof(v.value)<>'string') then
        raise exception 'Invalid profile' using errcode='22023';
      end if;
      update dwellune_private.owner_preferences set
        business_name=btrim(p_values->>'business_name'),
        description=btrim(p_values->>'description'),
        support_email=btrim(p_values->>'support_email'),
        support_phone=btrim(p_values->>'support_phone'),
        whatsapp=btrim(p_values->>'whatsapp'),
        business_address=btrim(p_values->>'business_address'),
        business_hours=btrim(p_values->>'business_hours')
      where singleton and settings_revision=p_revision;
    when 'publish_profile' then
      if p_values<>'{}'::jsonb then raise exception 'Invalid publication' using errcode='22023'; end if;
      update dwellune_private.owner_preferences set published_profile=jsonb_strip_nulls(jsonb_build_object(
        'business_name',nullif(business_name,''),'description',nullif(description,''),'support_email',nullif(support_email,''),
        'support_phone',nullif(support_phone,''),'whatsapp',nullif(whatsapp,''),'business_hours',nullif(business_hours,'')))
      where singleton and settings_revision=p_revision;
    when 'publish_policy' then
      if p_values-array['policy']<>'{}'::jsonb or coalesce(p_values->>'policy','') not in ('privacy','terms','shipping','returns') then
        raise exception 'Invalid publication' using errcode='22023';
      end if;
      update dwellune_private.owner_preferences set published_policies=published_policies||jsonb_build_object(p_values->>'policy',
        case p_values->>'policy' when 'privacy' then policy_privacy when 'terms' then policy_terms when 'shipping' then policy_shipping else policy_returns end)
      where singleton and settings_revision=p_revision and length(btrim(case p_values->>'policy' when 'privacy' then policy_privacy when 'terms' then policy_terms when 'shipping' then policy_shipping else policy_returns end))>0;
    when 'commerce' then
      if not (p_values ?& array['checkout_allowed','cod_allowed','maintenance_mode','free_shipping_minor'])
        or p_values-array['checkout_allowed','cod_allowed','maintenance_mode','free_shipping_minor']<>'{}'::jsonb
        or exists(select 1 from jsonb_each(p_values) v where v.key<>'free_shipping_minor' and jsonb_typeof(v.value)<>'boolean')
        or (jsonb_typeof(p_values->'free_shipping_minor')<>'null' and
          (jsonb_typeof(p_values->'free_shipping_minor')<>'number' or (p_values->>'free_shipping_minor') !~ '^[0-9]{1,10}$')) then
        raise exception 'Invalid commerce settings' using errcode='22023';
      end if;
      update dwellune_private.owner_preferences set checkout_allowed=(p_values->>'checkout_allowed')::boolean,
        cod_allowed=(p_values->>'cod_allowed')::boolean,maintenance_mode=(p_values->>'maintenance_mode')::boolean,
        free_shipping_minor=(p_values->>'free_shipping_minor')::bigint
      where singleton and settings_revision=p_revision;
    when 'order_rules' then
      if not (p_values ?& array['auto_confirm_orders','cancel_confirmed_orders','returns_allowed','return_window_days','inclusive_tax_bps'])
        or p_values-array['auto_confirm_orders','cancel_confirmed_orders','returns_allowed','return_window_days','inclusive_tax_bps']<>'{}'::jsonb
        or exists(select 1 from jsonb_each(p_values) v where v.key in ('auto_confirm_orders','cancel_confirmed_orders','returns_allowed') and jsonb_typeof(v.value)<>'boolean')
        or exists(select 1 from jsonb_each(p_values) v where v.key in ('return_window_days','inclusive_tax_bps') and jsonb_typeof(v.value)<>'null'
          and (jsonb_typeof(v.value)<>'number' or (v.value #>> '{}') !~ '^[0-9]{1,5}$')) then
        raise exception 'Invalid order rules' using errcode='22023';
      end if;
      update dwellune_private.owner_preferences set auto_confirm_orders=(p_values->>'auto_confirm_orders')::boolean,
        cancel_confirmed_orders=(p_values->>'cancel_confirmed_orders')::boolean,returns_allowed=(p_values->>'returns_allowed')::boolean,
        return_window_days=(p_values->>'return_window_days')::integer,inclusive_tax_bps=(p_values->>'inclusive_tax_bps')::integer
      where singleton and settings_revision=p_revision;
    when 'notifications' then
      if not (p_values ?& array['events','sender_name','sender_email','reply_to','email_footer'])
       or p_values-array['events','sender_name','sender_email','reply_to','email_footer']<>'{}'::jsonb
       or jsonb_typeof(p_values->'events') is distinct from 'object'
       or not ((p_values->'events') ?& array['placed','confirmed','shipped','delivered','cancelled'])
       or (p_values->'events')-array['placed','confirmed','shipped','delivered','cancelled']<>'{}'::jsonb
       or exists(select 1 from jsonb_each(p_values->'events') v where jsonb_typeof(v.value)<>'boolean')
       or exists(select 1 from jsonb_each(p_values) v where v.key<>'events' and jsonb_typeof(v.value)<>'string') then
        raise exception 'Invalid notification configuration' using errcode='22023';
      end if;
      update dwellune_private.owner_preferences set notification_events=p_values->'events',
        sender_name=btrim(p_values->>'sender_name'),sender_email=btrim(p_values->>'sender_email'),
        reply_to=btrim(p_values->>'reply_to'),email_footer=p_values->>'email_footer'
      where singleton and settings_revision=p_revision;
    when 'preferences' then
      if not (p_values ?& array['threshold','fulfillment_note']) or p_values-array['threshold','fulfillment_note']<>'{}'::jsonb
        or jsonb_typeof(p_values->'threshold') is distinct from 'number'
        or (p_values->>'threshold') !~ '^[0-9]{1,5}$'
        or jsonb_typeof(p_values->'fulfillment_note') is distinct from 'string' then
        raise exception 'Invalid preferences' using errcode='22023';
      end if;
      update dwellune_private.owner_preferences set low_stock_threshold=(p_values->>'threshold')::integer,
        fulfillment_note=p_values->>'fulfillment_note' where singleton and settings_revision=p_revision;
    when 'privacy' then
      if p_values-array['body']<>'{}'::jsonb or jsonb_typeof(p_values->'body') is distinct from 'string' then
        raise exception 'Invalid policy draft' using errcode='22023';
      end if;
      update dwellune_private.owner_preferences set policy_privacy=p_values->>'body'
      where singleton and settings_revision=p_revision;
    when 'terms' then
      if p_values-array['body']<>'{}'::jsonb or jsonb_typeof(p_values->'body') is distinct from 'string' then
        raise exception 'Invalid policy draft' using errcode='22023';
      end if;
      update dwellune_private.owner_preferences set policy_terms=p_values->>'body'
      where singleton and settings_revision=p_revision;
    when 'shipping' then
      if p_values-array['body']<>'{}'::jsonb or jsonb_typeof(p_values->'body') is distinct from 'string' then
        raise exception 'Invalid policy draft' using errcode='22023';
      end if;
      update dwellune_private.owner_preferences set policy_shipping=p_values->>'body'
      where singleton and settings_revision=p_revision;
    when 'returns' then
      if p_values-array['body']<>'{}'::jsonb or jsonb_typeof(p_values->'body') is distinct from 'string' then
        raise exception 'Invalid policy draft' using errcode='22023';
      end if;
      update dwellune_private.owner_preferences set policy_returns=p_values->>'body'
      where singleton and settings_revision=p_revision;
    else raise exception 'Unknown settings group' using errcode='22023';
  end case;
  get diagnostics affected=row_count;
  if affected<>1 then return 'conflict'; end if;
  return 'saved';
end; $$;
revoke all on function public.owner_settings_write(integer,text,jsonb) from public,anon,authenticated;
grant execute on function public.owner_settings_write(integer,text,jsonb) to authenticated;

create or replace function dwellune_private.promoted_quote(p_items jsonb,p_city text,p_phone text,p_code text,p_lock boolean)
returns jsonb language plpgsql volatile set search_path='' as $$
declare q jsonb; promo dwellune_private.promotions%rowtype; winner dwellune_private.promotions%rowtype; code_value text:=nullif(upper(btrim(coalesce(p_code,''))),''); gross bigint; capacity bigint; qty bigint; saving bigint; best bigint:=0; ship integer:=0; merch bigint:=0; eligible jsonb; chosen jsonb; line jsonb; result_items jsonb:='[]'; running bigint:=0; previous bigint:=0; allocation bigint; line_capacity bigint; delivery integer; ops dwellune_private.owner_preferences%rowtype;
begin
 if p_lock then
  select * into strict ops from dwellune_private.owner_preferences where singleton for share;
 else
  select * into strict ops from dwellune_private.owner_preferences where singleton;
 end if;
 if not ops.checkout_allowed or not ops.cod_allowed or ops.maintenance_mode then
  raise exception 'Ordering unavailable' using errcode='DW007';
 end if;
 if code_value is not null and code_value !~ '^[A-Z0-9][A-Z0-9_-]{2,31}$' then raise exception 'Promotion unavailable' using errcode='DW006';end if;
 if p_phone is not null and p_phone !~ '^[+]92[1-9][0-9]{9}$' then raise exception 'Invalid phone' using errcode='22023';end if;
 q:=dwellune_private.checkout_quote(dwellune_private.normalize_checkout_items(p_items),p_city,p_lock);
 delivery:=(q->>'delivery_minor')::integer;
 for promo in select * from dwellune_private.promotions p where p.enabled and p.starts_at<=now() and (p.ends_at is null or p.ends_at>now())
  and (code_value is null and p.method='automatic' or p.method='code' and p.code=code_value) order by p.id loop
  if promo.max_uses is not null and (select count(*) from public.orders where promotion_id=promo.id and order_status<>'cancelled')>=promo.max_uses then continue;end if;
  if promo.per_phone is not null and (p_phone is null or (select count(*) from public.orders where promotion_id=promo.id and phone=p_phone and order_status<>'cancelled')>=promo.per_phone) then continue;end if;
  select coalesce(sum((x->>'line_total_minor')::bigint),0),coalesce(sum((x->>'quantity')::int),0),coalesce(jsonb_agg(x order by x->>'sku'),'[]'::jsonb)
  into gross,qty,eligible from jsonb_array_elements(q->'items') x join public.catalog_variants v on v.sku=x->>'sku' join public.catalog_products p on p.id=v.product_id
  where promo.scope='all' or promo.scope='products' and p.id=any(promo.targets) or promo.scope='categories' and p.category_id=any(promo.targets);
  if qty=0 or gross<promo.min_minor or qty<promo.min_quantity then continue;end if;
  -- COD requires positive merchandise credit per unit; no fully free merchandise orders.
  saving:=case promo.kind when 'shipping' then coalesce(delivery,0) when 'percentage' then least(gross*promo.amount/100,gross-qty) else least(promo.amount::bigint,gross-qty) end;
  if saving>best then best:=saving;winner:=promo;chosen:=eligible;capacity:=gross-qty;end if;
 end loop;
 if code_value is not null and best=0 and p_city is not null then raise exception 'Promotion unavailable' using errcode='DW006';end if;
 if best>0 then if winner.kind='shipping' then ship:=best::integer;else merch:=best;end if;end if;
 for line in select value from jsonb_array_elements(q->'items') loop
  allocation:=0;
  if merch>0 and exists(select 1 from jsonb_array_elements(chosen) x where x->>'sku'=line->>'sku') then
   line_capacity:=(line->>'line_total_minor')::bigint-(line->>'quantity')::int;
   running:=running+line_capacity;
   allocation:=floor(running::numeric*merch/capacity)::bigint-previous;
   previous:=previous+allocation;
  end if;
  result_items:=result_items||jsonb_build_array(line||jsonb_build_object('discount_minor',allocation));
 end loop;
 -- Apply the store threshold to net merchandise subtotal, never to shipping fees.
 if delivery is not null and ops.free_shipping_minor is not null
   and (q->>'subtotal_minor')::bigint-merch>=ops.free_shipping_minor then
   ship:=delivery;
 end if;
 q:=q||jsonb_build_object('items',result_items,'merchandise_discount_minor',merch,'shipping_discount_minor',ship,'delivery_minor',delivery-ship,'total_minor',(q->>'subtotal_minor')::bigint-merch+delivery-ship,'promotion_id',winner.id,'promotion_label',case when winner.id is not null then coalesce(winner.code,winner.title) when ship>0 then 'Free shipping' end,'promotion_revision',winner.revision);
 q:=q||jsonb_build_object('inclusive_tax_bps',ops.inclusive_tax_bps,'inclusive_tax_minor',
   case when ops.inclusive_tax_bps is null then null
   else round(((q->>'subtotal_minor')::numeric-merch)*ops.inclusive_tax_bps/(10000+ops.inclusive_tax_bps))::bigint end);
 return q||jsonb_build_object('quote_token',encode(sha256(convert_to(q::text,'UTF8')),'hex'));
end;$$;

-- Snapshot the approved settings for each new order. Historical orders retain null snapshots.
alter table public.orders
 add column settings_snapshot jsonb,
 add column inclusive_tax_bps integer check(inclusive_tax_bps between 0 and 10000),
 add column inclusive_tax_minor bigint check(inclusive_tax_minor between 0 and subtotal_minor-merchandise_discount_minor),
 add constraint orders_tax_snapshot_pair check((inclusive_tax_bps is null)=(inclusive_tax_minor is null));
grant select(inclusive_tax_minor,inclusive_tax_bps) on public.orders to authenticated;
create function dwellune_private.snapshot_order_rules() returns trigger
language plpgsql security definer set search_path='' as $$
declare ops dwellune_private.owner_preferences%rowtype;
begin
 if tg_op='UPDATE' then
  if (new.settings_snapshot,new.inclusive_tax_bps,new.inclusive_tax_minor) is distinct from
     (old.settings_snapshot,old.inclusive_tax_bps,old.inclusive_tax_minor) then
    raise exception 'Order settings snapshot is immutable' using errcode='23514';
  end if;
  if old.order_status='confirmed' and new.order_status='cancelled'
     and old.settings_snapshot->>'cancel_confirmed_orders'='false' then
    raise exception 'Confirmed order cancellation is not allowed by its saved rules' using errcode='23514';
  end if;
  return new;
 end if;
 select * into strict ops from dwellune_private.owner_preferences where singleton for share;
 new.settings_snapshot:=jsonb_build_object('auto_confirm_orders',ops.auto_confirm_orders,
   'cancel_confirmed_orders',ops.cancel_confirmed_orders,'returns_allowed',ops.returns_allowed,'return_window_days',ops.return_window_days);
 new.inclusive_tax_bps:=ops.inclusive_tax_bps;
 new.inclusive_tax_minor:=case when ops.inclusive_tax_bps is null then null
   else round((new.subtotal_minor-new.merchandise_discount_minor)::numeric*ops.inclusive_tax_bps/(10000+ops.inclusive_tax_bps))::bigint end;
 if ops.auto_confirm_orders and new.order_status='placed' then new.order_status:='confirmed'; end if;
 return new;
end;$$;
revoke all on function dwellune_private.snapshot_order_rules() from public,anon,authenticated;
create trigger order_settings_snapshot before insert or update on public.orders
 for each row execute function dwellune_private.snapshot_order_rules();

create function dwellune_private.enforce_return_rules() returns trigger
language plpgsql security definer set search_path='' as $$
declare rules jsonb; delivered timestamptz; days integer;
begin
 select settings_snapshot into strict rules from public.orders where id=new.order_id;
 if rules is null then return new; end if;
 if rules->>'returns_allowed'='false' then raise exception 'Returns disabled by order policy' using errcode='23514';end if;
 days:=(rules->>'return_window_days')::integer;
 if days is not null then
  select max(created_at) into delivered from dwellune_private.order_events
   where order_id=new.order_id and event='order_status' and detail='shipped → delivered';
  if delivered is null or now()>delivered+make_interval(days=>days) then
   raise exception 'Return window expired or delivery not verified' using errcode='23514';
  end if;
 end if;
 return new;
end;$$;
revoke all on function dwellune_private.enforce_return_rules() from public,anon,authenticated;
create trigger order_return_settings_guard before insert on dwellune_private.order_returns
 for each row execute function dwellune_private.enforce_return_rules();

-- Private delivery ledger. Disabled by default; does not email any customer itself.
alter table public.orders add column recipient_email text check(length(recipient_email)<=254 and recipient_email ~ '^[^[:space:]<>@]+@[^[:space:]<>@]+[.][^[:space:]<>@]+$');
create table dwellune_private.notification_outbox(
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.orders(id),
 event text not null check(event in ('placed','confirmed','shipped','delivered','cancelled')),
 recipient text not null,
 sender_name text not null,
 sender_email text not null,
 reply_to text not null,
 footer text not null,
 order_reference text not null,
 total_minor bigint not null,
 created_at timestamptz not null default now(),
 next_attempt timestamptz not null default now(),
 attempts integer not null default 0 check(attempts between 0 and 3),
 status text not null default 'pending' check(status in ('pending','sending','accepted','failed')),
 lease_until timestamptz,
 lease_id uuid,
 accepted_at timestamptz,
 provider_id text,
 last_failure text,
 unique(order_id,event)
);
alter table dwellune_private.notification_outbox enable row level security;
revoke all on dwellune_private.notification_outbox from public,anon,authenticated,service_role;
create index notification_outbox_due on dwellune_private.notification_outbox(next_attempt) where status in ('pending','sending');

create function dwellune_private.queue_order_notification() returns trigger
language plpgsql security definer set search_path='' as $$
declare ops dwellune_private.owner_preferences%rowtype; event_name text; event_names text[];
begin
 if new.recipient_email is null then return new;end if;
 if tg_op='UPDATE' then
  if old.order_status is not distinct from new.order_status and old.recipient_email is not distinct from new.recipient_email then return new;end if;
 end if;
 select * into strict ops from dwellune_private.owner_preferences where singleton;
 if ops.sender_email='' then return new;end if;
 -- An email added in the order-placement transaction records the initial events once.
 event_names:=case when tg_op='INSERT' then
   case when new.order_status='confirmed' then array['placed','confirmed'] else array[new.order_status] end
   when old.recipient_email is null and new.recipient_email is not null then
   case when new.order_status='confirmed' then array['placed','confirmed'] else array[new.order_status] end
   else array[new.order_status] end;
 foreach event_name in array event_names loop
  if coalesce((ops.notification_events->>event_name)::boolean,false) then
   insert into dwellune_private.notification_outbox(order_id,event,recipient,sender_name,sender_email,reply_to,footer,order_reference,total_minor)
   values(new.id,event_name,new.recipient_email,ops.sender_name,ops.sender_email,ops.reply_to,ops.email_footer,new.order_reference,new.total_minor)
   on conflict(order_id,event) do nothing;
  end if;
 end loop;
 return new;
end;$$;
revoke all on function dwellune_private.queue_order_notification() from public,anon,authenticated;
create trigger order_notification_queue after insert or update of order_status,recipient_email on public.orders
for each row execute function dwellune_private.queue_order_notification();

-- Preserve the original order placement implementation and its inventory/quote checks.
-- Serialize email attachment with its existing request-id lock, and do not alter a retry's recipient.
create function public.place_settings_cod_order(
 p_items jsonb,p_city_slug text,p_recipient_name text,p_phone text,p_address text,p_postal_code text,
 p_request_id uuid,p_expected_total_minor bigint,p_code text,p_quote_token text,p_email text
) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare prior public.orders%rowtype; result jsonb; normalized_email text:=nullif(btrim(p_email),''); existed boolean;
begin
 if normalized_email is not null and (length(normalized_email)>254 or normalized_email !~ '^[^[:space:]<>@]+@[^[:space:]<>@]+[.][^[:space:]<>@]+$') then
  raise exception 'Invalid email' using errcode='22023';end if;
 if p_request_id is null then raise exception 'Invalid request' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_request_id::text,527695));
 select * into prior from public.orders where request_id=p_request_id;
 existed:=found;
 if existed and prior.recipient_email is distinct from normalized_email then raise exception 'Request email changed' using errcode='DW005';end if;
 result:=public.place_promoted_cod_order(p_items,p_city_slug,p_recipient_name,p_phone,p_address,p_postal_code,p_request_id,p_expected_total_minor,p_code,p_quote_token);
 if not existed and normalized_email is not null then
  update public.orders set recipient_email=normalized_email where request_id=p_request_id;
 end if;
 return result;
end;$$;
revoke all on function public.place_settings_cod_order(jsonb,text,text,text,text,text,uuid,bigint,text,text,text) from public,anon,authenticated;
grant execute on function public.place_settings_cod_order(jsonb,text,text,text,text,text,uuid,bigint,text,text,text) to service_role;

-- Short lease and finite retry horizon; a worker may only acknowledge its own current lease.
create function public.notification_claim() returns jsonb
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
 return to_jsonb(picked);
end;$$;
revoke all on function public.notification_claim() from public,anon,authenticated;
grant execute on function public.notification_claim() to service_role;
create function public.notification_finish(p_id uuid,p_lease_id uuid,p_provider_id text,p_retry boolean) returns boolean
language plpgsql volatile security definer set search_path='' as $$
declare affected integer;
begin
 if p_provider_id is not null and (length(p_provider_id)>128 or p_provider_id !~ '^[a-zA-Z0-9_-]+$') then
  raise exception 'Invalid provider reference' using errcode='22023';end if;
 update dwellune_private.notification_outbox set status=case when p_provider_id is not null then 'accepted' when p_retry and attempts<3 then 'pending' else 'failed' end,
 accepted_at=case when p_provider_id is not null then now() end,provider_id=p_provider_id,
 next_attempt=now()+make_interval(mins=>attempts*5),last_failure=case when p_provider_id is null then 'provider_rejected_or_unavailable' end,
 lease_until=null,lease_id=null
 where id=p_id and lease_id=p_lease_id and status='sending' and lease_until>=now();
 get diagnostics affected=row_count;return affected=1;
end;$$;
revoke all on function public.notification_finish(uuid,uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.notification_finish(uuid,uuid,text,boolean) to service_role;
create function public.owner_notification_summary() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not dwellune_private.is_owner() then raise exception 'Owner required' using errcode='42501';end if;
 return jsonb_build_object('pending',(select count(*) from dwellune_private.notification_outbox where status in ('pending','sending')),
 'accepted',(select count(*) from dwellune_private.notification_outbox where status='accepted'),
 'failed',(select count(*) from dwellune_private.notification_outbox where status='failed'));
end;$$;
revoke all on function public.owner_notification_summary() from public,anon,authenticated;
grant execute on function public.owner_notification_summary() to authenticated;

-- AAL1 is sufficient only for owners without a verified second factor.
-- The separate minimal auth-state RPC lets the login screen direct a real owner to MFA without granting workspace access.
create or replace function dwellune_private.is_owner() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from dwellune_private.owner_accounts o
 where o.user_id=(select auth.uid()) and coalesce((select auth.jwt())->>'is_anonymous','false')<>'true')
 and (coalesce((select auth.jwt())->>'aal','aal1')='aal2'
  or not exists(select 1 from auth.mfa_factors f where f.user_id=(select auth.uid()) and f.status='verified'));
$$;
create function public.owner_auth_state() returns jsonb
language sql stable security definer set search_path='' as $$
 select case when exists(select 1 from dwellune_private.owner_accounts o
   where o.user_id=(select auth.uid()) and coalesce((select auth.jwt())->>'is_anonymous','false')<>'true')
 then jsonb_build_object('member',true,'user_id',(select auth.uid()),
   'needs_mfa',coalesce((select auth.jwt())->>'aal','aal1')<>'aal2' and exists(select 1 from auth.mfa_factors f where f.user_id=(select auth.uid()) and f.status='verified'))
 else jsonb_build_object('member',false) end;
$$;
revoke all on function public.owner_auth_state() from public,anon,authenticated;
grant execute on function public.owner_auth_state() to authenticated;

-- Durable reservation for QA preview sends. A second request cannot resend an uncertain test.
create table dwellune_private.email_test_reservations(
 key text primary key check(key ~ '^[a-f0-9]{64}$'),
 created_at timestamptz not null default now(),
 owner_id uuid not null
);
alter table dwellune_private.email_test_reservations enable row level security;
revoke all on dwellune_private.email_test_reservations from public,anon,authenticated,service_role;
create function public.owner_email_test_reserve(p_key text,p_revision integer) returns boolean
language plpgsql volatile security definer set search_path='' as $$
declare affected integer;
begin
 if not dwellune_private.is_owner() then raise exception 'Owner required' using errcode='42501';end if;
 if p_key is null or p_key !~ '^[a-f0-9]{64}$' then raise exception 'Invalid test key' using errcode='22023';end if;
 if not exists(select 1 from dwellune_private.owner_preferences where singleton and settings_revision=p_revision) then return false;end if;
 insert into dwellune_private.email_test_reservations(key,owner_id) values(p_key,auth.uid()) on conflict do nothing;
 get diagnostics affected=row_count;return affected=1;
end;$$;
revoke all on function public.owner_email_test_reserve(text,integer) from public,anon,authenticated;
grant execute on function public.owner_email_test_reserve(text,integer) to authenticated;
