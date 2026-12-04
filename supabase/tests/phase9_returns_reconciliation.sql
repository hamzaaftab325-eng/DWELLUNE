-- Isolated database only. Roll back all fixtures.
begin;
create function pg_temp.assert_true(condition boolean,label text) returns void language plpgsql as $$
begin if condition is distinct from true then raise exception 'Phase 9 assertion failed: %',label;end if;end;$$;
create function pg_temp.assert_throws(statement text,expected text,label text) returns void language plpgsql as $$
begin execute statement;raise exception 'Expected failure: %',label;
exception when others then if sqlstate<>expected then raise exception 'Phase 9 % raised % not %',label,sqlstate,expected;end if;end;$$;
insert into auth.users(id,email) values('91000000-0000-4000-8000-000000000001','phase9-owner@example.invalid'),('91000000-0000-4000-8000-000000000002','phase9-customer@example.invalid');
insert into dwellune_private.owner_accounts(user_id) values('91000000-0000-4000-8000-000000000001');
set local role anon;
select pg_temp.assert_throws('select public.owner_order_ops_read(''91000000-0000-4000-8000-000000000040'')','42501','anonymous detail');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"role":"authenticated","is_anonymous":false}',true);
select pg_temp.assert_throws('select public.owner_order_ops_mutate(''91000000-0000-4000-8000-000000000040'',''confirm'',''{"verified":true}'')','42501','customer mutation');
select pg_temp.assert_throws('select public.owner_order_ops_read(''91000000-0000-4000-8000-000000000040'')','42501','customer read');
select set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000001',true);
select public.owner_catalog_action('category_create','{"name":"QA category","slug":"phase-nine-qa"}');
select public.owner_catalog_action('product_create',jsonb_build_object('category_id',(select id from public.catalog_categories where slug='phase-nine-qa'),'name','QA lamp','slug','phase-nine-lamp','description','Test only','seo_title','QA lamp','seo_description','QA description','specifications','{}'::jsonb));
select public.owner_catalog_action('variant_create',jsonb_build_object('product_id',(select id from public.catalog_products where slug='phase-nine-lamp'),'sku','PHASE9-QA','name','QA variant','price_minor',10000));
select public.owner_catalog_action('inventory_adjust',jsonb_build_object('id',(select id from public.catalog_variants where sku='PHASE9-QA'),'delta',3,'movement_id','91000000-0000-4000-8000-000000000030'));
reset role;
insert into public.orders(id,request_id,request_signature,recipient_name,phone,address_line,city_slug,city_name,currency,subtotal_minor,delivery_minor,total_minor,order_status,payment_status)
values ('91000000-0000-4000-8000-000000000040','91000000-0000-4000-8000-000000000041',decode(repeat('ab',32),'hex'),'QA recipient','+923001234567','QA street address','qa-city','QA city','PKR',20000,1000,21000,'placed','unpaid'),
('91000000-0000-4000-8000-000000000042','91000000-0000-4000-8000-000000000043',decode(repeat('cd',32),'hex'),'QA recipient','+923001234567','QA street address','qa-city','QA city','PKR',10000,1000,11000,'placed','unpaid'),
('91000000-0000-4000-8000-000000000044','91000000-0000-4000-8000-000000000045',decode(repeat('ef',32),'hex'),'QA recipient','+923001234567','QA street address','qa-city','QA city','PKR',10000,1000,11000,'placed','unpaid');
insert into public.order_items(order_id,variant_id,sku,product_slug,product_name,variant_name,quantity,unit_price_minor,line_total_minor)
select '91000000-0000-4000-8000-000000000040',id,sku,'phase-nine-lamp','QA lamp','QA variant',2,10000,20000 from public.catalog_variants where sku='PHASE9-QA';
set local role authenticated;

-- Second order: delivered, two units, one returned before and one after collection.
reset role;
update public.orders set subtotal_minor=20000,total_minor=21000 where id='91000000-0000-4000-8000-000000000042';
insert into public.order_items(order_id,variant_id,sku,product_slug,product_name,variant_name,quantity,unit_price_minor,line_total_minor)
select '91000000-0000-4000-8000-000000000042',id,sku,'phase-nine-lamp','QA lamp','QA variant',2,10000,20000 from public.catalog_variants where sku='PHASE9-QA';
set local role authenticated;
select public.owner_order_ops_mutate('91000000-0000-4000-8000-000000000042','confirm','{"verified":true}');
select pg_temp.assert_throws('select public.owner_order_transition(''91000000-0000-4000-8000-000000000042'',''shipped'')','23514','legacy shipping guard');
select public.owner_order_ops_mutate('91000000-0000-4000-8000-000000000042','pack','{"verified":true}');
select public.owner_order_ops_mutate('91000000-0000-4000-8000-000000000042','ship','{"verified":true,"courier":"QA","tracking":"QA2"}');
select public.owner_order_ops_mutate('91000000-0000-4000-8000-000000000042','deliver','{"verified":true}');
select public.owner_order_ops_mutate('91000000-0000-4000-8000-000000000042','line_return',jsonb_build_object('verified',true,'request_id','91000000-0000-4000-8000-000000000060','variant_id',(select id from public.catalog_variants where sku='PHASE9-QA'),'quantity',1,'restock_quantity',1,'reason','QA receipt'));
select public.owner_order_ops_mutate('91000000-0000-4000-8000-000000000042','line_return',jsonb_build_object('verified',true,'request_id','91000000-0000-4000-8000-000000000060','variant_id',(select id from public.catalog_variants where sku='PHASE9-QA'),'quantity',1,'restock_quantity',1,'reason','QA receipt'));
select pg_temp.assert_true((select quantity from public.inventory_balances where variant_id=(select id from public.catalog_variants where sku='PHASE9-QA'))=4,'idempotent receipt restores one unit');
select pg_temp.assert_true(public.owner_order_ops_read('91000000-0000-4000-8000-000000000042')->'finance'->>'cod_due_minor'='11000','pre-collection return reduces COD due');
select public.owner_order_ops_mutate('91000000-0000-4000-8000-000000000042','collect','{"verified":true}');
select pg_temp.assert_true(public.owner_order_ops_read('91000000-0000-4000-8000-000000000042')->'finance'->>'collected_minor'='11000','actual collectible amount captured');
select public.owner_order_ops_mutate('91000000-0000-4000-8000-000000000042','line_return',jsonb_build_object('verified',true,'request_id','91000000-0000-4000-8000-000000000061','variant_id',(select id from public.catalog_variants where sku='PHASE9-QA'),'quantity',1,'restock_quantity',0,'reason','QA damaged'));
select pg_temp.assert_true((select quantity from public.inventory_balances where variant_id=(select id from public.catalog_variants where sku='PHASE9-QA'))=4,'damaged stock not restored');
select pg_temp.assert_true(public.owner_order_ops_read('91000000-0000-4000-8000-000000000042')->'finance'->>'refund_due_minor'='10000','only collected credit refundable');
select pg_temp.assert_throws(format('select public.owner_order_ops_mutate(''91000000-0000-4000-8000-000000000042'',''line_return'',%L)',jsonb_build_object('verified',true,'request_id','91000000-0000-4000-8000-000000000062','variant_id',(select id from public.catalog_variants where sku='PHASE9-QA'),'quantity',1,'restock_quantity',1,'reason','QA extra')::text),'23514','over-return blocked');
select pg_temp.assert_throws('select public.owner_order_ops_mutate(''91000000-0000-4000-8000-000000000042'',''refund'',''{"verified":true,"request_id":"91000000-0000-4000-8000-000000000063","refund_minor":10001,"refund_reference":"QA1","reason":"QA"}'')','23514','over-refund blocked');
select public.owner_order_ops_mutate('91000000-0000-4000-8000-000000000042','refund','{"verified":true,"request_id":"91000000-0000-4000-8000-000000000063","refund_minor":6000,"refund_reference":"QA1","reason":"QA"}');
select public.owner_order_ops_mutate('91000000-0000-4000-8000-000000000042','refund','{"verified":true,"request_id":"91000000-0000-4000-8000-000000000063","refund_minor":6000,"refund_reference":"QA1","reason":"QA"}');
select pg_temp.assert_true(public.owner_order_ops_read('91000000-0000-4000-8000-000000000042')->'finance'->>'refund_due_minor'='4000','refund idempotency');
select public.owner_order_ops_mutate('91000000-0000-4000-8000-000000000042','refund','{"verified":true,"request_id":"91000000-0000-4000-8000-000000000064","refund_minor":4000,"refund_reference":"QA2","reason":"QA"}');
select pg_temp.assert_true(public.owner_order_ops_read('91000000-0000-4000-8000-000000000042')->'finance'->>'refund_due_minor'='0','full merchandise credit resolved');
select pg_temp.assert_throws('select public.owner_order_ops_mutate(''91000000-0000-4000-8000-000000000042'',''settle'',''{"verified":true,"settlement_minor":21000,"settlement_reference":"QA","reason":"QA"}'')','23514','remittance cannot exceed actual collection');
select public.owner_order_ops_mutate('91000000-0000-4000-8000-000000000042','settle','{"verified":true,"settlement_minor":11000,"settlement_reference":"QA"}');
select pg_temp.assert_true(public.owner_order_reconciliation(30)->>'collected'='11000','aggregate collected');
select pg_temp.assert_true((public.owner_workspace('overview',30)->>'paid')::bigint=11000,'overview uses actual collection');
select pg_temp.assert_true(public.owner_order_reconciliation(30)->>'remitted'='11000','aggregate remitted');
select pg_temp.assert_true(public.owner_order_reconciliation(30)->>'refunds'='10000','aggregate refund');
select pg_temp.assert_true(jsonb_array_length(public.owner_order_export('QA','delivered','asc'))=1,'filtered export');
select pg_temp.assert_true(not (public.owner_order_export('QA','delivered','asc')->0 ? 'phone'),'no contact data exported');
reset role;
insert into public.orders(request_id,request_signature,recipient_name,phone,address_line,city_slug,city_name,currency,subtotal_minor,delivery_minor,total_minor,order_status,payment_status)
select gen_random_uuid(),decode(repeat('aa',32),'hex'),'Export QA','+923001234567','QA street address','qa-city','QA city','PKR',10000,1000,11000,'placed','unpaid' from generate_series(1,55);
set local role authenticated;
select pg_temp.assert_true(jsonb_array_length(public.owner_order_export('Export QA','placed','asc'))=55,'export includes more than one page');
select pg_temp.assert_true(jsonb_array_length(public.owner_workspace('orders',30,0,'Export QA','placed','asc')->'rows')=50,'list remains paginated');
select set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000002',true);
select pg_temp.assert_throws('select public.owner_order_reconciliation(30)','42501','customer report denied');
select pg_temp.assert_throws('select public.owner_order_export('''',''all'',''default'')','42501','customer export denied');
reset role;
rollback;
