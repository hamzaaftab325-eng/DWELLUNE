begin;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_reference text not null unique
    default ('DL-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16)))
    check (order_reference ~ '^DL-[0-9A-F]{16}$'),
  request_id uuid not null unique,
  request_signature bytea not null check (octet_length(request_signature) = 32),
  recipient_name text not null check (length(recipient_name) between 2 and 120),
  phone text not null check (phone ~ '^[+]92[1-9][0-9]{9}$'),
  address_line text not null check (length(address_line) between 5 and 300),
  city_slug text not null check (city_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(city_slug) <= 100),
  city_name text not null check (btrim(city_name) <> ''),
  postal_code text check (postal_code ~ '^[0-9]{5}$'),
  currency text not null check (currency = 'PKR'),
  subtotal_minor bigint not null check (subtotal_minor > 0),
  delivery_minor integer not null check (delivery_minor >= 0),
  total_minor bigint not null check (total_minor = subtotal_minor + delivery_minor),
  payment_method text not null default 'cod' check (payment_method = 'cod'),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'paid')),
  order_status text not null default 'placed'
    check (order_status in ('placed', 'confirmed', 'shipped', 'delivered', 'cancelled')),
  created_at timestamptz not null default now()
);

create index orders_created_idx on public.orders (created_at desc, id desc);

create table public.order_items (
  order_id uuid not null references public.orders (id),
  variant_id uuid not null references public.catalog_variants (id),
  sku text not null,
  product_slug text not null,
  product_name text not null,
  variant_name text not null,
  quantity integer not null check (quantity between 1 and 20),
  unit_price_minor integer not null check (unit_price_minor > 0),
  line_total_minor bigint not null check (line_total_minor = quantity::bigint * unit_price_minor),
  primary key (order_id, variant_id)
);

alter table public.orders enable row level security;
alter table public.order_items enable row level security;
revoke all on public.orders, public.order_items from public, anon, authenticated;
grant select (id, order_reference, recipient_name, phone, address_line, city_slug, city_name, postal_code,
  currency, subtotal_minor, delivery_minor, total_minor, payment_method, payment_status, order_status, created_at)
  on public.orders to authenticated;
grant select on public.order_items to authenticated;

create policy orders_owner_read on public.orders for select
  to authenticated using ((select dwellune_private.is_owner()));
create policy order_items_owner_read on public.order_items for select
  to authenticated using ((select dwellune_private.is_owner()));

-- An inventory movement is attributable to either an owner or the order that caused it.
alter table public.inventory_movements
  alter column actor_id drop not null,
  add column order_id uuid references public.orders (id),
  add constraint inventory_movements_one_source check ((actor_id is null) <> (order_id is null));
create index inventory_movements_order_idx on public.inventory_movements (order_id)
  where order_id is not null;

create or replace function dwellune_private.adjust_inventory(p_variant_id uuid, p_delta integer, p_movement_id uuid)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  balance integer;
  next_balance bigint;
  movement public.inventory_movements%rowtype;
begin
  if not dwellune_private.is_owner() then
    raise exception 'Owner access required' using errcode = '42501';
  end if;

  if p_variant_id is null or p_delta is null or p_delta = 0 or p_movement_id is null then
    raise exception 'Variant, nonzero adjustment and movement ID required' using errcode = '22023';
  end if;

  insert into public.inventory_balances (variant_id) values (p_variant_id)
  on conflict (variant_id) do nothing;

  select quantity into strict balance from public.inventory_balances
  where variant_id = p_variant_id for update;

  select * into movement from public.inventory_movements where id = p_movement_id;
  if found then
    if movement.variant_id <> p_variant_id or movement.delta <> p_delta or movement.actor_id is distinct from actor then
      raise exception 'Movement ID already belongs to a different adjustment' using errcode = '23505';
    end if;
    return movement.quantity_after;
  end if;

  next_balance := balance::bigint + p_delta;
  if next_balance < 0 or next_balance > 2147483647 then
    raise exception 'Adjustment would put available stock out of range' using errcode = '23514';
  end if;

  insert into public.inventory_movements (id, variant_id, delta, quantity_after, actor_id)
  values (p_movement_id, p_variant_id, p_delta, next_balance::integer, actor);

  update public.inventory_balances set quantity = next_balance::integer where variant_id = p_variant_id;
  return next_balance::integer;
end;
$$;

create function dwellune_private.normalize_checkout_items(p_items jsonb)
returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare
  item jsonb;
  normalized jsonb;
  distinct_count integer;
begin
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'Invalid checkout items' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) not between 1 and 30 then
    raise exception 'Invalid checkout item count' using errcode = '22023';
  end if;

  for item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(item) <> 'object' then
      raise exception 'Invalid checkout item' using errcode = '22023';
    end if;
    if jsonb_typeof(item -> 'sku') is distinct from 'string'
      or coalesce(item ->> 'sku', '') !~ '^[A-Z0-9][A-Z0-9_-]{0,63}$'
      or jsonb_typeof(item -> 'quantity') is distinct from 'number'
      or coalesce(item ->> 'quantity', '') !~ '^([1-9]|1[0-9]|20)$'
      or (item - 'sku' - 'quantity') <> '{}'::jsonb
    then
      raise exception 'Invalid checkout item' using errcode = '22023';
    end if;
  end loop;

  select jsonb_agg(value order by (value ->> 'sku') collate pg_catalog."C"),
    count(distinct value ->> 'sku')
  into normalized, distinct_count
  from jsonb_array_elements(p_items);

  if distinct_count <> jsonb_array_length(p_items) then
    raise exception 'Duplicate checkout item' using errcode = '22023';
  end if;
  return normalized;
end;
$$;

revoke all on function dwellune_private.normalize_checkout_items(jsonb)
  from public, anon, authenticated, service_role;

create function dwellune_private.checkout_quote(p_items jsonb, p_city_slug text, p_lock boolean)
returns jsonb
language plpgsql volatile set search_path = ''
as $$
declare
  available_line record;
  line_total bigint;
  delivery integer;
  subtotal bigint := 0;
  quoted_items jsonb := '[]'::jsonb;
begin
  if p_city_slug is not null then
    if length(p_city_slug) > 100 or p_city_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
      raise exception 'Invalid delivery city' using errcode = '22023';
    end if;
    if p_lock then
      perform 1 from public.delivery_rules where city_slug = p_city_slug and is_active for share;
    end if;
    select fee_minor into delivery from public.delivery_rules where city_slug = p_city_slug and is_active;
    if not found then
      raise exception 'Delivery is unavailable for this city' using errcode = 'DW003';
    end if;
  end if;

  if p_lock then
    -- Always lock balances in variant UUID order, even if two carts submit different SKU orders.
    perform 1
    from jsonb_to_recordset(p_items) as requested(sku text)
    join public.catalog_variants as variant on variant.sku = requested.sku
    join public.inventory_balances as inventory on inventory.variant_id = variant.id
    join public.catalog_products as product on product.id = variant.product_id
    join public.catalog_categories as category on category.id = product.category_id
    order by variant.id
    for update of inventory for share of variant, product, category;
  end if;

  for available_line in
    select variant.sku, product.slug as product_slug, product.name as product_name,
      variant.name as variant_name, requested.quantity, variant.price_minor,
      inventory.quantity as available_quantity
    from jsonb_to_recordset(p_items) as requested(sku text, quantity integer)
    join public.catalog_variants as variant on variant.sku = requested.sku
    join public.inventory_balances as inventory on inventory.variant_id = variant.id
    join public.catalog_products as product on product.id = variant.product_id
    where variant.is_active and dwellune_private.is_catalog_product_public(product.id)
    order by variant.sku collate pg_catalog."C"
  loop
    if available_line.quantity > available_line.available_quantity then
      raise exception 'A checkout item has insufficient stock' using errcode = 'DW002';
    end if;

    line_total := available_line.quantity::bigint * available_line.price_minor;
    subtotal := subtotal + line_total;
    quoted_items := quoted_items || jsonb_build_array(jsonb_build_object(
      'sku', available_line.sku,
      'product_slug', available_line.product_slug,
      'product_name', available_line.product_name,
      'variant_name', available_line.variant_name,
      'quantity', available_line.quantity,
      'unit_price_minor', available_line.price_minor,
      'line_total_minor', line_total
    ));
  end loop;

  if jsonb_array_length(quoted_items) <> jsonb_array_length(p_items) then
    raise exception 'A checkout item is unavailable' using errcode = 'DW001';
  end if;

  return jsonb_build_object(
    'currency', 'PKR',
    'items', quoted_items,
    'subtotal_minor', subtotal,
    'delivery_minor', delivery,
    'total_minor', subtotal + delivery
  );
end;
$$;

revoke all on function dwellune_private.checkout_quote(jsonb, text, boolean)
  from public, anon, authenticated, service_role;

create function public.quote_checkout(p_items jsonb, p_city_slug text default null)
returns jsonb
language sql volatile security definer set search_path = ''
as $$
  select dwellune_private.checkout_quote(dwellune_private.normalize_checkout_items(p_items), p_city_slug, false);
$$;

revoke all on function public.quote_checkout(jsonb, text) from public, anon, authenticated;
grant execute on function public.quote_checkout(jsonb, text) to service_role;

create function public.place_cod_order(
  p_items jsonb,
  p_city_slug text,
  p_recipient_name text,
  p_phone text,
  p_address text,
  p_postal_code text,
  p_request_id uuid,
  p_expected_total_minor bigint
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
  then
    raise exception 'Invalid checkout details' using errcode = '22023';
  end if;

  signature := sha256(convert_to(jsonb_build_array(
    normalized_items, p_city_slug, recipient, normalized_phone, address, postal, p_expected_total_minor
  )::text, 'UTF8'));

  -- The request lock serializes a retry even when the first transaction has not inserted its row.
  perform pg_advisory_xact_lock(hashtextextended(p_request_id::text, 527695));
  select * into placed_order from public.orders where request_id = p_request_id;

  if found then
    if placed_order.request_signature <> signature then
      raise exception 'This checkout request ID was already used' using errcode = 'DW005';
    end if;
  else
    quote := dwellune_private.checkout_quote(normalized_items, p_city_slug, true);
    if (quote ->> 'total_minor')::bigint <> p_expected_total_minor then
      raise exception 'The checkout total has changed' using errcode = 'DW004';
    end if;

    insert into public.orders (
      request_id, request_signature, recipient_name, phone, address_line, city_slug, city_name, postal_code,
      currency, subtotal_minor, delivery_minor, total_minor
    )
    select p_request_id, signature, recipient, normalized_phone, address, p_city_slug, city_name, postal,
      'PKR', (quote ->> 'subtotal_minor')::bigint, (quote ->> 'delivery_minor')::integer,
      (quote ->> 'total_minor')::bigint
    from public.delivery_rules where city_slug = p_city_slug and is_active
    returning * into strict placed_order;

    insert into public.order_items (
      order_id, variant_id, sku, product_slug, product_name, variant_name, quantity, unit_price_minor, line_total_minor
    )
    select placed_order.id, variant.id, line.sku, line.product_slug, line.product_name, line.variant_name,
      line.quantity, line.unit_price_minor, line.line_total_minor
    from jsonb_to_recordset(quote -> 'items') as line(
      sku text, product_slug text, product_name text, variant_name text,
      quantity integer, unit_price_minor integer, line_total_minor bigint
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

revoke all on function public.place_cod_order(jsonb, text, text, text, text, text, uuid, bigint)
  from public, anon, authenticated;
grant execute on function public.place_cod_order(jsonb, text, text, text, text, text, uuid, bigint) to service_role;

commit;
