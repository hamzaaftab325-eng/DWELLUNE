-- Isolated QA; fixtures are rolled back.
begin;
create function pg_temp.assert_true(condition boolean,label text) returns void language plpgsql as $$
begin if condition is distinct from true then raise exception 'Phase 11 assertion failed: %',label;end if;end;$$;
create function pg_temp.assert_throws(statement text,expected text,label text) returns void language plpgsql as $$
begin execute statement;raise exception 'Expected failure: %',label;
exception when others then if sqlstate<>expected then raise exception 'Phase 11 % raised % not %',label,sqlstate,expected;end if;end;$$;
insert into auth.users(id,email) values('b1000000-0000-4000-8000-000000000001','phase11-owner@example.invalid'),('b1000000-0000-4000-8000-000000000002','phase11-customer@example.invalid');
insert into dwellune_private.owner_accounts(user_id) values('b1000000-0000-4000-8000-000000000001');
insert into public.orders(id,request_id,request_signature,recipient_name,phone,address_line,city_slug,city_name,currency,subtotal_minor,delivery_minor,total_minor,order_status,payment_status,created_at)
values ('b1000000-0000-4000-8000-000000000010','b1000000-0000-4000-8000-000000000011',decode(repeat('ab',32),'hex'),'QA contact','+923001234567','QA street address','qa-city','QA city','PKR',10000,1000,11000,'placed','unpaid','2026-12-01T09:00:00Z'),
('b1000000-0000-4000-8000-000000000012','b1000000-0000-4000-8000-000000000013',decode(repeat('cd',32),'hex'),'QA contact','+923001234567','QA second address','qa-city','QA city','PKR',20000,1000,21000,'delivered','paid','2026-12-02T09:00:00Z'),
('b1000000-0000-4000-8000-000000000014','b1000000-0000-4000-8000-000000000015',decode(repeat('ef',32),'hex'),'QA other','+923011234567','QA other address','qa-city','QA city','PKR',10000,1000,11000,'cancelled','unpaid','2026-12-03T09:00:00Z');
insert into dwellune_private.order_refunds(id,order_id,amount_minor,reference,reason,actor_id) values('b1000000-0000-4000-8000-000000000020','b1000000-0000-4000-8000-000000000012',5000,'QA refund','QA only','b1000000-0000-4000-8000-000000000001');
set local role anon;
select pg_temp.assert_throws('select public.owner_customer_directory()','42501','anonymous directory');
select pg_temp.assert_throws('select public.owner_customer_contact_save(null,0,null,null)','42501','anonymous write');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','b1000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"role":"authenticated","is_anonymous":false}',true);
select pg_temp.assert_throws('select public.owner_customer_directory()','42501','nonowner directory');
select pg_temp.assert_throws('select public.owner_customer_contact_save(null,0,null,null)','42501','nonowner write');
select set_config('request.jwt.claim.sub','b1000000-0000-4000-8000-000000000001',true);
select pg_temp.assert_true((public.owner_customer_directory()->>'total')::int=2,'phone grouping');
select pg_temp.assert_true((public.owner_customer_directory('QA contact')->'rows'->0->>'orders')::int=2,'order count');
select pg_temp.assert_true(public.owner_customer_directory('QA contact')->'rows'->0->>'email' is null,'no fabricated email');
select pg_temp.assert_true(public.owner_customer_directory('QA contact')->'rows'->0->>'net_minor'='16000','net after refund');
select pg_temp.assert_true(public.owner_customer_directory('QA contact')->'rows'->0->>'address_line'='QA second address','latest address');
select pg_temp.assert_true(public.owner_customer_directory('QA contact')->'rows'->0->'history'->0->>'payment_status'='paid','payment history');
select pg_temp.assert_true((public.owner_customer_directory('','open')->>'total')::int=1,'open filter');
select pg_temp.assert_true((public.owner_customer_directory('','completed')->>'total')::int=1,'closed filter');
select pg_temp.assert_true(public.owner_customer_directory('','all','asc')->'rows'->0->>'phone'='+923001234567','oldest sort');
select pg_temp.assert_true(jsonb_array_length(public.owner_customer_directory('','all','asc',50)->'rows')=0,'offset');
select public.owner_customer_contact_save('+923001234567',0,'qa@example.invalid','QA private note');
select pg_temp.assert_true(public.owner_customer_directory('qa@example.invalid')->'rows'->0->>'note'='QA private note','email search and note');
select pg_temp.assert_throws($q$select public.owner_customer_contact_save('+923001234567',0,'stale@example.invalid','stale')$q$,'40001','stale revision');
select pg_temp.assert_throws($q$select public.owner_customer_contact_save('+923001234567',1,'invalid','note')$q$,'22023','invalid email');
select pg_temp.assert_throws($q$select public.owner_customer_contact_save('+923991234567',0,'qa@example.invalid','note')$q$,'22023','unknown contact');
select public.owner_customer_contact_save('+923001234567',1,'','updated');
select pg_temp.assert_true(public.owner_customer_directory('QA contact')->'rows'->0->>'email' is null,'remove optional email');
select pg_temp.assert_throws('select * from dwellune_private.customer_contact_events','42501','private audit');
reset role;
select pg_temp.assert_true((select count(*) from dwellune_private.customer_contact_events)=2,'audit records actual changes');
rollback;
