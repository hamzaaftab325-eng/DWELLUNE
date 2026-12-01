-- Run as postgres against an isolated, migrated Supabase database.
-- The Mehr reference and all identities, prices, stock, and storage rows below are test-only.
-- psql -v ON_ERROR_STOP=1 -f supabase/tests/phase3_database_security.sql
begin;

create temp table phase3_review_session (id integer);
create function pg_temp.assert_true(p_condition boolean, p_message text)
returns void
language plpgsql
as $$
begin
  if p_condition is distinct from true then
    raise exception 'Verification failed: %', p_message;
  end if;
end;
$$;

create function pg_temp.assert_sqlstate(p_statement text, p_expected text, p_message text)
returns void
language plpgsql
as $$
begin
  begin
    execute p_statement;
  exception when others then
    if sqlstate = p_expected then
      return;
    end if;
    raise exception 'Verification failed: %, expected SQLSTATE %, got % (%)',
      p_message, p_expected, sqlstate, sqlerrm;
  end;
  raise exception 'Verification failed: %, expected SQLSTATE %, command succeeded',
    p_message, p_expected;
end;
$$;

insert into auth.users (id, email)
values
  ('11111111-1103-4000-8000-000000000001', 'phase3-owner@example.invalid'),
  ('11111111-1103-4000-8000-000000000002', 'phase3-customer-a@example.invalid'),
  ('11111111-1103-4000-8000-000000000003', 'phase3-customer-b@example.invalid');

insert into dwellune_private.owner_accounts (user_id)
values ('11111111-1103-4000-8000-000000000001');

insert into public.catalog_categories (id, slug, name, is_active)
values
  ('22222222-1103-4000-8000-000000000001', 'phase3-lighting', 'Lighting', true),
  ('22222222-1103-4000-8000-000000000002', 'phase3-inactive', 'Inactive category', false);

insert into public.catalog_products (id, category_id, slug, name, description, seo_title, seo_description, specifications, status, approved_at)
values
  ('33333333-1103-4000-8000-000000000001', '22222222-1103-4000-8000-000000000001',
    'mehr-ceramic-table-lamp', 'Mehr Ceramic Table Lamp',
    'A reference table lamp with a matte ceramic base and a woven shade.',
    'Mehr Ceramic Table Lamp | Dwellune', 'A ceramic table lamp with a tapered woven shade.',
    '{"finish":"Warm ivory"}', 'published', now()),
  ('33333333-1103-4000-8000-000000000002', '22222222-1103-4000-8000-000000000001',
    'phase3-unpublished', 'Unpublished lamp', null, null, null, '{}', 'draft', null),
  ('33333333-1103-4000-8000-000000000003', '22222222-1103-4000-8000-000000000002',
    'phase3-inactive-category', 'Lamp in inactive category', 'Reference lamp.',
    'Inactive reference lamp', 'A lamp in an inactive category.', '{}', 'published', now()),
  ('33333333-1103-4000-8000-000000000004', '22222222-1103-4000-8000-000000000001',
    'phase3-incomplete', 'Incomplete lamp', 'Reference lamp.',
    'Incomplete reference lamp', 'A lamp without initialized inventory and linked media.', '{}', 'published', now());

insert into public.catalog_variants (id, product_id, sku, name, price_minor, is_active)
values
  ('44444444-1103-4000-8000-000000000001', '33333333-1103-4000-8000-000000000001',
    'DW-MEHR-IV-01', 'Warm ivory', 849000, true),
  ('44444444-1103-4000-8000-000000000002', '33333333-1103-4000-8000-000000000001',
    'PHASE3-INACTIVE-SKU', 'Inactive colour', 649000, false),
  ('44444444-1103-4000-8000-000000000003', '33333333-1103-4000-8000-000000000002',
    'PHASE3-DRAFT-SKU', 'Draft colour', 649000, true),
  ('44444444-1103-4000-8000-000000000004', '33333333-1103-4000-8000-000000000003',
    'PHASE3-HIDDEN-CATEGORY', 'Warm ivory', 649000, true),
  ('44444444-1103-4000-8000-000000000005', '33333333-1103-4000-8000-000000000004',
    'PHASE3-NO-STOCK-RECORD', 'Warm ivory', 649000, true),
  ('44444444-1103-4000-8000-000000000006', '33333333-1103-4000-8000-000000000001',
    'PHASE3-UNINITIALIZED-SKU', 'Uninitialized colour', 749000, true);

insert into public.catalog_media (id, product_id, path, alt_text, sort_order)
values
  ('55555555-1103-4000-8000-000000000001', '33333333-1103-4000-8000-000000000001',
    'mehr-ceramic-table-lamp/front.webp', 'Ivory ceramic lamp with an oatmeal shade', 0),
  ('55555555-1103-4000-8000-000000000002', '33333333-1103-4000-8000-000000000002',
    'phase3-unpublished/front.webp', 'Unpublished table lamp', 0),
  ('55555555-1103-4000-8000-000000000003', '33333333-1103-4000-8000-000000000003',
    'phase3-inactive-category/front.webp', 'Table lamp in inactive category', 0);

insert into public.inventory_balances (variant_id, quantity)
values
  ('44444444-1103-4000-8000-000000000001', 2),
  ('44444444-1103-4000-8000-000000000002', 1),
  ('44444444-1103-4000-8000-000000000003', 1),
  ('44444444-1103-4000-8000-000000000004', 1);

insert into storage.objects (bucket_id, name)
values
  ('catalog-media', 'mehr-ceramic-table-lamp/front.webp'),
  ('catalog-media', 'phase3-unpublished/front.webp'),
  ('catalog-media', 'phase3-inactive-category/front.webp'),
  ('catalog-media', 'phase3-unlinked/front.webp');

select pg_temp.assert_true(
  (select not public from storage.buckets where id = 'catalog-media'),
  'catalog bucket remains private'
);

select pg_temp.assert_sqlstate($statement$
  insert into public.catalog_variants (product_id, sku, name, price_minor)
  values ('33333333-1103-4000-8000-000000000001', 'DW-MEHR-IV-01', 'Duplicate SKU', 849000)
$statement$, '23505', 'duplicate SKU is rejected');
select pg_temp.assert_sqlstate($statement$
  insert into public.catalog_variants (product_id, sku, name, price_minor)
  values ('33333333-1103-4000-8000-000000000001', 'PHASE3-BAD-PRICE', 'Invalid price', -1)
$statement$, '23514', 'negative price is rejected');
select pg_temp.assert_sqlstate($statement$
  insert into public.catalog_variants (product_id, sku, name, price_minor, currency)
  values ('33333333-1103-4000-8000-000000000001', 'PHASE3-BAD-CURRENCY', 'Wrong currency', 100, 'USD')
$statement$, '23514', 'non-PKR price is rejected');
select pg_temp.assert_sqlstate($statement$
  update public.catalog_products set status = 'published' where slug = 'phase3-unpublished'
$statement$, '23514', 'publication requires approved copy and SEO fields');

set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{"role":"anon"}', true);

select pg_temp.assert_true(
  public.get_catalog_product('mehr-ceramic-table-lamp') #>> '{variants,0,price_minor}' = '849000'
  and public.get_catalog_product('mehr-ceramic-table-lamp') #>> '{variants,0,currency}' = 'PKR'
  and public.get_catalog_product('mehr-ceramic-table-lamp') #>> '{variants,0,in_stock}' = 'true'
  and public.get_catalog_product('mehr-ceramic-table-lamp') #>> '{specifications,finish}' = 'Warm ivory'
  and public.get_catalog_product('mehr-ceramic-table-lamp') #>> '{media,0,path}' = 'mehr-ceramic-table-lamp/front.webp'
  and jsonb_array_length(public.get_catalog_product('mehr-ceramic-table-lamp') -> 'variants') = 1,
  'guest receives approved PKR and availability plus published image, with inactive and uninitialized SKUs absent'
);
select pg_temp.assert_true(
  not (public.get_catalog_product('mehr-ceramic-table-lamp') #> '{variants,0}') ? 'quantity',
  'guest RPC excludes exact stock'
);
select pg_temp.assert_true(
  public.get_catalog_product('phase3-unpublished') is null
  and public.get_catalog_product('phase3-incomplete') is null
  and public.get_catalog_product('phase3-inactive-category') is null
  and public.get_catalog_product('phase3-unknown') is null,
  'catalog RPC hides draft, incomplete, inactive-category and unknown products'
);
select pg_temp.assert_true(
  not exists (select 1 from public.catalog_products where slug like 'phase3-%')
  and not exists (select 1 from public.catalog_variants where sku like 'PHASE3-%')
  and not exists (select 1 from public.catalog_media where path like 'phase3-%'),
  'direct table reads also hide unpublished catalog records'
);
select pg_temp.assert_true(
  exists (select 1 from storage.objects where bucket_id = 'catalog-media' and name = 'mehr-ceramic-table-lamp/front.webp')
  and not exists (select 1 from storage.objects where bucket_id = 'catalog-media' and name like 'phase3-%'),
  'guest can read only storage objects linked to the published product'
);
select pg_temp.assert_sqlstate('select * from public.inventory_balances', '42501', 'guest cannot read stock balances');
select pg_temp.assert_sqlstate('select * from public.inventory_movements', '42501', 'guest cannot read the stock ledger');
select pg_temp.assert_sqlstate($statement$
  select public.adjust_catalog_inventory('44444444-1103-4000-8000-000000000001', 1,
    '66666666-1103-4000-8000-000000000001')
$statement$, '42501', 'guest cannot adjust stock');

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1103-4000-8000-000000000002', true);
select set_config('request.jwt.claims',
  '{"role":"authenticated","sub":"11111111-1103-4000-8000-000000000002","is_anonymous":false,"user_metadata":{"role":"owner"}}', true);

select pg_temp.assert_true(not dwellune_private.is_owner(), 'customer-editable metadata cannot grant ownership');
select pg_temp.assert_true(
  not exists (select 1 from public.catalog_products where slug = 'phase3-unpublished')
  and not exists (select 1 from public.inventory_balances)
  and not exists (select 1 from public.inventory_movements),
  'ordinary customers cannot read drafts, balances or the ledger'
);
select pg_temp.assert_sqlstate($statement$
  insert into public.catalog_categories (slug, name) values ('phase3-unauthorized', 'Unauthorized category')
$statement$, '42501', 'non-owner cannot write to catalog');
select pg_temp.assert_sqlstate($statement$
  insert into storage.objects (bucket_id, name) values ('catalog-media', 'phase3-unauthorized/front.webp')
$statement$, '42501', 'non-owner cannot upload catalog media');
select pg_temp.assert_sqlstate($statement$
  select public.adjust_catalog_inventory('44444444-1103-4000-8000-000000000001', 1,
    '66666666-1103-4000-8000-000000000001')
$statement$, '42501', 'non-owner cannot adjust stock');

select set_config('request.jwt.claim.sub', '11111111-1103-4000-8000-000000000001', true);
select set_config('request.jwt.claims',
  '{"role":"authenticated","sub":"11111111-1103-4000-8000-000000000001","is_anonymous":true}', true);
select pg_temp.assert_true(not dwellune_private.is_owner(), 'anonymous Auth session cannot use owner membership');
select set_config('request.jwt.claims',
  '{"role":"authenticated","sub":"11111111-1103-4000-8000-000000000001","is_anonymous":false}', true);

select pg_temp.assert_true(dwellune_private.is_owner(), 'approved owner can access owner operations');
select pg_temp.assert_true(
  exists (select 1 from public.catalog_products where slug = 'phase3-unpublished')
  and exists (select 1 from storage.objects where bucket_id = 'catalog-media' and name = 'phase3-unlinked/front.webp'),
  'owner can read drafts and unlinked catalog media'
);
select pg_temp.assert_true(public.get_catalog_product('phase3-unpublished') is null,
  'public RPC remains published-only for the owner');
select pg_temp.assert_sqlstate($statement$
  update public.inventory_balances set quantity = 10 where variant_id = '44444444-1103-4000-8000-000000000001'
$statement$, '42501', 'owner must use audited inventory adjustment instead of direct balance writes');

select pg_temp.assert_true(
  public.adjust_catalog_inventory('44444444-1103-4000-8000-000000000001', -2,
    '66666666-1103-4000-8000-000000000001') = 0,
  'owner can adjust the exact remaining stock to zero'
);
select pg_temp.assert_true(
  public.adjust_catalog_inventory('44444444-1103-4000-8000-000000000001', -2,
    '66666666-1103-4000-8000-000000000001') = 0,
  'retrying identical request returns original result without double-decrement'
);
select pg_temp.assert_sqlstate($statement$
  select public.adjust_catalog_inventory('44444444-1103-4000-8000-000000000001', 1,
    '66666666-1103-4000-8000-000000000001')
$statement$, '23505', 'reusing movement ID for a different request is denied');
select pg_temp.assert_sqlstate($statement$
  select public.adjust_catalog_inventory('44444444-1103-4000-8000-000000000001', -1,
    '66666666-1103-4000-8000-000000000002')
$statement$, '23514', 'inventory cannot go negative');
select pg_temp.assert_sqlstate($statement$
  select public.adjust_catalog_inventory('44444444-1103-4000-8000-000000000005', -1,
    '66666666-1103-4000-8000-000000000003')
$statement$, '23514', 'a failed first adjustment rolls back its new balance row');
select pg_temp.assert_sqlstate($statement$
  select public.adjust_catalog_inventory('44444444-1103-4000-8000-000000000001', 0,
    '66666666-1103-4000-8000-000000000004')
$statement$, '22023', 'zero adjustment is rejected');
select pg_temp.assert_true(
  (select quantity = 0 from public.inventory_balances where variant_id = '44444444-1103-4000-8000-000000000001')
  and not exists (select 1 from public.inventory_balances where variant_id = '44444444-1103-4000-8000-000000000005')
  and (select count(*) = 1 from public.inventory_movements where variant_id = '44444444-1103-4000-8000-000000000001')
  and (select actor_id = '11111111-1103-4000-8000-000000000001'
      and delta = -2 and quantity_after = 0
    from public.inventory_movements where id = '66666666-1103-4000-8000-000000000001'),
  'balance and ledger remain atomic across failures and retries'
);

reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pg_temp.assert_true(
  public.get_catalog_product('mehr-ceramic-table-lamp') #>> '{variants,0,in_stock}' = 'false',
  'sold-out published product stays readable with out-of-stock availability'
);

reset role;
insert into public.delivery_rules (city_slug, city_name, fee_minor, is_active)
values
  ('phase3-open-city', 'Verification city', 25000, true),
  ('phase3-closed-city', 'Disabled verification city', 30000, false);

insert into public.customer_profiles (user_id, display_name)
values ('11111111-1103-4000-8000-000000000003', 'Verification customer B');

insert into public.customer_addresses (id, user_id, recipient_name, phone, address_line, city)
values ('77777777-1103-4000-8000-000000000002', '11111111-1103-4000-8000-000000000003',
  'Verification customer B', '+920000000000', 'Fixture street B', 'Verification city');

set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pg_temp.assert_sqlstate('select * from public.customer_profiles', '42501', 'guest cannot read profiles');
select pg_temp.assert_sqlstate('select * from public.customer_addresses', '42501', 'guest cannot read addresses');
select pg_temp.assert_true(
  (select fee_minor = 25000 and currency = 'PKR' from public.delivery_rules where city_slug = 'phase3-open-city')
  and not exists (select 1 from public.delivery_rules where city_slug = 'phase3-closed-city'),
  'only active delivery rules are visible to guests'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1103-4000-8000-000000000002', true);
select set_config('request.jwt.claims',
  '{"role":"authenticated","sub":"11111111-1103-4000-8000-000000000002","is_anonymous":false}', true);

insert into public.customer_profiles (user_id, display_name)
values ('11111111-1103-4000-8000-000000000002', 'Verification customer A');

insert into public.customer_addresses (id, user_id, recipient_name, phone, address_line, city)
values ('77777777-1103-4000-8000-000000000001', '11111111-1103-4000-8000-000000000002',
  'Verification customer A', '+920000000000', 'Fixture street A', 'Verification city');

select pg_temp.assert_true(
  (select count(*) = 1 and bool_and(user_id = '11111111-1103-4000-8000-000000000002') from public.customer_profiles)
  and (select count(*) = 1 and bool_and(user_id = '11111111-1103-4000-8000-000000000002') from public.customer_addresses),
  'customer can create and read only their own profile and address'
);
with changed as (
    update public.customer_addresses set address_line = 'Fixture apartment A'
    where id = '77777777-1103-4000-8000-000000000001' returning id
)
select pg_temp.assert_true(
  (select count(*) = 1 from changed),
  'customer can update their own address'
);
with changed as (
    update public.customer_addresses set address_line = 'Unauthorized address edit'
    where id = '77777777-1103-4000-8000-000000000002' returning id
)
select pg_temp.assert_true(
  (select count(*) = 0 from changed),
  'customer cannot update another customer address'
);
with removed as (
    delete from public.customer_profiles
    where user_id = '11111111-1103-4000-8000-000000000003' returning user_id
)
select pg_temp.assert_true(
  (select count(*) = 0 from removed),
  'customer cannot delete another customer profile'
);
select pg_temp.assert_sqlstate($statement$
  insert into public.customer_addresses (user_id, recipient_name, phone, address_line, city)
  values ('11111111-1103-4000-8000-000000000003', 'Wrong owner', '+920000000000', 'Fixture street', 'Verification city')
$statement$, '42501', 'customer cannot create an address under a different customer');
select pg_temp.assert_sqlstate($statement$
  update public.customer_addresses set user_id = '11111111-1103-4000-8000-000000000003'
  where id = '77777777-1103-4000-8000-000000000001'
$statement$, '42501', 'customer cannot transfer ownership of their address');
select pg_temp.assert_sqlstate($statement$
  insert into public.delivery_rules (city_slug, city_name, fee_minor)
  values ('phase3-unapproved-rule', 'Unauthorized rule', 0)
$statement$, '42501', 'customer cannot add delivery coverage');
select set_config('request.jwt.claims',
  '{"role":"authenticated","sub":"11111111-1103-4000-8000-000000000002","is_anonymous":true}', true);
select pg_temp.assert_true(
  not exists (select 1 from public.customer_profiles) and not exists (select 1 from public.customer_addresses),
  'anonymous Auth session cannot view customer data'
);

select set_config('request.jwt.claim.sub', '11111111-1103-4000-8000-000000000003', true);
select set_config('request.jwt.claims',
  '{"role":"authenticated","sub":"11111111-1103-4000-8000-000000000003","is_anonymous":false}', true);
select pg_temp.assert_true(
  (select count(*) = 1 and bool_and(user_id = '11111111-1103-4000-8000-000000000003') from public.customer_profiles)
  and (select count(*) = 1 and bool_and(address_line = 'Fixture street B') from public.customer_addresses),
  'second customer still sees only their original records'
);

select set_config('request.jwt.claim.sub', '11111111-1103-4000-8000-000000000001', true);
select set_config('request.jwt.claims',
  '{"role":"authenticated","sub":"11111111-1103-4000-8000-000000000001","is_anonymous":false}', true);
select pg_temp.assert_true(
  (select count(*) = 2 from public.customer_profiles where user_id in (
    '11111111-1103-4000-8000-000000000002', '11111111-1103-4000-8000-000000000003'))
  and (select count(*) = 2 from public.customer_addresses where id in (
    '77777777-1103-4000-8000-000000000001', '77777777-1103-4000-8000-000000000002')),
  'owner can read both customer identities for support'
);
with changed as (
    update public.customer_addresses set address_line = 'Owner cannot edit customer address'
    where id = '77777777-1103-4000-8000-000000000001' returning id
)
select pg_temp.assert_true(
  (select count(*) = 0 from changed),
  'owner access to other customer data remains read-only'
);
with changed as (
    update public.delivery_rules set fee_minor = 29000
    where city_slug = 'phase3-open-city' returning id
)
select pg_temp.assert_true(
  (select count(*) = 1 from changed),
  'owner can manage delivery rules'
);
select pg_temp.assert_sqlstate($statement$
  update public.delivery_rules set fee_minor = -1 where city_slug = 'phase3-open-city'
$statement$, '23514', 'delivery fee cannot be negative');

reset role;
select 'Phase 3 catalog, inventory, storage, customer and delivery checks passed' as result;
rollback;
