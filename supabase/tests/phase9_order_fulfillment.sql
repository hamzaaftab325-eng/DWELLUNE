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
select pg_temp.assert_throws('select public.owner_order_ops_mutate(''91000000-0000-4000-8000-000000000040'',''confirm'',''{}'')','22023','explicit confirmation required');
select public.owner_order_ops_mutate('91000000-0000-4000-8000-000000000042','confirm','{"verified":true}');
select pg_temp.assert_throws('select public.owner_order_bulk_confirm(array[''91000000-0000-4000-8000-000000000040''::uuid,''91000000-0000-4000-8000-000000000042''::uuid],true)','23514','invalid later order rolls back earlier confirmation');
select pg_temp.assert_true((select order_status from public.orders where id='91000000-0000-4000-8000-000000000040')='placed','earlier mutation rolled back');
select public.owner_order_bulk_confirm(array['91000000-0000-4000-8000-000000000040'::uuid],true);
select pg_temp.assert_throws('select public.owner_order_bulk_confirm(array[''91000000-0000-4000-8000-000000000044''::uuid,''91000000-0000-4000-8000-000000000040''::uuid],true)','23514','invalid batch rolls back');
select pg_temp.assert_true((select order_status from public.orders where id='91000000-0000-4000-8000-000000000044')='placed','invalid batch did not mutate placed order');
select pg_temp.assert_throws('select public.owner_order_ops_mutate(''91000000-0000-4000-8000-000000000040'',''ship'',''{"verified":true,"courier":"QA","tracking":"QA1"}'')','23514','pack before ship');
select public.owner_order_ops_mutate('91000000-0000-4000-8000-000000000040','pack','{"verified":true}');
select public.owner_order_ops_mutate('91000000-0000-4000-8000-000000000040','ship','{"verified":true,"courier":"QA","tracking":"QA1"}');
select public.owner_order_ops_mutate('91000000-0000-4000-8000-000000000040','delivery_failed','{"verified":true,"reason":"QA failed attempt"}');
select pg_temp.assert_throws('select public.owner_order_transition(''91000000-0000-4000-8000-000000000040'',''delivered'')','23514','legacy delivered blocked during failure');
select pg_temp.assert_true((select quantity from public.inventory_balances where variant_id=(select id from public.catalog_variants where sku='PHASE9-QA'))=3,'failure does not restore stock');
select public.owner_order_ops_mutate('91000000-0000-4000-8000-000000000040','return_received','{"verified":true,"reason":"QA physical return","restock":true}');
select pg_temp.assert_true((select quantity from public.inventory_balances where variant_id=(select id from public.catalog_variants where sku='PHASE9-QA'))=5,'return restores sellable units exactly once');
select pg_temp.assert_throws('select public.owner_order_ops_mutate(''91000000-0000-4000-8000-000000000040'',''return_received'',''{"verified":true,"reason":"duplicate","restock":true}'')','23514','duplicate return denied');
select public.owner_order_ops_mutate('91000000-0000-4000-8000-000000000042','pack','{"verified":true}');
select public.owner_order_ops_mutate('91000000-0000-4000-8000-000000000042','ship','{"verified":true,"courier":"QA","tracking":"QA2"}');
select public.owner_order_ops_mutate('91000000-0000-4000-8000-000000000042','deliver','{"verified":true}');
select pg_temp.assert_throws('select public.owner_order_ops_mutate(''91000000-0000-4000-8000-000000000042'',''settle'',''{"verified":true,"settlement_minor":11000,"settlement_reference":"QA"}'')','23514','collection before remittance');
select public.owner_order_ops_mutate('91000000-0000-4000-8000-000000000042','collect','{"verified":true}');
select pg_temp.assert_throws('select public.owner_order_ops_mutate(''91000000-0000-4000-8000-000000000042'',''settle'',''{"verified":true,"settlement_minor":10000,"settlement_reference":"QA"}'')','23514','deduction reason required');
select public.owner_order_ops_mutate('91000000-0000-4000-8000-000000000042','settle','{"verified":true,"settlement_minor":10000,"settlement_reference":"QA","reason":"QA fee"}');
select pg_temp.assert_true(public.owner_order_ops_read('91000000-0000-4000-8000-000000000042')->'fulfillment'->>'settlement_minor'='10000','actual remittance recorded');
select pg_temp.assert_true(jsonb_array_length(public.owner_order_ops_read('91000000-0000-4000-8000-000000000042')->'events')>=6,'audit history populated');
select pg_temp.assert_throws('select public.owner_order_ops_mutate(''91000000-0000-4000-8000-000000000042'',''settle'',''{"verified":true,"settlement_minor":11000,"settlement_reference":"QA"}'')','23514','duplicate settlement denied');
select set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000002',true);
select pg_temp.assert_throws('select public.owner_order_ops_read(''91000000-0000-4000-8000-000000000042'')','42501','customer timeline denied');
reset role;
rollback;
