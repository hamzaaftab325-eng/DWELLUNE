-- Run only against a disposable Supabase database. All fixtures roll back.
begin;

create temp table phase5_verification (result jsonb);
grant select, insert on phase5_verification to service_role;

create function pg_temp.assert_true(condition boolean, check_name text) returns void
language plpgsql as $$
begin
  if condition is distinct from true then raise exception 'Verification failed: %', check_name; end if;
end;
$$;

create function pg_temp.assert_throws(statement text, expected_state text, check_name text) returns void
language plpgsql as $$
begin
  execute statement;
  raise exception 'Verification failed: % did not raise %', check_name, expected_state;
exception
  when others then
    if sqlstate <> expected_state then
      raise exception 'Verification failed: % raised % instead of %', check_name, sqlstate, expected_state;
    end if;
end;
$$;

create function pg_temp.reject_checkout_movement() returns trigger
language plpgsql as $$
begin
  if new.order_id is not null then
    raise exception 'Simulated inventory ledger failure' using errcode = '23514';
  end if;
  return new;
end;
$$;

insert into public.catalog_categories (id, slug, name)
values ('51000000-0000-4000-8000-000000000001', 'phase-five-fixtures', 'Checkout fixture category');

insert into public.catalog_products (id, category_id, slug, name, description, seo_title, seo_description, status, approved_at)
values
  ('51000000-0000-4000-8000-000000000002', '51000000-0000-4000-8000-000000000001',
    'phase-five-fixture-lamp', 'Fixture lamp', 'Test-only copy', 'Fixture lamp', 'Test-only copy', 'published', now()),
  ('51000000-0000-4000-8000-000000000003', '51000000-0000-4000-8000-000000000001',
    'phase-five-fixture-draft', 'Draft fixture', 'Test-only copy', 'Draft fixture', 'Test-only copy', 'draft', null);

insert into public.catalog_variants (id, product_id, sku, name, price_minor)
values
  ('51000000-0000-4000-8000-000000000011', '51000000-0000-4000-8000-000000000002', 'PHASE-FIVE-LAMP-A', 'Ivory', 100000),
  ('51000000-0000-4000-8000-000000000012', '51000000-0000-4000-8000-000000000002', 'PHASE-FIVE-LAMP-B', 'Amber', 150000),
  ('51000000-0000-4000-8000-000000000013', '51000000-0000-4000-8000-000000000003', 'PHASE-FIVE-DRAFT', 'Sample', 70000);

insert into public.inventory_balances (variant_id, quantity)
values
  ('51000000-0000-4000-8000-000000000011', 1),
  ('51000000-0000-4000-8000-000000000012', 2),
  ('51000000-0000-4000-8000-000000000013', 4);

insert into public.catalog_media (product_id, path, alt_text)
values
  ('51000000-0000-4000-8000-000000000002', 'phase-five-fixture-lamp/front.webp', 'Fixture lamp'),
  ('51000000-0000-4000-8000-000000000003', 'phase-five-fixture-draft/front.webp', 'Draft fixture');

insert into public.delivery_rules (city_slug, city_name, fee_minor, is_active)
values
  ('phase-five-test-city', 'Test city', 25000, true),
  ('phase-five-disabled', 'Disabled test city', 50000, false),
  ('phase-five-free', 'Free-delivery test city', 0, true);

insert into auth.users (id, email)
values ('51000000-0000-4000-8000-000000000021', 'phase-five-owner@example.invalid');
insert into dwellune_private.owner_accounts (user_id)
values ('51000000-0000-4000-8000-000000000021');

set local role anon;
select pg_temp.assert_true(
  not has_table_privilege(current_user, 'public.orders', 'select')
    and not has_table_privilege(current_user, 'public.order_items', 'select')
    and not has_function_privilege(current_user, 'public.quote_checkout(jsonb,text)', 'execute')
    and not has_function_privilege(current_user, 'public.list_owner_orders()', 'execute'),
  'anonymous visitors cannot read orders or invoke the quote RPC directly');
select pg_temp.assert_throws(
  $$select public.place_cod_order('[]', null, null, null, null, null, null, null)$$,
  '42501', 'anonymous visitors cannot invoke the order RPC');
reset role;

set local role service_role;
select pg_temp.assert_true(
  public.quote_checkout('[{"sku":"PHASE-FIVE-LAMP-A","quantity":1}]') @> '{"currency":"PKR","subtotal_minor":100000,"delivery_minor":null,"total_minor":null}',
  'cart quote uses catalog prices and omits shipping until a city is selected');
select pg_temp.assert_true(
  public.quote_checkout('[{"sku":"PHASE-FIVE-LAMP-B","quantity":2}]', 'phase-five-test-city') @> '{"items":[{"sku":"PHASE-FIVE-LAMP-B","unit_price_minor":150000,"line_total_minor":300000}],"subtotal_minor":300000,"delivery_minor":25000,"total_minor":325000}',
  'checkout quote calculates line amounts and delivery in minor units');
select pg_temp.assert_true(
  public.quote_checkout('[{"sku":"PHASE-FIVE-LAMP-A","quantity":1}]', 'phase-five-free') @> '{"subtotal_minor":100000,"delivery_minor":0,"total_minor":100000}',
  'configured free delivery returns zero rather than null');
select pg_temp.assert_throws(
  $$select public.quote_checkout('[{"sku":"PHASE-FIVE-LAMP-A","quantity":0}]')$$,
  '22023', 'zero quantity is invalid');
select pg_temp.assert_throws(
  $$select public.quote_checkout('[{"sku":"PHASE-FIVE-LAMP-A","quantity":1},{"sku":"PHASE-FIVE-LAMP-A","quantity":1}]')$$,
  '22023', 'duplicate cart lines are invalid');
select pg_temp.assert_throws(
  $$select public.quote_checkout('[{"sku":"PHASE-FIVE-LAMP-A","quantity":1,"unit_price_minor":1}]')$$,
  '22023', 'a caller-supplied unit price is rejected');
select pg_temp.assert_throws(
  $$select public.quote_checkout('[{"sku":"PHASE-FIVE-DRAFT","quantity":1}]')$$,
  'DW001', 'draft stock is unavailable');
select pg_temp.assert_throws(
  $$select public.quote_checkout('[{"sku":"PHASE-FIVE-LAMP-A","quantity":1}]', 'phase-five-disabled')$$,
  'DW003', 'an inactive city cannot be quoted');
select pg_temp.assert_throws(
  $$select public.place_cod_order('[{"sku":"PHASE-FIVE-LAMP-A","quantity":1}]',
    'phase-five-test-city', 'Fixture recipient', '03000000000', 'Fixture address', null,
    '51000000-0000-4000-8000-000000000031', 1)$$,
  'DW004', 'underpaid or stale checkout total is rejected');
select pg_temp.assert_throws(
  $$select public.place_cod_order('[{"sku":"PHASE-FIVE-LAMP-A","quantity":1},{"sku":"PHASE-FIVE-LAMP-B","quantity":3}]',
    'phase-five-test-city', 'Fixture recipient', '03000000000', 'Fixture address', null,
    '51000000-0000-4000-8000-000000000032', 575000)$$,
  'DW002', 'inventory failure rejects an entire multi-item order');

reset role;
update public.delivery_rules set fee_minor = 30000 where city_slug = 'phase-five-test-city';
set local role service_role;
select pg_temp.assert_throws(
  $$select public.place_cod_order('[{"sku":"PHASE-FIVE-LAMP-A","quantity":1}]',
    'phase-five-test-city', 'Fixture recipient', '03000000000', 'Fixture address', null,
    '51000000-0000-4000-8000-000000000037', 125000)$$,
  'DW004', 'a changed delivery fee invalidates the previously quoted total');
reset role;
update public.delivery_rules set fee_minor = 25000 where city_slug = 'phase-five-test-city';
create trigger phase5_failed_movement
before insert on public.inventory_movements
for each row execute function pg_temp.reject_checkout_movement();
set local role service_role;
select pg_temp.assert_throws(
  $$select public.place_cod_order('[{"sku":"PHASE-FIVE-LAMP-A","quantity":1}]',
    'phase-five-test-city', 'Fixture recipient', '03000000000', 'Fixture address', null,
    '51000000-0000-4000-8000-000000000036', 125000)$$,
  '23514', 'a write failure rolls back an order already in progress');
reset role;
drop trigger phase5_failed_movement on public.inventory_movements;
select pg_temp.assert_true(
  not exists (select 1 from public.orders where city_slug = 'phase-five-test-city')
    and not exists (select 1 from public.order_items where sku like 'PHASE-FIVE-%')
    and (select quantity from public.inventory_balances where variant_id = '51000000-0000-4000-8000-000000000011') = 1
    and (select quantity from public.inventory_balances where variant_id = '51000000-0000-4000-8000-000000000012') = 2,
  'failed checkout creates no order and deducts no stock');

set local role service_role;
insert into phase5_verification values (public.place_cod_order(
  '[{"sku":"PHASE-FIVE-LAMP-B","quantity":1},{"sku":"PHASE-FIVE-LAMP-A","quantity":1}]',
  'phase-five-test-city', 'Fixture recipient', '0300-0000000', 'Fixture address', '00000',
  '51000000-0000-4000-8000-000000000033', 275000));
select pg_temp.assert_true(
  (select result from phase5_verification) @> '{"currency":"PKR","payment_method":"cod","payment_status":"unpaid","order_status":"placed","total_minor":275000}'
    and (select result ->> 'order_reference' from phase5_verification) ~ '^DL-[0-9A-F]{16}$'
    and not ((select result from phase5_verification) ?| array['phone', 'recipient_name', 'address_line', 'request_signature']),
  'COD response is unpaid, has a reference, and omits recipient details');
select pg_temp.assert_true(
  (select result from phase5_verification) = public.place_cod_order(
    '[{"sku":"PHASE-FIVE-LAMP-A","quantity":1},{"sku":"PHASE-FIVE-LAMP-B","quantity":1}]',
    'phase-five-test-city', 'Fixture recipient', '+923000000000', 'Fixture address', '00000',
    '51000000-0000-4000-8000-000000000033', 275000),
  'a normalized retry returns the original receipt even after the last unit was taken');
select pg_temp.assert_throws(
  $$select public.place_cod_order('[{"sku":"PHASE-FIVE-LAMP-B","quantity":1}]',
    'phase-five-test-city', 'Fixture recipient', '03000000000', 'Fixture address', '00000',
    '51000000-0000-4000-8000-000000000033', 175000)$$,
  'DW005', 'a different payload cannot claim an existing request ID');
select pg_temp.assert_throws(
  $$select public.place_cod_order('[{"sku":"PHASE-FIVE-LAMP-A","quantity":1}]',
    'phase-five-test-city', 'Other fixture recipient', '03000000000', 'Fixture address', null,
    '51000000-0000-4000-8000-000000000034', 125000)$$,
  'DW002', 'a later buyer cannot claim the consumed last unit');

reset role;
select pg_temp.assert_true(
  (select count(*) from public.orders where city_slug = 'phase-five-test-city') = 1
    and (select count(*) from public.order_items where sku like 'PHASE-FIVE-%') = 2
    and (select count(*) from public.inventory_movements where order_id =
      (select id from public.orders where city_slug = 'phase-five-test-city')) = 2
    and (select quantity from public.inventory_balances where variant_id = '51000000-0000-4000-8000-000000000011') = 0
    and (select quantity from public.inventory_balances where variant_id = '51000000-0000-4000-8000-000000000012') = 1,
  'one order, two immutable item snapshots, and one stock movement per purchased variant');

set local role authenticated;
select set_config('request.jwt.claim.sub', '51000000-0000-4000-8000-000000000099', true);
select set_config('request.jwt.claims', '{"role":"authenticated","is_anonymous":false}', true);
select pg_temp.assert_true(
  not exists (select 1 from public.orders where city_slug = 'phase-five-test-city')
    and not exists (select 1 from public.order_items where sku like 'PHASE-FIVE-%')
    and not has_function_privilege(current_user, 'public.place_cod_order(jsonb,text,text,text,text,text,uuid,bigint)', 'execute'),
  'non-owner sessions cannot see orders or bypass the application checkout');
select pg_temp.assert_throws(
  $$select public.list_owner_orders()$$,
  '42501', 'non-owner sessions cannot invoke the owner order view RPC');
select pg_temp.assert_throws(
  $$update public.orders set payment_status = 'paid' where city_slug = 'phase-five-test-city'$$,
  '42501', 'non-owner sessions cannot write orders directly');
select set_config('request.jwt.claim.sub', '51000000-0000-4000-8000-000000000021', true);
select pg_temp.assert_true(
  exists (select 1 from public.orders where city_slug = 'phase-five-test-city' and phone = '+923000000000')
    and (select count(*) from public.order_items where sku like 'PHASE-FIVE-%') = 2
    and not has_table_privilege(current_user, 'public.orders', 'update')
    and not has_column_privilege(current_user, 'public.orders', 'request_id', 'select')
    and not has_column_privilege(current_user, 'public.orders', 'request_signature', 'select'),
  'owner can read the order and its lines while order writes remain restricted');
select pg_temp.assert_true(
  jsonb_array_length(public.list_owner_orders()) = 1
    and (public.list_owner_orders() -> 0) @> '{"total_minor":275000,"order_status":"placed","payment_status":"unpaid"}'
    and not ((public.list_owner_orders() -> 0) ?| array['request_id', 'request_signature']),
  'owner RPC returns recent receipts without idempotency data');

reset role;
set local role service_role;
select pg_temp.assert_true(
  public.place_cod_order('[{"sku":"PHASE-FIVE-LAMP-B","quantity":1}]',
    'phase-five-free', 'Fixture recipient', '03000000000', 'Fixture address', null,
    '51000000-0000-4000-8000-000000000038', 150000)
    @> '{"subtotal_minor":150000,"delivery_minor":0,"total_minor":150000}',
  'COD order accepts configured free delivery and preserves zero in its receipt');

rollback;
