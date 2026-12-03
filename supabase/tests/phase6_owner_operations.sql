-- Disposable database only. All test records roll back.
begin;
create function pg_temp.assert_true(condition boolean, label text) returns void language plpgsql as $$
begin if condition is distinct from true then raise exception 'Phase 6 assertion failed: %',label; end if; end; $$;
create function pg_temp.assert_throws(statement text, expected text, label text) returns void language plpgsql as $$
begin
  execute statement;
  raise exception 'Expected exception: %',label;
exception when others then
  if sqlstate<>expected then raise exception 'Phase 6 % raised % instead of %',label,sqlstate,expected; end if;
end; $$;

insert into auth.users(id,email) values ('61000000-0000-4000-8000-000000000001','owner-phase6@example.invalid'),('61000000-0000-4000-8000-000000000002','customer-phase6@example.invalid');
insert into dwellune_private.owner_accounts(user_id) values('61000000-0000-4000-8000-000000000001');
set local role anon;
select pg_temp.assert_throws('select public.owner_workspace(''overview'')','42501','anonymous workspace denied');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','61000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"role":"authenticated","is_anonymous":false}',true);
select pg_temp.assert_throws('select public.owner_workspace(''products'')','42501','customer workspace denied');
select pg_temp.assert_throws('select public.owner_catalog_action(''category_create'',''{}'')','42501','customer mutation denied');
select set_config('request.jwt.claim.sub','61000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"role":"authenticated","is_anonymous":true}',true);
select pg_temp.assert_throws('select public.owner_workspace(''overview'')','42501','anonymous owner token denied');
select set_config('request.jwt.claims','{"role":"authenticated","is_anonymous":false}',true);
select pg_temp.assert_true(jsonb_array_length(public.owner_workspace('overview',7)->'daily')=7,'seven calendar days');
select pg_temp.assert_true(jsonb_array_length(public.owner_workspace('overview',30)->'daily')=30,'thirty calendar days');
select pg_temp.assert_true(jsonb_array_length(public.owner_workspace('overview',90)->'daily')=90,'ninety calendar days');
select public.owner_catalog_action('category_create','{"name":"QA category","slug":"phase-six-qa"}');
select public.owner_catalog_action('product_create',jsonb_build_object('category_id',(select id from public.catalog_categories where slug='phase-six-qa'),'name','QA lamp','slug','phase-six-qa-lamp','description','Test-only description','seo_title','QA lamp','seo_description','QA description','specifications',jsonb_build_object('Concept','test fixture')));
select pg_temp.assert_true((public.owner_workspace('products',30,0,'phase-six-qa','draft')->>'total')::int=1,'filtered draft');
select pg_temp.assert_throws(format('select public.owner_catalog_action(''product_status'',%L)',jsonb_build_object('id',(select id from public.catalog_products where slug='phase-six-qa-lamp'),'status','published','verified','true')::text),'23514','publication missing media and variant');
select public.owner_catalog_action('variant_create',jsonb_build_object('product_id',(select id from public.catalog_products where slug='phase-six-qa-lamp'),'sku','PHASE6-QA-LAMP','name','QA ivory','price_minor',10000));
select public.owner_catalog_action('inventory_adjust',jsonb_build_object('id',(select id from public.catalog_variants where sku='PHASE6-QA-LAMP'),'delta',3,'movement_id','61000000-0000-4000-8000-000000000030'));
select public.owner_catalog_action('inventory_adjust',jsonb_build_object('id',(select id from public.catalog_variants where sku='PHASE6-QA-LAMP'),'delta',3,'movement_id','61000000-0000-4000-8000-000000000030'));
select pg_temp.assert_true((select quantity from public.inventory_balances where variant_id=(select id from public.catalog_variants where sku='PHASE6-QA-LAMP'))=3,'stock adjustment idempotency');
select pg_temp.assert_throws(format('select public.owner_media_attach(%L,%L,%L)',(select id from public.catalog_products where slug='phase-six-qa-lamp'),(select id::text||'/test.webp' from public.catalog_products where slug='phase-six-qa-lamp'),'QA alt'),'22023','cannot attach missing storage object');
insert into storage.objects(bucket_id,name) select 'catalog-media',id::text||'/test.webp' from public.catalog_products where slug='phase-six-qa-lamp';
select public.owner_media_attach(id,id::text||'/test.webp','QA alt') from public.catalog_products where slug='phase-six-qa-lamp';
select public.owner_media_attach(id,id::text||'/test.webp','QA alt') from public.catalog_products where slug='phase-six-qa-lamp';
select pg_temp.assert_true((select count(*) from public.catalog_media where product_id=(select id from public.catalog_products where slug='phase-six-qa-lamp'))=1,'media attachment idempotency');
select pg_temp.assert_throws(format('select public.owner_catalog_action(''product_status'',%L)',jsonb_build_object('id',(select id from public.catalog_products where slug='phase-six-qa-lamp'),'status','published')::text),'23514','explicit verification required');
select public.owner_catalog_action('product_status',jsonb_build_object('id',(select id from public.catalog_products where slug='phase-six-qa-lamp'),'status','published','verified','true'));
select pg_temp.assert_throws(format('select public.owner_media_detach(%L)',(select id from public.catalog_media where product_id=(select id from public.catalog_products where slug='phase-six-qa-lamp'))),'23514','cannot remove published media');
select public.owner_catalog_action('settings_save','{"threshold":4,"fulfillment_note":"QA only"}');
select pg_temp.assert_true((public.owner_workspace('settings')->>'threshold')::int=4,'saved threshold');
select public.owner_catalog_action('delivery_create','{"city_slug":"phase6-city","city_name":"QA city","fee_minor":1000,"is_active":"false"}');
select pg_temp.assert_true((public.owner_workspace('delivery',30,0,'phase6-city','inactive')->>'total')::int=1,'delivery filter');
reset role;
insert into public.orders(id,request_id,request_signature,recipient_name,phone,address_line,city_slug,city_name,currency,subtotal_minor,delivery_minor,total_minor,order_status,payment_status)
values ('61000000-0000-4000-8000-000000000040','61000000-0000-4000-8000-000000000041',decode(repeat('ab',32),'hex'),'QA recipient','+923001234567','QA street address','phase6-city','QA city','PKR',20000,1000,21000,'placed','unpaid'),
('61000000-0000-4000-8000-000000000042','61000000-0000-4000-8000-000000000043',decode(repeat('cd',32),'hex'),'QA recipient','+923001234567','QA street address','phase6-city','QA city','PKR',10000,1000,11000,'delivered','unpaid');
insert into public.order_items(order_id,variant_id,sku,product_slug,product_name,variant_name,quantity,unit_price_minor,line_total_minor)
select '61000000-0000-4000-8000-000000000040',id,sku,'phase-six-qa-lamp','QA lamp','QA ivory',2,10000,20000 from public.catalog_variants where sku='PHASE6-QA-LAMP';
set local role authenticated;
select pg_temp.assert_throws('select public.owner_order_transition(''61000000-0000-4000-8000-000000000040'',''paid'')','23514','undelivered payment denied');
select public.owner_order_transition('61000000-0000-4000-8000-000000000040','cancelled');
select pg_temp.assert_true((select quantity from public.inventory_balances where variant_id=(select id from public.catalog_variants where sku='PHASE6-QA-LAMP'))=5,'cancel restores stock exactly once');
select pg_temp.assert_throws('select public.owner_order_transition(''61000000-0000-4000-8000-000000000040'',''cancelled'')','23514','duplicate cancellation denied');
select public.owner_order_transition('61000000-0000-4000-8000-000000000042','paid');
select pg_temp.assert_true((public.owner_workspace('overview',7)->>'paid')::bigint=11000,'paid noncancelled total');
select public.owner_catalog_action('customer_note','{"phone":"+923001234567","note":"Test-only note"}');
select pg_temp.assert_true(public.owner_workspace('customers',30,0,'+923001234567')->'rows'->0->>'note'='Test-only note','private CRM note');
select set_config('request.jwt.claim.sub','61000000-0000-4000-8000-000000000002',true);
select pg_temp.assert_true(not exists(select 1 from dwellune_private.customer_notes),'customer cannot read owner notes');
reset role;
rollback;
