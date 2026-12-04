begin;
create table dwellune_private.promotions(
 id uuid primary key default gen_random_uuid(),
 title text not null check(length(title) between 2 and 100),
 method text not null check(method in ('code','automatic')),
 code text unique check(code is null or code ~ '^[A-Z0-9][A-Z0-9_-]{2,31}$'),
 kind text not null check(kind in ('percentage','fixed','shipping')),
 amount integer not null check(amount>=0),
 scope text not null check(scope in ('all','products','categories')),
 targets uuid[] not null default '{}',
 min_minor bigint not null default 0 check(min_minor between 0 and 1000000000000),
 min_quantity integer not null default 0 check(min_quantity between 0 and 600),
 max_uses integer check(max_uses between 1 and 1000000),
 per_phone integer check(per_phone between 1 and 1000000),
 starts_at timestamptz not null, ends_at timestamptz,
 enabled boolean not null default true,
 revision bigint not null default 1,
 created_at timestamptz not null default now(),
 check((method='code')=(code is not null)),
 check((kind='percentage' and amount between 1 and 99) or (kind='fixed' and amount>0) or (kind='shipping' and amount=0)),
 check((scope='all' and cardinality(targets)=0) or (scope<>'all' and cardinality(targets) between 1 and 100)),
 check(ends_at is null or ends_at>starts_at)
);
create table dwellune_private.promotion_events(
 id uuid primary key default gen_random_uuid(),promotion_id uuid not null references dwellune_private.promotions(id),
 actor_id uuid not null, before_value jsonb,after_value jsonb not null,created_at timestamptz not null default now()
);
alter table dwellune_private.promotions enable row level security;
alter table dwellune_private.promotion_events enable row level security;
revoke all on dwellune_private.promotions,dwellune_private.promotion_events from public,anon,authenticated;
alter table public.orders add column merchandise_discount_minor bigint not null default 0,
 add column shipping_discount_minor integer not null default 0 check(shipping_discount_minor>=0),
 add column promotion_id uuid references dwellune_private.promotions(id),
 add column promotion_label text,
 add constraint orders_discount_bounds check(merchandise_discount_minor>=0 and merchandise_discount_minor<subtotal_minor),
 add constraint orders_promotion_snapshot check((promotion_id is null and promotion_label is null and merchandise_discount_minor=0 and shipping_discount_minor=0) or (promotion_id is not null and promotion_label is not null and merchandise_discount_minor+shipping_discount_minor>0));
alter table public.orders drop constraint orders_check;
alter table public.orders add constraint orders_total_matches_discount check(total_minor=subtotal_minor-merchandise_discount_minor+delivery_minor and total_minor>0);
alter table public.order_items add column discount_minor bigint not null default 0 check(discount_minor>=0 and discount_minor<=line_total_minor-quantity);
grant select(merchandise_discount_minor,shipping_discount_minor,promotion_label) on public.orders to authenticated;
create index orders_promotion_phone_idx on public.orders(promotion_id,phone) where promotion_id is not null and order_status<>'cancelled';
create index promotion_events_id_idx on dwellune_private.promotion_events(promotion_id,created_at desc);

-- Explicit owner-only configuration; one serialized lock protects changes and redemption.
create function dwellune_private.promotion_save(p_id uuid,p_revision bigint,p_data jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare previous dwellune_private.promotions%rowtype; saved dwellune_private.promotions%rowtype; selected uuid[]; dest text;
begin
 if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501';end if;
 if p_id is null or p_revision is null or p_revision<0 or jsonb_typeof(p_data) is distinct from 'object' then raise exception 'Invalid promotion' using errcode='22023';end if;
 if jsonb_typeof(p_data->'targets') is distinct from 'array' or jsonb_array_length(p_data->'targets')>100 then raise exception 'Invalid eligibility' using errcode='22023';end if;
 select coalesce(array_agg(distinct x::uuid),'{}') into selected from jsonb_array_elements_text(p_data->'targets') x;
 dest:=p_data->>'scope';
 if dest='products' and (select count(*) from public.catalog_products where id=any(selected))<>cardinality(selected)
 or dest='categories' and (select count(*) from public.catalog_categories where id=any(selected))<>cardinality(selected)
 then raise exception 'Unknown eligibility selection' using errcode='22023';end if;
 perform pg_advisory_xact_lock(71212001::bigint);
 select * into previous from dwellune_private.promotions where id=p_id for update;
 if coalesce(previous.revision,0)<>p_revision then raise exception 'Promotion changed; refresh' using errcode='40001';end if;
 if (select count(*) from dwellune_private.promotions where id<>p_id and enabled and method='automatic' and (ends_at is null or ends_at>now()))>=100
 and p_data->>'method'='automatic' and (p_data->>'enabled')::boolean then raise exception 'Archive unused automatic offers' using errcode='22023';end if;
 insert into dwellune_private.promotions(id,title,method,code,kind,amount,scope,targets,min_minor,min_quantity,max_uses,per_phone,starts_at,ends_at,enabled)
 values(p_id,btrim(p_data->>'title'),p_data->>'method',nullif(upper(btrim(p_data->>'code')),''),p_data->>'kind',(p_data->>'amount')::integer,dest,selected,(p_data->>'min_minor')::bigint,(p_data->>'min_quantity')::integer,(p_data->>'max_uses')::integer,(p_data->>'per_phone')::integer,(p_data->>'starts_at')::timestamptz,(p_data->>'ends_at')::timestamptz,(p_data->>'enabled')::boolean)
 on conflict(id) do update set title=excluded.title,method=excluded.method,code=excluded.code,kind=excluded.kind,amount=excluded.amount,scope=excluded.scope,targets=excluded.targets,min_minor=excluded.min_minor,min_quantity=excluded.min_quantity,max_uses=excluded.max_uses,per_phone=excluded.per_phone,starts_at=excluded.starts_at,ends_at=excluded.ends_at,enabled=excluded.enabled,revision=promotions.revision+1
 returning * into saved;
 insert into dwellune_private.promotion_events(promotion_id,actor_id,before_value,after_value) values(saved.id,auth.uid(),case when previous.id is null then null else to_jsonb(previous) end,to_jsonb(saved));
 return saved.id;
end;$$;
revoke all on function dwellune_private.promotion_save(uuid,bigint,jsonb) from public,anon,authenticated;
grant execute on function dwellune_private.promotion_save(uuid,bigint,jsonb) to authenticated;
create function public.owner_promotion_save(p_id uuid,p_revision bigint,p_data jsonb)
returns uuid language sql security invoker set search_path='' as $$select dwellune_private.promotion_save(p_id,p_revision,p_data)$$;
revoke all on function public.owner_promotion_save(uuid,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.owner_promotion_save(uuid,bigint,jsonb) to authenticated;

create function dwellune_private.promotion_directory(p_query text,p_filter text,p_sort text,p_offset integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; needle text:=lower(btrim(coalesce(p_query,'')));
begin
 if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501';end if;
 if length(needle)>100 or p_filter is null or p_filter not in ('all','active','scheduled','expired','disabled','exhausted') or p_sort is null or p_sort not in ('default','asc','desc') or p_offset is null or p_offset not between 0 and 1000000 then raise exception 'Invalid filters' using errcode='22023';end if;
 with offers as materialized(select p.*,case when not enabled then 'disabled' when ends_at<=now() then 'expired' when starts_at>now() then 'scheduled' when max_uses is not null and (select count(*) from public.orders o where o.promotion_id=p.id and o.order_status<>'cancelled')>=max_uses then 'exhausted' else 'active' end status,
 (select count(*) from public.orders o where o.promotion_id=p.id and o.order_status<>'cancelled') used,
 (select coalesce(sum(o.merchandise_discount_minor+o.shipping_discount_minor),0)::text from public.orders o where o.promotion_id=p.id and o.order_status<>'cancelled') savings_minor
 from dwellune_private.promotions p),
 filtered as materialized(select * from offers where strpos(lower(concat_ws(' ',title,code)),needle)>0 and (p_filter='all' or status=p_filter)),
 page as (select * from filtered order by case when p_sort='asc' then created_at end asc,created_at desc,id limit 50 offset p_offset)
 select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(page) order by case when p_sort='asc' then created_at end asc,created_at desc,id) from page),'[]'::jsonb),
 'total',(select count(*) from filtered),
 'start_default',to_char(timezone('Asia/Karachi',now()-interval '1 minute'),'YYYY-MM-DD"T"HH24:MI'),
 'summary',(select jsonb_build_object('active',count(*) filter(where status='active'),'scheduled',count(*) filter(where status='scheduled'),'expired',count(*) filter(where status='expired'),'used',coalesce(sum(used),0)) from offers),
 'products',(select coalesce(jsonb_agg(to_jsonb(x) order by x.name,x.id),'[]'::jsonb) from (select id,name from public.catalog_products order by name,id limit 501)x),
 'categories',(select coalesce(jsonb_agg(to_jsonb(x) order by x.name,x.id),'[]'::jsonb) from (select id,name from public.catalog_categories order by name,id limit 501)x))
 into result;
 return result;
end;$$;
revoke all on function dwellune_private.promotion_directory(text,text,text,integer) from public,anon,authenticated;
grant execute on function dwellune_private.promotion_directory(text,text,text,integer) to authenticated;
create function public.owner_promotion_directory(p_query text default '',p_filter text default 'all',p_sort text default 'default',p_offset integer default 0)
returns jsonb language sql stable security invoker set search_path='' as $$select dwellune_private.promotion_directory(p_query,p_filter,p_sort,p_offset)$$;
revoke all on function public.owner_promotion_directory(text,text,text,integer) from public,anon,authenticated;
grant execute on function public.owner_promotion_directory(text,text,text,integer) to authenticated;

-- Quote uses authoritative item prices. One promotion only. Allocate integer savings across eligible lines.
create function dwellune_private.promoted_quote(p_items jsonb,p_city text,p_phone text,p_code text,p_lock boolean)
returns jsonb language plpgsql volatile set search_path='' as $$
declare q jsonb; promo dwellune_private.promotions%rowtype; winner dwellune_private.promotions%rowtype; code_value text:=nullif(upper(btrim(coalesce(p_code,''))),''); gross bigint; capacity bigint; qty bigint; saving bigint; best bigint:=0; ship integer:=0; merch bigint:=0; eligible jsonb; chosen jsonb; line jsonb; result_items jsonb:='[]'; running bigint:=0; previous bigint:=0; allocation bigint; line_capacity bigint; delivery integer;
begin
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
 q:=q||jsonb_build_object('items',result_items,'merchandise_discount_minor',merch,'shipping_discount_minor',ship,'delivery_minor',delivery-ship,'total_minor',(q->>'subtotal_minor')::bigint-merch+delivery-ship,'promotion_id',winner.id,'promotion_label',case when winner.id is not null then coalesce(winner.code,winner.title) end,'promotion_revision',winner.revision);
 return q||jsonb_build_object('quote_token',encode(sha256(convert_to(q::text,'UTF8')),'hex'));
end;$$;
revoke all on function dwellune_private.promoted_quote(jsonb,text,text,text,boolean) from public,anon,authenticated,service_role;
create function public.quote_promoted_checkout(p_items jsonb,p_city_slug text,p_phone text,p_code text)
returns jsonb language sql volatile security definer set search_path='' as $$select dwellune_private.promoted_quote(p_items,p_city_slug,p_phone,p_code,false)$$;
revoke all on function public.quote_promoted_checkout(jsonb,text,text,text) from public,anon,authenticated;
grant execute on function public.quote_promoted_checkout(jsonb,text,text,text) to service_role;

create function public.place_promoted_cod_order(
  p_items jsonb,
  p_city_slug text,
  p_recipient_name text,
  p_phone text,
  p_address text,
  p_postal_code text,
  p_request_id uuid,
  p_expected_total_minor bigint,
  p_code text,
  p_quote_token text
)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  normalized_items jsonb := dwellune_private.normalize_checkout_items(p_items);
  recipient text := btrim(p_recipient_name);
  normalized_phone text := translate(p_phone, E'() -\t', '');
  address text := btrim(regexp_replace(p_address, '[[:space:]]+', ' ', 'g'));
  postal text := nullif(btrim(p_postal_code), '');
  signature bytea;
  quote jsonb;
  placed_order public.orders%rowtype;
begin
  if normalized_phone ~ '^0[1-9][0-9]{9}$' then
    normalized_phone := '+92' || substr(normalized_phone, 2);
  end if;
  if recipient is null or length(recipient) not between 2 and 120 or recipient ~ '[[:cntrl:]]'
    or normalized_phone is null or normalized_phone !~ '^[+]92[1-9][0-9]{9}$'
    or address is null or length(address) not between 5 and 300 or address ~ '[[:cntrl:]]'
    or (postal is not null and postal !~ '^[0-9]{5}$')
    or p_city_slug is null or length(p_city_slug) > 100 or p_city_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    or p_request_id is null or p_expected_total_minor is null or p_expected_total_minor <= 0
    or p_quote_token is null or p_quote_token !~ '^[a-f0-9]{64}$'
  then
    raise exception 'Invalid checkout details' using errcode = '22023';
  end if;

  signature := sha256(convert_to(jsonb_build_array(
    normalized_items, p_city_slug, recipient, normalized_phone, address, postal, p_expected_total_minor, upper(btrim(coalesce(p_code,''))), p_quote_token
  )::text, 'UTF8'));

  -- The request lock serializes a retry even when the first transaction has not inserted its row.
  perform pg_advisory_xact_lock(hashtextextended(p_request_id::text, 527695));
  select * into placed_order from public.orders where request_id = p_request_id;

  if found then
    if placed_order.request_signature <> signature then
      raise exception 'This checkout request ID was already used' using errcode = 'DW005';
    end if;
  else
    perform pg_advisory_xact_lock(71212001::bigint);
    quote := dwellune_private.promoted_quote(normalized_items,p_city_slug,normalized_phone,p_code,true);
    if (quote ->> 'total_minor')::bigint <> p_expected_total_minor or quote->>'quote_token' is distinct from p_quote_token then
      raise exception 'The checkout total has changed' using errcode = 'DW004';
    end if;

    insert into public.orders (
      request_id, request_signature, recipient_name, phone, address_line, city_slug, city_name, postal_code,
      currency, subtotal_minor, delivery_minor, total_minor, merchandise_discount_minor, shipping_discount_minor, promotion_id, promotion_label
    )
    select p_request_id, signature, recipient, normalized_phone, address, p_city_slug, city_name, postal,
      'PKR', (quote ->> 'subtotal_minor')::bigint, (quote ->> 'delivery_minor')::integer,
      (quote ->> 'total_minor')::bigint, (quote->>'merchandise_discount_minor')::bigint,(quote->>'shipping_discount_minor')::integer,(quote->>'promotion_id')::uuid,quote->>'promotion_label'
    from public.delivery_rules where city_slug = p_city_slug and is_active
    returning * into strict placed_order;

    insert into public.order_items (
      order_id, variant_id, sku, product_slug, product_name, variant_name, quantity, unit_price_minor, line_total_minor, discount_minor
    )
    select placed_order.id, variant.id, line.sku, line.product_slug, line.product_name, line.variant_name,
      line.quantity, line.unit_price_minor, line.line_total_minor,line.discount_minor
    from jsonb_to_recordset(quote -> 'items') as line(
      sku text, product_slug text, product_name text, variant_name text,
      quantity integer, unit_price_minor integer, line_total_minor bigint,discount_minor bigint
    )
    join public.catalog_variants as variant on variant.sku = line.sku;

    with decremented as (
      update public.inventory_balances as inventory
      set quantity = inventory.quantity - item.quantity
      from public.order_items as item
      where item.order_id = placed_order.id and item.variant_id = inventory.variant_id
      returning inventory.variant_id, -item.quantity as delta, inventory.quantity as quantity_after
    )
    insert into public.inventory_movements (id, variant_id, delta, quantity_after, order_id)
    select gen_random_uuid(), variant_id, delta, quantity_after, placed_order.id from decremented;
  end if;

  return jsonb_build_object(
    'order_reference', placed_order.order_reference,
    'currency', placed_order.currency,
    'subtotal_minor', placed_order.subtotal_minor,
    'delivery_minor', placed_order.delivery_minor,
    'total_minor', placed_order.total_minor,
    'payment_method', placed_order.payment_method,
    'payment_status', placed_order.payment_status,
    'order_status', placed_order.order_status
  );
end;
$$;


revoke all on function public.place_promoted_cod_order(jsonb,text,text,text,text,text,uuid,bigint,text,text) from public,anon,authenticated;
grant execute on function public.place_promoted_cod_order(jsonb,text,text,text,text,text,uuid,bigint,text,text) to service_role;
create or replace function dwellune_private.record_order_return(p_id uuid,p_data jsonb) returns void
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
 values(request_id,p_id,target,received,sellable,((item.line_total_minor-item.discount_minor)*(already+received)/item.quantity)-((item.line_total_minor-item.discount_minor)*already/item.quantity),reason,auth.uid());
 if sellable>0 then
  update public.inventory_balances set quantity=quantity+sellable where variant_id=target returning quantity into strict balance;
  insert into public.inventory_movements(id,variant_id,delta,quantity_after,order_id) values(gen_random_uuid(),target,sellable,balance,p_id);
 end if;
 insert into dwellune_private.order_events(order_id,actor_id,event,detail) values(p_id,auth.uid(),'line_return','Received '||received||', sellable '||sellable||' — '||reason);
end;$$;

commit;
