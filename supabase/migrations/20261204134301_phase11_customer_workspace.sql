begin;
-- Order contact identity remains the normalized checkout phone. Do not infer account linkage.
alter table dwellune_private.customer_notes add column email text
 check(email is null or (length(email)<=254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')),
 add column revision bigint not null default 1 check(revision>0);
create table dwellune_private.customer_contact_events(
 id uuid primary key default gen_random_uuid(),phone text not null,actor_id uuid not null,
 email_changed boolean not null,note_changed boolean not null,revision bigint not null,
 created_at timestamptz not null default now()
);
alter table dwellune_private.customer_contact_events enable row level security;
revoke all on dwellune_private.customer_contact_events from public,anon,authenticated;
create index customer_contact_events_phone_idx on dwellune_private.customer_contact_events(phone,created_at desc);
create index orders_customer_phone_latest_idx on public.orders(phone,created_at desc,id);
create function dwellune_private.customer_contact_audit() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501'; end if;
 if tg_op='UPDATE' then
  if new.phone is distinct from old.phone then raise exception 'Contact identity cannot change' using errcode='23514';end if;
  new.revision:=old.revision+1;
 else new.revision:=1;
 end if;
 new.updated_at:=now();
 return new;
end;$$;
revoke all on function dwellune_private.customer_contact_audit() from public,anon,authenticated;
create trigger customer_contact_revision before insert or update on dwellune_private.customer_notes for each row execute function dwellune_private.customer_contact_audit();
create function dwellune_private.customer_contact_log() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into dwellune_private.customer_contact_events(phone,actor_id,email_changed,note_changed,revision)
 values(new.phone,auth.uid(),case when tg_op='INSERT' then new.email is not null else new.email is distinct from old.email end,
 case when tg_op='INSERT' then new.note<>'' else new.note is distinct from old.note end,new.revision);
 return new;
end;$$;
revoke all on function dwellune_private.customer_contact_log() from public,anon,authenticated;
create trigger customer_contact_audit after insert or update on dwellune_private.customer_notes for each row execute function dwellune_private.customer_contact_log();

create function dwellune_private.customer_directory(p_query text,p_filter text,p_sort text,p_offset integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare needle text:=lower(btrim(coalesce(p_query,''))); result jsonb;
begin
 if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501';end if;
 if length(needle)>100 or p_filter is null or p_filter not in ('all','open','completed') or p_sort is null or p_sort not in ('default','asc','desc') or p_offset is null or p_offset not between 0 and 1000000 then raise exception 'Invalid customer filters' using errcode='22023';end if;
 with refunds as (select order_id,sum(amount_minor)::bigint amount from dwellune_private.order_refunds group by order_id),
 grouped as (
 select o.phone,count(*) orders,count(*) filter(where o.order_status in ('placed','confirmed','shipped')) open_orders,
 count(*) filter(where o.order_status='placed') unprocessed,
 max(o.created_at) last_order,
 coalesce(sum(case when o.payment_status='paid' and o.order_status<>'cancelled' then coalesce(f.collected_minor,o.total_minor)-coalesce(r.amount,0) else 0 end),0)::text net_minor
 from public.orders o left join dwellune_private.order_fulfillment f on f.order_id=o.id left join refunds r on r.order_id=o.id group by o.phone
 ), contacts as materialized (
 select g.*,o.recipient_name name,o.address_line,o.city_name,o.postal_code,o.order_status latest_status,
 o.payment_status latest_payment,c.email,coalesce(c.note,'') note,coalesce(c.revision,0) revision
 from grouped g join lateral(select recipient_name,address_line,city_name,postal_code,order_status,payment_status from public.orders where phone=g.phone order by created_at desc,id limit 1)o on true
 left join dwellune_private.customer_notes c on c.phone=g.phone
 ), filtered as materialized (
 select * from contacts c where strpos(lower(concat_ws(' ',c.phone,c.name,c.email,c.city_name)),needle)>0
 and (p_filter='all' or p_filter='open' and c.open_orders>0 or p_filter='completed' and c.open_orders=0)
 ), page as (
 select c.*,(select coalesce(jsonb_agg(to_jsonb(h) order by h.created_at desc,h.id),'[]'::jsonb) from (
 select o.id,o.order_reference,o.created_at,o.order_status,o.payment_status,o.total_minor,
 (case when o.payment_status='paid' and o.order_status<>'cancelled' then coalesce(f.collected_minor,o.total_minor)-coalesce(r.amount,0) else 0 end)::text net_minor
 from public.orders o left join dwellune_private.order_fulfillment f on f.order_id=o.id left join refunds r on r.order_id=o.id
 where o.phone=c.phone order by o.created_at desc,o.id limit 20)h) history
 from filtered c order by case when p_sort='asc' then c.last_order end asc,c.last_order desc,c.phone limit 50 offset p_offset
 )
 select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(page) order by case when p_sort='asc' then page.last_order end asc,page.last_order desc,page.phone) from page),'[]'::jsonb),
 'total',(select count(*) from filtered),
 'summary',(select jsonb_build_object('customers',count(*),'open_customers',count(*) filter(where open_orders>0),'unprocessed',coalesce(sum(unprocessed),0),'net_minor',coalesce(sum(net_minor::numeric),0)::text) from contacts))
 into result;
 return result;
end;$$;
revoke all on function dwellune_private.customer_directory(text,text,text,integer) from public,anon,authenticated;
grant execute on function dwellune_private.customer_directory(text,text,text,integer) to authenticated;
create function public.owner_customer_directory(p_query text default '',p_filter text default 'all',p_sort text default 'default',p_offset integer default 0)
returns jsonb language sql stable security invoker set search_path='' as $$select dwellune_private.customer_directory(p_query,p_filter,p_sort,p_offset)$$;
revoke all on function public.owner_customer_directory(text,text,text,integer) from public,anon,authenticated;
grant execute on function public.owner_customer_directory(text,text,text,integer) to authenticated;

create function dwellune_private.customer_contact_save(p_phone text,p_revision bigint,p_email text,p_note text)
returns void language plpgsql security definer set search_path='' as $$
declare current_revision bigint; email_value text:=nullif(btrim(coalesce(p_email,'')),''); note_value text:=btrim(coalesce(p_note,''));
begin
 if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501';end if;
 if p_phone is null or p_phone !~ '^[+]92[1-9][0-9]{9}$' or p_revision is null or p_revision<0 or length(note_value)>2000
 or (email_value is not null and (length(email_value)>254 or email_value !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')) then raise exception 'Invalid contact details' using errcode='22023';end if;
 if not exists(select 1 from public.orders where phone=p_phone) then raise exception 'Unknown customer' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('customer-contact:'||p_phone,0));
 select revision into current_revision from dwellune_private.customer_notes where phone=p_phone for update;
 if coalesce(current_revision,0)<>p_revision then raise exception 'Contact changed; refresh before saving' using errcode='40001';end if;
 if current_revision is null then
  insert into dwellune_private.customer_notes(phone,email,note) values(p_phone,email_value,note_value);
 else
  update dwellune_private.customer_notes set email=email_value,note=note_value where phone=p_phone;
 end if;
end;$$;
revoke all on function dwellune_private.customer_contact_save(text,bigint,text,text) from public,anon,authenticated;
grant execute on function dwellune_private.customer_contact_save(text,bigint,text,text) to authenticated;
create function public.owner_customer_contact_save(p_phone text,p_revision bigint,p_email text,p_note text)
returns void language sql security invoker set search_path='' as $$select dwellune_private.customer_contact_save(p_phone,p_revision,p_email,p_note)$$;
revoke all on function public.owner_customer_contact_save(text,bigint,text,text) from public,anon,authenticated;
grant execute on function public.owner_customer_contact_save(text,bigint,text,text) to authenticated;
commit;
