-- Isolated regression fixtures only; rolled back.
begin;
create function pg_temp.assert_true(condition boolean,label text) returns void language plpgsql as $$begin if condition is distinct from true then raise exception 'Phase 13 assertion failed: %',label;end if;end;$$;
create function pg_temp.assert_throws(statement text,expected text,label text) returns void language plpgsql as $$begin execute statement;raise exception 'Expected failure: %',label;exception when others then if sqlstate<>expected then raise exception 'Phase 13 % raised % not %',label,sqlstate,expected;end if;end;$$;
insert into auth.users(id,email) values('c1300000-0000-4000-8000-000000000001','phase13-owner@example.invalid'),('c1300000-0000-4000-8000-000000000002','phase13-customer@example.invalid');
insert into dwellune_private.owner_accounts(user_id) values('c1300000-0000-4000-8000-000000000001');
insert into public.catalog_categories(id,slug,name) values('c1300000-0000-4000-8000-000000000003','qa-analytics','QA Lighting');
insert into public.catalog_products(id,category_id,slug,name,description,seo_title,seo_description,status,approved_at) values('c1300000-0000-4000-8000-000000000004','c1300000-0000-4000-8000-000000000003','qa-analytics-lamp','QA Lamp','Test only','QA Lamp','Test only','published',now());
insert into public.catalog_variants(id,product_id,sku,name,price_minor) values('c1300000-0000-4000-8000-000000000005','c1300000-0000-4000-8000-000000000004','QA-ANALYTICS','Fixture',10000),('c1300000-0000-4000-8000-000000000006','c1300000-0000-4000-8000-000000000004','QA-UNKNOWN','Unknown cost',10000);
insert into public.inventory_balances(variant_id,quantity) values('c1300000-0000-4000-8000-000000000005',8),('c1300000-0000-4000-8000-000000000006',3);
insert into dwellune_private.inventory_variant_settings(variant_id,unit_cost_minor,low_threshold) values('c1300000-0000-4000-8000-000000000005',4000,9);
insert into dwellune_private.promotions(id,title,method,code,kind,amount,scope,starts_at) values('c1300000-0000-4000-8000-000000000007','QA savings','code','QA13','percentage',10,'all',now()-interval '60 days');
insert into public.orders(id,request_id,request_signature,recipient_name,phone,address_line,city_slug,city_name,currency,subtotal_minor,delivery_minor,total_minor,merchandise_discount_minor,promotion_id,promotion_label,order_status,payment_status,created_at)
values
('c1300000-0000-4000-8000-000000000010','c1300000-0000-4000-8000-000000000011',decode(repeat('ab',32),'hex'),'QA contact','+923001234567','QA street address','qa-city','QA City','PKR',20000,1000,19000,2000,'c1300000-0000-4000-8000-000000000007','QA13','delivered','paid',now()-interval '2 days'),
('c1300000-0000-4000-8000-000000000012','c1300000-0000-4000-8000-000000000013',decode(repeat('cd',32),'hex'),'QA other','+923011234567','QA street address','qa-city','QA City','PKR',10000,1000,11000,0,null,null,'placed','unpaid',now()-interval '1 day'),
('c1300000-0000-4000-8000-000000000014','c1300000-0000-4000-8000-000000000015',decode(repeat('ef',32),'hex'),'QA other','+923011234567','QA street address','qa-city','QA City','PKR',10000,1000,11000,0,null,null,'cancelled','unpaid',now()-interval '1 day'),
('c1300000-0000-4000-8000-000000000016','c1300000-0000-4000-8000-000000000017',decode(repeat('aa',32),'hex'),'QA prior','+923001234567','QA street address','qa-city','QA City','PKR',10000,1000,11000,0,null,null,'delivered','paid',now()-interval '9 days');
insert into public.order_items(order_id,variant_id,sku,product_slug,product_name,variant_name,quantity,unit_price_minor,line_total_minor,discount_minor)
values ('c1300000-0000-4000-8000-000000000010','c1300000-0000-4000-8000-000000000005','QA-ANALYTICS','qa-analytics-lamp','QA Lamp','Fixture',2,10000,20000,2000),
('c1300000-0000-4000-8000-000000000012','c1300000-0000-4000-8000-000000000006','QA-UNKNOWN','qa-analytics-lamp','QA Lamp','Unknown cost',1,10000,10000,0),
('c1300000-0000-4000-8000-000000000014','c1300000-0000-4000-8000-000000000005','QA-ANALYTICS','qa-analytics-lamp','QA Lamp','Fixture',1,10000,10000,0),
('c1300000-0000-4000-8000-000000000016','c1300000-0000-4000-8000-000000000006','QA-UNKNOWN','qa-analytics-lamp','QA Lamp','Unknown cost',1,10000,10000,0);
update dwellune_private.inventory_variant_settings set unit_cost_minor=9000 where variant_id='c1300000-0000-4000-8000-000000000005';
insert into dwellune_private.order_returns(id,order_id,variant_id,quantity,restock_quantity,credit_minor,reason,actor_id) values('c1300000-0000-4000-8000-000000000020','c1300000-0000-4000-8000-000000000010','c1300000-0000-4000-8000-000000000005',1,1,9000,'QA sellable return','c1300000-0000-4000-8000-000000000001');
insert into dwellune_private.order_refunds(id,order_id,amount_minor,reference,reason,actor_id) values('c1300000-0000-4000-8000-000000000021','c1300000-0000-4000-8000-000000000010',9000,'QA refund','QA only','c1300000-0000-4000-8000-000000000001');
insert into dwellune_private.order_fulfillment(order_id,collected_at,collected_minor) values('c1300000-0000-4000-8000-000000000010',now()-interval '1 day',19000) on conflict(order_id) do update set collected_at=excluded.collected_at,collected_minor=excluded.collected_minor;
create temp table analytics_bounds as select timezone('Asia/Karachi',now())::date-6 start_date,timezone('Asia/Karachi',now())::date end_date;
grant select on analytics_bounds to authenticated;
set local role anon;
select pg_temp.assert_throws('select public.owner_analytics_report(current_date,current_date)','42501','anonymous read');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','c1300000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"role":"authenticated","is_anonymous":false}',true);
select pg_temp.assert_throws('select public.owner_analytics_report(current_date,current_date)','42501','nonowner read');
select pg_temp.assert_throws('select public.owner_analytics_export(current_date,current_date,''day'',''overview'')','42501','nonowner export');
select set_config('request.jwt.claim.sub','c1300000-0000-4000-8000-000000000001',true);
select pg_temp.assert_true((public.owner_analytics_report(start_date,end_date)->'summary') @> '{"orders":3,"booked_orders":2,"gross":"30000","discounts":"2000","return_credits":"9000","net":"19000","aov":"9500","delivered":1,"cancelled":1,"known_cost":"4000","known_profit":"5000","gross_profit":"5000","new_customers":1,"returning_customers":1,"collected":"19000","refunds":"9000","net_cash":"10000","delivered_units":1}'::jsonb,'cohort and financial reconciliation') from analytics_bounds;
select pg_temp.assert_true((public.owner_analytics_report(start_date,end_date)->'previous') @> '{"orders":1,"known_lines":0,"gross_profit":null}'::jsonb,'prior period and unknown historical costs') from analytics_bounds;
select pg_temp.assert_true((public.owner_analytics_report(start_date,end_date)->'aging') @> '{"outstanding":"30000","undated":1}'::jsonb,'undated prior collection included only in current outstanding') from analytics_bounds;
select pg_temp.assert_true((public.owner_analytics_report(start_date,end_date)->'stock') @> '{"available":11,"reserved":1,"low":2,"unknown_cost":1,"known_value":"72000"}'::jsonb,'inventory valuation uses current cost, not snapshots') from analytics_bounds;
select pg_temp.assert_true(jsonb_array_length(public.owner_analytics_report(start_date,end_date)->'daily')=7,'seven calendar days') from analytics_bounds;
select pg_temp.assert_true((public.owner_analytics_report(start_date,end_date)->'promotions'->0) @> '{"label":"QA13","orders":1,"savings":"2000","net":"9000"}'::jsonb,'promotion net and savings') from analytics_bounds;
select pg_temp.assert_true((public.owner_analytics_report(start_date,end_date)->'products'->0) @> '{"delivered_units":1,"returned_units":1,"net":"19000"}'::jsonb,'product rollup') from analytics_bounds;
select pg_temp.assert_true((public.owner_analytics_report(start_date-30,start_date-25)->'summary') @> '{"orders":0,"net":"0","aov":null,"gross_profit":null}'::jsonb,'empty period') from analytics_bounds;
select pg_temp.assert_true(jsonb_array_length(public.owner_analytics_report(start_date,end_date,'week')->'daily') between 1 and 2,'weekly grouping') from analytics_bounds;
select pg_temp.assert_throws('select public.owner_analytics_report(current_date-500,current_date)','22023','oversized range');
select pg_temp.assert_throws('select * from dwellune_private.order_item_cost_snapshots','42501','private cost snapshots');
select public.owner_analytics_export(start_date,end_date,'day','finance') from analytics_bounds;
reset role;
select pg_temp.assert_true((select count(*) from dwellune_private.analytics_export_events)=1,'audited export');
select pg_temp.assert_true((select unit_cost_minor from dwellune_private.order_item_cost_snapshots where order_id='c1300000-0000-4000-8000-000000000010')=4000,'cost immutable across configuration update');
-- A first order before a custom range, but in the same month, is returning.
update public.orders set created_at='2025-11-14T12:00:00+05:00' where id='c1300000-0000-4000-8000-000000000016';
update public.orders set created_at='2025-11-16T12:00:00+05:00' where id='c1300000-0000-4000-8000-000000000010';
set local role authenticated;
select set_config('request.jwt.claim.sub','c1300000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"role":"authenticated","is_anonymous":false}',true);
select pg_temp.assert_true((public.owner_analytics_report('2025-11-15','2025-11-20','month')->'daily'->0) @> '{"new_contacts":0,"returning_contacts":1}'::jsonb,'partial-month returning contact classification');
reset role;
rollback;
