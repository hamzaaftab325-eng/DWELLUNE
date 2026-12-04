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
  ('51000000-0000-4000-8000-000000000011', 20),
  ('51000000-0000-4000-8000-000000000012', 20),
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


insert into auth.users(id,email) values('52000000-0000-4000-8000-000000000001','phase12-customer@example.invalid');
insert into public.catalog_categories(id,slug,name) values('52000000-0000-4000-8000-000000000002','phase-twelve-other','Other category');
insert into public.catalog_products(id,category_id,slug,name,description,seo_title,seo_description,status,approved_at)
values('52000000-0000-4000-8000-000000000003','52000000-0000-4000-8000-000000000002','phase-twelve-other','Other lamp','Test only','Other lamp','Test only','published',now());
insert into public.catalog_variants(id,product_id,sku,name,price_minor) values('52000000-0000-4000-8000-000000000004','52000000-0000-4000-8000-000000000003','PHASE-TWELVE-OTHER','Fixture',50001);
insert into public.inventory_balances(variant_id,quantity) values('52000000-0000-4000-8000-000000000004',20);
insert into public.catalog_media(product_id,path,alt_text) values('52000000-0000-4000-8000-000000000003','phase-twelve-other/front.webp','Other lamp');
create function pg_temp.offer(title text,method text,code text,kind text,amount integer,scope text,targets jsonb,min_minor bigint default 0,min_quantity integer default 0,max_uses integer default null,per_phone integer default null,starts timestamptz default now()-interval '1 day',ends timestamptz default null,enabled boolean default true) returns jsonb language sql as $$
select jsonb_build_object('title',title,'method',method,'code',code,'kind',kind,'amount',amount,'scope',scope,'targets',targets,'min_minor',min_minor,'min_quantity',min_quantity,'max_uses',max_uses,'per_phone',per_phone,'starts_at',starts,'ends_at',ends,'enabled',enabled)
$$;
set local role anon;
select pg_temp.assert_throws('select public.owner_promotion_directory()','42501','anonymous directory');
select pg_temp.assert_throws('select public.quote_promoted_checkout(''[]'',null,null,null)','42501','anonymous pricing RPC');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','52000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"role":"authenticated","is_anonymous":false}',true);
select pg_temp.assert_throws('select public.owner_promotion_directory()','42501','nonowner directory');
select pg_temp.assert_throws('select public.owner_promotion_save(null,0,null)','42501','nonowner write');
select set_config('request.jwt.claim.sub','51000000-0000-4000-8000-000000000021',true);
select public.owner_promotion_save('52000000-0000-4000-8000-000000000010',0,pg_temp.offer('Auto ten','automatic',null,'percentage',10,'all','[]'));
select public.owner_promotion_save('52000000-0000-4000-8000-000000000011',0,pg_temp.offer('Auto twenty','automatic',null,'percentage',20,'all','[]'));
select public.owner_promotion_save('52000000-0000-4000-8000-000000000012',0,pg_temp.offer('Fixture fixed','code','FIXED','fixed',33333,'products','["51000000-0000-4000-8000-000000000002"]',100000,2,2,1));
select public.owner_promotion_save('52000000-0000-4000-8000-000000000013',0,pg_temp.offer('Fixture ship','code','SHIP','shipping',0,'categories','["51000000-0000-4000-8000-000000000001"]',100000));
select public.owner_promotion_save('52000000-0000-4000-8000-000000000014',0,pg_temp.offer('Scheduled offer','code','FUTURE','percentage',99,'all','[]',0,0,null,null,now()+interval '1 day'));
select public.owner_promotion_save('52000000-0000-4000-8000-000000000015',0,pg_temp.offer('Expired offer','code','EXPIRED','percentage',99,'all','[]',0,0,null,null,now()-interval '2 days',now()-interval '1 day'));
select public.owner_promotion_save('52000000-0000-4000-8000-000000000016',0,pg_temp.offer('Disabled offer','code','DISABLED','percentage',99,'all','[]',0,0,null,null,now()-interval '1 day',null,false));
select pg_temp.assert_true((public.owner_promotion_directory()->>'total')::int=7,'directory count');
select pg_temp.assert_true((public.owner_promotion_directory('','scheduled')->>'total')::int=1,'scheduled filter');
select pg_temp.assert_true((public.owner_promotion_directory('FIXED')->>'total')::int=1,'code search');
select pg_temp.assert_throws($q$select public.owner_promotion_save('52000000-0000-4000-8000-000000000012',0,pg_temp.offer('Stale','code','FIXED','percentage',1,'all','[]'))$q$,'40001','stale promotion edit');
select pg_temp.assert_throws($q$select public.owner_promotion_save('52000000-0000-4000-8000-000000000018',0,pg_temp.offer('Duplicate','code','FIXED','percentage',1,'all','[]'))$q$,'23505','duplicate code');
select pg_temp.assert_throws('select * from dwellune_private.promotions','42501','private offer table');
reset role;
set local role service_role;
select pg_temp.assert_true(public.quote_promoted_checkout('[{"sku":"PHASE-FIVE-LAMP-A","quantity":2}]','phase-five-test-city','+923001234567','') @> '{"subtotal_minor":200000,"merchandise_discount_minor":40000,"total_minor":185000,"promotion_label":"Auto twenty"}','best automatic only');
select pg_temp.assert_true(public.quote_promoted_checkout('[{"sku":"PHASE-FIVE-LAMP-A","quantity":2},{"sku":"PHASE-TWELVE-OTHER","quantity":1}]','phase-five-test-city','+923001234567','fixed') @> '{"subtotal_minor":250001,"merchandise_discount_minor":33333,"total_minor":241668,"promotion_label":"FIXED","items":[{"sku":"PHASE-FIVE-LAMP-A","discount_minor":33333},{"sku":"PHASE-TWELVE-OTHER","discount_minor":0}]}','fixed eligible only, code overrides automatic');
select pg_temp.assert_true(public.quote_promoted_checkout('[{"sku":"PHASE-FIVE-LAMP-A","quantity":1}]','phase-five-test-city','+923001234567','SHIP') @> '{"delivery_minor":0,"shipping_discount_minor":25000,"total_minor":100000}','category eligible shipping');
select pg_temp.assert_throws($q$select public.quote_promoted_checkout('[{"sku":"PHASE-TWELVE-OTHER","quantity":1}]','phase-five-test-city','+923001234567','SHIP')$q$,'DW006','wrong category');
select pg_temp.assert_throws($q$select public.quote_promoted_checkout('[{"sku":"PHASE-FIVE-LAMP-A","quantity":1}]','phase-five-test-city','+923001234567','FIXED')$q$,'DW006','minimum quantity');
select pg_temp.assert_throws($q$select public.quote_promoted_checkout('[{"sku":"PHASE-FIVE-LAMP-A","quantity":2}]','phase-five-test-city',null,'FIXED')$q$,'DW006','phone required for limit');
select pg_temp.assert_throws($q$select public.quote_promoted_checkout('[{"sku":"PHASE-FIVE-LAMP-A","quantity":1}]','phase-five-test-city',null,'FUTURE')$q$,'DW006','scheduled unavailable');
select pg_temp.assert_throws($q$select public.quote_promoted_checkout('[{"sku":"PHASE-FIVE-LAMP-A","quantity":1}]','phase-five-test-city',null,'EXPIRED')$q$,'DW006','expired unavailable');
select pg_temp.assert_throws($q$select public.quote_promoted_checkout('[{"sku":"PHASE-FIVE-LAMP-A","quantity":1}]','phase-five-test-city',null,'DISABLED')$q$,'DW006','disabled unavailable');
insert into phase5_verification select public.quote_promoted_checkout('[{"sku":"PHASE-FIVE-LAMP-A","quantity":2}]','phase-five-test-city','+923001234567','FIXED');
select pg_temp.assert_throws($q$select public.place_promoted_cod_order('[{"sku":"PHASE-FIVE-LAMP-A","quantity":2}]','phase-five-test-city','QA recipient','+923001234567','QA street address',null,'52000000-0000-4000-8000-000000000020',1,'FIXED',repeat('a',64))$q$,'DW004','client total and token not trusted');
select public.place_promoted_cod_order('[{"sku":"PHASE-FIVE-LAMP-A","quantity":2}]','phase-five-test-city','QA recipient','03001234567','QA street address',null,'52000000-0000-4000-8000-000000000020',191667,'FIXED',(select result->>'quote_token' from phase5_verification limit 1));
select public.place_promoted_cod_order('[{"sku":"PHASE-FIVE-LAMP-A","quantity":2}]','phase-five-test-city','QA recipient','+923001234567','QA street address',null,'52000000-0000-4000-8000-000000000020',191667,'FIXED',(select result->>'quote_token' from phase5_verification limit 1));
select pg_temp.assert_throws($q$select public.quote_promoted_checkout('[{"sku":"PHASE-FIVE-LAMP-A","quantity":2}]','phase-five-test-city','+923001234567','FIXED')$q$,'DW006','per phone limit');
insert into phase5_verification select public.quote_promoted_checkout('[{"sku":"PHASE-FIVE-LAMP-A","quantity":2}]','phase-five-test-city','+923011234567','FIXED');
select public.place_promoted_cod_order('[{"sku":"PHASE-FIVE-LAMP-A","quantity":2}]','phase-five-test-city','QA recipient','+923011234567','QA street address',null,'52000000-0000-4000-8000-000000000021',191667,'FIXED',(select result->>'quote_token' from phase5_verification limit 1));
select pg_temp.assert_throws($q$select public.quote_promoted_checkout('[{"sku":"PHASE-FIVE-LAMP-A","quantity":2}]','phase-five-test-city','+923021234567','FIXED')$q$,'DW006','total limit');
reset role;
select pg_temp.assert_true((select count(*) from public.orders)=2,'idempotent order placement');
select pg_temp.assert_true((select quantity from public.inventory_balances where variant_id='51000000-0000-4000-8000-000000000011')=16,'stock deducted once');
select pg_temp.assert_true((select sum(discount_minor) from public.order_items)=66666,'immutable allocated discounts');
create temp table phase12_order_ids as select id,phone from public.orders;
grant select on phase12_order_ids to authenticated;
set local role authenticated;
select pg_temp.assert_true((public.owner_promotion_directory('FIXED')->'rows'->0->>'used')::int=2,'actual usage');
select pg_temp.assert_true(public.owner_promotion_directory('FIXED')->'rows'->0->>'status'='exhausted','exhaustion status');
select public.owner_order_ops_mutate((select id from phase12_order_ids where phone='+923011234567'),'cancel','{"verified":true,"reason":"QA cancellation"}');
select pg_temp.assert_true((public.owner_promotion_directory('FIXED')->'rows'->0->>'used')::int=1,'cancellation releases redemption');
select public.owner_order_ops_mutate((select id from phase12_order_ids where phone='+923001234567'),'confirm','{"verified":true}');
select public.owner_order_ops_mutate((select id from phase12_order_ids where phone='+923001234567'),'pack','{"verified":true}');
select public.owner_order_ops_mutate((select id from phase12_order_ids where phone='+923001234567'),'ship','{"verified":true,"courier":"QA","tracking":"QA-PROMO"}');
select public.owner_order_ops_mutate((select id from phase12_order_ids where phone='+923001234567'),'deliver','{"verified":true}');
select public.owner_order_ops_mutate((select id from phase12_order_ids where phone='+923001234567'),'line_return','{"verified":true,"request_id":"52000000-0000-4000-8000-000000000030","variant_id":"51000000-0000-4000-8000-000000000011","quantity":1,"restock_quantity":1,"reason":"QA first return"}');
select public.owner_order_ops_mutate((select id from phase12_order_ids where phone='+923001234567'),'line_return','{"verified":true,"request_id":"52000000-0000-4000-8000-000000000031","variant_id":"51000000-0000-4000-8000-000000000011","quantity":1,"restock_quantity":1,"reason":"QA second return"}');
reset role;
select pg_temp.assert_true((select sum(credit_minor) from dwellune_private.order_returns)=166667,'partial-return rounding reconciles to discounted merchandise');
select pg_temp.assert_true((select count(*) from dwellune_private.promotion_events)=7,'audit event count');
rollback;
