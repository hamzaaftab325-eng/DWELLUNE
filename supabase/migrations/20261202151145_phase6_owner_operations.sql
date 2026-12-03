begin;

-- Legacy media stays in Supabase; Cloudinary references are immutable authenticated images.
alter table public.catalog_media
  add column provider text not null default 'supabase',
  add column cloudinary_asset_id text unique,
  add column cloudinary_public_id text unique,
  add column cloudinary_version bigint,
  add constraint catalog_media_provider_check check (
    (provider='supabase' and cloudinary_asset_id is null and cloudinary_public_id is null and cloudinary_version is null)
    or
    (provider='cloudinary' and cloudinary_asset_id is not null and cloudinary_asset_id ~ '^[a-f0-9]{32}$'
      and cloudinary_public_id is not null and cloudinary_public_id = 'dwellune/products/'||regexp_replace(path,'[.]webp$','')
      and cloudinary_version is not null and cloudinary_version > 0 and cloudinary_version <= 9007199254740991
      and path ~ ('^'||product_id::text||'/[a-z0-9-]+[.]webp$'))
  );


-- Connector-imported signed originals are capabilities. Keep them outside exposed schemas.
create table dwellune_private.cloudinary_import_urls (
  media_id uuid primary key references public.catalog_media(id) on delete cascade,
  signed_url text not null check(length(signed_url) between 50 and 600)
);
alter table dwellune_private.cloudinary_import_urls enable row level security;
revoke all on dwellune_private.cloudinary_import_urls from public,anon,authenticated;
grant select,insert,update on dwellune_private.cloudinary_import_urls to authenticated;
create policy cloudinary_import_owner on dwellune_private.cloudinary_import_urls for all to authenticated
  using ((select dwellune_private.is_owner())) with check ((select dwellune_private.is_owner()));

-- Dedicated read-only delivery capability, not a service-role credential.
create table dwellune_private.media_proxy_key (
  singleton boolean primary key default true check(singleton),
  token_digest bytea not null check(octet_length(token_digest)=32)
);
alter table dwellune_private.media_proxy_key enable row level security;
revoke all on dwellune_private.media_proxy_key from public,anon,authenticated;

create function dwellune_private.cloudinary_import_url(p_media uuid,p_proxy_token text)
returns text language sql stable security definer set search_path='' as $$
  select i.signed_url
  from dwellune_private.cloudinary_import_urls i
  join public.catalog_media m on m.id=i.media_id
  where i.media_id=p_media and m.provider='cloudinary'
    and (((select auth.jwt())->>'role'='authenticated' and dwellune_private.is_owner()) or (
      p_proxy_token is not null and p_proxy_token ~ '^[a-f0-9]{64}$'
      and exists(select 1 from dwellune_private.media_proxy_key k where k.singleton
        and k.token_digest=pg_catalog.sha256(pg_catalog.convert_to(p_proxy_token,'UTF8')))
      and dwellune_private.is_catalog_product_public(m.product_id)
    ))
$$;
revoke all on function dwellune_private.cloudinary_import_url(uuid,text) from public,anon,authenticated;
grant execute on function dwellune_private.cloudinary_import_url(uuid,text) to anon,authenticated;

-- A guest may resolve only published media via the existing catalog RLS policy.
-- An owner may also resolve draft references. No URLs or credentials are persisted.
create function public.get_catalog_media_delivery(p_path text,p_proxy_token text default null)
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('provider',m.provider,'asset_id',m.cloudinary_asset_id,
    'public_id',m.cloudinary_public_id,'version',m.cloudinary_version,'signed_url',dwellune_private.cloudinary_import_url(m.id,p_proxy_token))
  from public.catalog_media m where m.path=p_path
$$;
revoke all on function public.get_catalog_media_delivery(text,text) from public,anon,authenticated;
grant execute on function public.get_catalog_media_delivery(text,text) to anon,authenticated;

create function public.owner_cloudinary_attach(p_product uuid,p_path text,p_alt text,p_asset_id text,p_public_id text,p_version bigint,p_signed_url text default null)
returns uuid language plpgsql security invoker set search_path='' as $$
declare media_id uuid; next_order integer; current_status text;
begin
  if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501'; end if;
  if p_path is null or p_path !~ ('^'||p_product::text||'/[a-z0-9-]+[.]webp$')
    or p_alt is null or length(btrim(p_alt)) not between 1 and 250
    or p_asset_id is null or p_asset_id !~ '^[a-f0-9]{32}$'
    or p_public_id is distinct from 'dwellune/products/'||regexp_replace(p_path,'[.]webp$','')
    or p_version is null or p_version not between 1 and 9007199254740991
    or (p_signed_url is not null and (
      length(p_signed_url)>600 or p_signed_url !~ ('^https://res[.]cloudinary[.]com/[A-Za-z0-9_-]+/image/authenticated/s--[A-Za-z0-9_-]{8,64}--/v'||p_version::text||'/'||p_public_id||'[.]webp$')
    ))
  then raise exception 'Invalid Cloudinary media' using errcode='22023'; end if;
  select status into strict current_status from public.catalog_products where id=p_product for update;
  if current_status='published' then raise exception 'Return product to draft before attaching Cloudinary media' using errcode='23514'; end if;
  select id into media_id from public.catalog_media where product_id=p_product and path=p_path
    and provider='cloudinary' and cloudinary_asset_id=p_asset_id and cloudinary_public_id=p_public_id and cloudinary_version=p_version;
  if not found then
    select coalesce(max(sort_order),-1)+1 into next_order from public.catalog_media where product_id=p_product;
    insert into public.catalog_media(product_id,path,alt_text,sort_order,provider,cloudinary_asset_id,cloudinary_public_id,cloudinary_version)
      values(p_product,p_path,btrim(p_alt),next_order,'cloudinary',p_asset_id,p_public_id,p_version) returning id into media_id;
  end if;
  if p_signed_url is not null then
    insert into dwellune_private.cloudinary_import_urls(media_id,signed_url) values(media_id,p_signed_url)
      on conflict on constraint cloudinary_import_urls_pkey do update set signed_url=excluded.signed_url;
  end if;
  return media_id;
end; $$;
revoke all on function public.owner_cloudinary_attach(uuid,text,text,text,text,bigint,text) from public,anon,authenticated;
grant execute on function public.owner_cloudinary_attach(uuid,text,text,text,text,bigint,text) to authenticated;


-- Private owner preferences and CRM notes never enter the public catalog.
create table dwellune_private.owner_preferences (
  singleton boolean primary key default true check (singleton),
  low_stock_threshold integer not null default 5 check (low_stock_threshold between 0 and 10000),
  fulfillment_note text not null default '' check (length(fulfillment_note) <= 2000)
);
insert into dwellune_private.owner_preferences(singleton) values (true);
alter table dwellune_private.owner_preferences enable row level security;
revoke all on dwellune_private.owner_preferences from public, anon, authenticated;
grant select, update on dwellune_private.owner_preferences to authenticated;
create policy owner_preferences_read on dwellune_private.owner_preferences for select to authenticated using ((select dwellune_private.is_owner()));
create policy owner_preferences_write on dwellune_private.owner_preferences for update to authenticated using ((select dwellune_private.is_owner())) with check ((select dwellune_private.is_owner()));

create table dwellune_private.customer_notes (
  phone text primary key check (phone ~ '^[+]92[1-9][0-9]{9}$'),
  note text not null check (length(note) <= 2000),
  updated_at timestamptz not null default now()
);
alter table dwellune_private.customer_notes enable row level security;
revoke all on dwellune_private.customer_notes from public, anon, authenticated;
grant select, insert, update on dwellune_private.customer_notes to authenticated;
create policy customer_notes_owner on dwellune_private.customer_notes for all to authenticated using ((select dwellune_private.is_owner())) with check ((select dwellune_private.is_owner()));

create function public.owner_workspace(p_section text, p_days integer default 30, p_offset integer default 0, p_query text default '', p_filter text default 'all', p_sort text default 'default')
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Karachi')::date;
  needle text := lower(btrim(coalesce(p_query,'')));
  result jsonb;
  threshold integer;
begin
  if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501'; end if;
  if p_days is null or p_days not in (7,30,90) or p_offset is null or p_offset < 0 or p_offset > 1000000 or length(needle)>100
    or p_filter is null or p_sort is null or p_sort not in ('default','asc','desc') then
    raise exception 'Invalid workspace parameters' using errcode='22023';
  end if;
  select low_stock_threshold into strict threshold from dwellune_private.owner_preferences where singleton;
  case p_section
  when 'overview' then
    with daily as (
      select (created_at at time zone 'Asia/Karachi')::date as report_day,count(*) as orders,
        coalesce(sum(total_minor) filter(where payment_status='paid' and order_status<>'cancelled'),0) paid
      from public.orders where created_at>=((today-p_days+1)::timestamp at time zone 'Asia/Karachi')
        and created_at<((today+1)::timestamp at time zone 'Asia/Karachi') group by 1
    ), report as (
      select d.report_day,coalesce(daily.orders,0) as orders,coalesce(daily.paid,0) as paid
      from (select today-p_days+1+n as report_day from generate_series(0,p_days-1)n)d left join daily using(report_day)
    )
    select jsonb_build_object('orders',sum(orders),'paid',sum(paid),
      'daily',jsonb_agg(jsonb_build_object('day',report_day,'orders',orders,'paid',paid) order by report_day),
      'products',(select count(*) from public.catalog_products),
      'low_stock',(select count(*) from public.catalog_variants v left join public.inventory_balances b on b.variant_id=v.id where v.is_active and coalesce(b.quantity,0)<=threshold),
      'pending',(select count(*) from public.orders where order_status in ('placed','confirmed','shipped')),
      'customers',(select count(distinct phone) from public.orders),
      'delivery_cities',(select count(*) from public.delivery_rules where is_active))
    into result from report;
  when 'products' then
    with filtered as (
      select p.id,p.category_id,p.name,p.slug,p.description,p.seo_title,p.seo_description,p.specifications,p.status
      from public.catalog_products p where strpos(lower(concat_ws(' ',p.name,p.slug)),needle)>0
        and (p_filter='all' or p.status=p_filter)
    ), page as (
      select f.*,(select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'path',m.path,'alt_text',m.alt_text,'sort_order',m.sort_order,'provider',m.provider) order by m.sort_order),'[]'::jsonb) from public.catalog_media m where m.product_id=f.id) media
      from filtered f order by case when p_sort='desc' then name end desc,name,id limit 50 offset p_offset
    )
    select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),
      'total',(select count(*) from filtered),'categories',coalesce((select jsonb_agg(to_jsonb(c) order by c.name) from public.catalog_categories c),'[]'::jsonb))
    into result;
  when 'inventory' then
    with filtered as (
      select v.id,v.product_id,v.sku,v.name,v.price_minor,v.is_active,p.name product,coalesce(b.quantity,0) quantity
      from public.catalog_variants v join public.catalog_products p on p.id=v.product_id
        left join public.inventory_balances b on b.variant_id=v.id
      where strpos(lower(concat_ws(' ',v.sku,v.name,p.name)),needle)>0
        and (p_filter='all' or (p_filter='low' and v.is_active and coalesce(b.quantity,0)<=threshold) or (p_filter='inactive' and not v.is_active))
    ), page as (
      select * from filtered order by case when p_sort='desc' then sku end desc,sku,id limit 50 offset p_offset
    )
    select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),'total',(select count(*) from filtered),
      'movements',coalesce((select jsonb_agg(to_jsonb(m)) from (select i.id,v.sku,i.delta,i.quantity_after,i.created_at from public.inventory_movements i join public.catalog_variants v on v.id=i.variant_id order by i.created_at desc,i.id limit 30)m),'[]'::jsonb)) into result;
  when 'orders' then
    with filtered as (
      select o.id,o.order_reference,o.recipient_name,o.phone,o.address_line,o.city_name,o.postal_code,o.total_minor,o.order_status,o.payment_status,o.created_at
      from public.orders o where strpos(lower(concat_ws(' ',o.order_reference,o.recipient_name,o.phone,o.city_name)),needle)>0
        and (p_filter='all' or o.order_status=p_filter or o.payment_status=p_filter)
    ), page as (
      select f.*,(select coalesce(jsonb_agg(jsonb_build_object('sku',i.sku,'name',i.product_name,'variant',i.variant_name,'quantity',i.quantity,'total',i.line_total_minor) order by i.sku),'[]'::jsonb) from public.order_items i where i.order_id=f.id) items
      from filtered f order by case when p_sort='asc' then created_at end asc,created_at desc,id limit 50 offset p_offset
    )
    select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),'total',(select count(*) from filtered)) into result;
  when 'customers' then
    with grouped as (
      select phone,count(*) orders,max(created_at) last_order,coalesce(sum(total_minor) filter(where payment_status='paid' and order_status<>'cancelled'),0) paid from public.orders group by phone
    ), contacts as (
      select g.*,o.recipient_name name,o.address_line,o.city_name,o.postal_code,coalesce(c.note,'') note
      from grouped g join lateral (select recipient_name,address_line,city_name,postal_code from public.orders where phone=g.phone order by created_at desc,id limit 1)o on true
      left join dwellune_private.customer_notes c on c.phone=g.phone
      where strpos(lower(concat_ws(' ',g.phone,o.recipient_name,o.city_name)),needle)>0
    ), page as (
      select c.*,(select coalesce(jsonb_agg(to_jsonb(h)),'[]'::jsonb) from (select order_reference,created_at,order_status,total_minor from public.orders where phone=c.phone order by created_at desc,id limit 20) h) history
      from contacts c order by case when p_sort='asc' then last_order end asc,last_order desc,phone limit 50 offset p_offset
    )
    select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),'total',(select count(*) from contacts),
      'registered_total',(select count(*) from public.customer_profiles)) into result;
  when 'delivery' then
    with filtered as (
      select id,city_slug,city_name,fee_minor,is_active from public.delivery_rules
      where strpos(lower(concat_ws(' ',city_slug,city_name)),needle)>0 and (p_filter='all' or (p_filter='active' and is_active) or (p_filter='inactive' and not is_active))
    ), page as (select * from filtered order by case when p_sort='desc' then city_name end desc,city_name,id limit 50 offset p_offset)
    select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),'total',(select count(*) from filtered)) into result;
  when 'settings' then
    select jsonb_build_object('threshold',low_stock_threshold,'fulfillment_note',fulfillment_note,'delivery_cities',(select count(*) from public.delivery_rules where is_active))
    into result from dwellune_private.owner_preferences where singleton;
  else raise exception 'Unknown workspace section' using errcode='22023';
  end case;
  return result;
end; $$;
revoke all on function public.owner_workspace(text,integer,integer,text,text,text) from public,anon,authenticated;
grant execute on function public.owner_workspace(text,integer,integer,text,text,text) to authenticated;

create function public.owner_catalog_action(p_action text,p_data jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare affected integer; target uuid; new_status text; specs jsonb;
begin
  if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501'; end if;
  if jsonb_typeof(p_data) is distinct from 'object' or length(p_data::text)>24000 then raise exception 'Invalid data' using errcode='22023'; end if;
  case p_action
  when 'category_create' then
    insert into public.catalog_categories(name,slug) values (btrim(p_data->>'name'),p_data->>'slug');
  when 'category_edit' then
    update public.catalog_categories set name=btrim(p_data->>'name'),is_active=(p_data->>'is_active')::boolean where id=(p_data->>'id')::uuid;
  when 'product_create' then
    specs:=coalesce(p_data->'specifications','{}'::jsonb);
    insert into public.catalog_products(category_id,name,slug,description,seo_title,seo_description,specifications)
    values ((p_data->>'category_id')::uuid,btrim(p_data->>'name'),p_data->>'slug',p_data->>'description',p_data->>'seo_title',p_data->>'seo_description',specs);
  when 'product_edit' then
    update public.catalog_products set category_id=(p_data->>'category_id')::uuid,name=btrim(p_data->>'name'),slug=p_data->>'slug',description=p_data->>'description',seo_title=p_data->>'seo_title',seo_description=p_data->>'seo_description',specifications=coalesce(p_data->'specifications',specifications) where id=(p_data->>'id')::uuid;
  when 'product_status' then
    target:=(p_data->>'id')::uuid; new_status:=p_data->>'status';
    if new_status is null or new_status not in ('draft','published','archived') then raise exception 'Invalid status' using errcode='22023'; end if;
    perform id from public.catalog_products where id=target for update;
    if not found then raise exception 'Product not found' using errcode='22023'; end if;
    if new_status='published' and (p_data->>'verified' is distinct from 'true'
        or not exists(select 1 from public.catalog_products p join public.catalog_categories c on c.id=p.category_id where p.id=target and c.is_active)
        or not exists(select 1 from public.catalog_media m where m.product_id=target and (m.provider='cloudinary' or (m.provider='supabase' and exists(select 1 from storage.objects o where o.bucket_id='catalog-media' and o.name=m.path))))
        or not exists(select 1 from public.catalog_variants v join public.inventory_balances b on b.variant_id=v.id where v.product_id=target and v.is_active))
    then raise exception 'Verify product, media, variants, category and inventory before publishing' using errcode='23514'; end if;
    update public.catalog_products set status=new_status,approved_at=case when new_status='published' then now() else null end where id=target;
  when 'variant_create' then
    insert into public.catalog_variants(product_id,sku,name,price_minor) values ((p_data->>'product_id')::uuid,p_data->>'sku',btrim(p_data->>'name'),(p_data->>'price_minor')::integer);
  when 'variant_edit' then
    update public.catalog_variants set name=btrim(p_data->>'name'),price_minor=(p_data->>'price_minor')::integer,is_active=(p_data->>'is_active')::boolean where id=(p_data->>'id')::uuid;
  when 'inventory_adjust' then
    perform public.adjust_catalog_inventory((p_data->>'id')::uuid,(p_data->>'delta')::integer,(p_data->>'movement_id')::uuid);
    return;
  when 'media_alt' then
    update public.catalog_media set alt_text=btrim(p_data->>'alt_text') where id=(p_data->>'id')::uuid and length(p_data->>'alt_text')<=250;
  when 'delivery_create' then
    insert into public.delivery_rules(city_slug,city_name,fee_minor,is_active) values(p_data->>'city_slug',btrim(p_data->>'city_name'),(p_data->>'fee_minor')::integer,(p_data->>'is_active')::boolean);
  when 'delivery_edit' then
    update public.delivery_rules set city_name=btrim(p_data->>'city_name'),fee_minor=(p_data->>'fee_minor')::integer,is_active=(p_data->>'is_active')::boolean where id=(p_data->>'id')::uuid;
  when 'customer_note' then
    if not exists(select 1 from public.orders where phone=p_data->>'phone') then raise exception 'Unknown customer' using errcode='22023'; end if;
    insert into dwellune_private.customer_notes(phone,note) values (p_data->>'phone',coalesce(p_data->>'note',''))
    on conflict(phone) do update set note=excluded.note,updated_at=now();
  when 'settings_save' then
    update dwellune_private.owner_preferences set low_stock_threshold=(p_data->>'threshold')::integer,fulfillment_note=coalesce(p_data->>'fulfillment_note','') where singleton;
  else raise exception 'Invalid action' using errcode='22023';
  end case;
  get diagnostics affected=row_count;
  if affected<>1 then raise exception 'Record not found or invalid fields' using errcode='22023'; end if;
end; $$;
revoke all on function public.owner_catalog_action(text,jsonb) from public,anon,authenticated;
grant execute on function public.owner_catalog_action(text,jsonb) to authenticated;

create function public.owner_media_attach(p_product uuid,p_path text,p_alt text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare media_id uuid; next_order integer;
begin
  if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501'; end if;
  if p_path is null or p_path !~ ('^'||p_product::text||'/[a-z0-9-]+[.](webp|png|jpg)$') or p_alt is null or length(btrim(p_alt)) not between 1 and 250 then raise exception 'Invalid media' using errcode='22023'; end if;
  perform id from public.catalog_products where id=p_product for update;
  if not found then raise exception 'Unknown product' using errcode='22023'; end if;
  select id into media_id from public.catalog_media where product_id=p_product and path=p_path;
  if found then return media_id; end if;
  if not exists(select 1 from storage.objects where bucket_id='catalog-media' and name=p_path) then raise exception 'Storage object missing' using errcode='22023'; end if;
  select coalesce(max(sort_order),-1)+1 into next_order from public.catalog_media where product_id=p_product;
  insert into public.catalog_media(product_id,path,alt_text,sort_order) values(p_product,p_path,btrim(p_alt),next_order) returning id into media_id;
  return media_id;
end; $$;
revoke all on function public.owner_media_attach(uuid,text,text) from public,anon,authenticated;
grant execute on function public.owner_media_attach(uuid,text,text) to authenticated;

-- Private helper handles a single transaction; never grants unrestricted UPDATE on orders.
create function dwellune_private.owner_order_transition(p_id uuid,p_next text)
returns void language plpgsql security definer set search_path='' as $$
declare current_status text; payment text; item record; balance integer;
begin
  if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501'; end if;
  select order_status,payment_status into strict current_status,payment from public.orders where id=p_id for update;
  if p_next='paid' then
    if current_status<>'delivered' or payment<>'unpaid' then raise exception 'Payment requires an unpaid delivered order' using errcode='23514'; end if;
    update public.orders set payment_status='paid' where id=p_id; return;
  end if;
  if p_next is null or (current_status,p_next) not in (('placed','confirmed'),('confirmed','shipped'),('shipped','delivered'),('placed','cancelled'),('confirmed','cancelled')) then raise exception 'Invalid status transition' using errcode='23514'; end if;
  if p_next='cancelled' then
    if payment<>'unpaid' then raise exception 'Paid order requires manual resolution' using errcode='23514'; end if;
    for item in select variant_id,sum(quantity)::integer qty from public.order_items where order_id=p_id group by variant_id order by variant_id loop
      update public.inventory_balances set quantity=quantity+item.qty where variant_id=item.variant_id returning quantity into strict balance;
      insert into public.inventory_movements(id,variant_id,delta,quantity_after,order_id) values(gen_random_uuid(),item.variant_id,item.qty,balance,p_id);
    end loop;
  end if;
  update public.orders set order_status=p_next where id=p_id;
end; $$;
revoke all on function dwellune_private.owner_order_transition(uuid,text) from public,anon,authenticated;
grant execute on function dwellune_private.owner_order_transition(uuid,text) to authenticated;
create function public.owner_order_transition(p_id uuid,p_next text) returns void language sql security invoker set search_path='' as $$select dwellune_private.owner_order_transition(p_id,p_next)$$;
revoke all on function public.owner_order_transition(uuid,text) from public,anon,authenticated;
grant execute on function public.owner_order_transition(uuid,text) to authenticated;
create function public.owner_media_detach(p_media uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare target uuid; media_path text; product_status text; delivery jsonb;
begin
  if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501'; end if;
  select product_id,path,jsonb_build_object('path',path,'provider',provider,'public_id',cloudinary_public_id,'asset_id',cloudinary_asset_id,'version',cloudinary_version) into strict target,media_path,delivery from public.catalog_media where id=p_media;
  select status into strict product_status from public.catalog_products where id=target for update;
  if product_status='published' then raise exception 'Return product to draft before removing media' using errcode='23514'; end if;
  delete from public.catalog_media where id=p_media;
  return delivery;
end; $$;
revoke all on function public.owner_media_detach(uuid) from public,anon,authenticated;
grant execute on function public.owner_media_detach(uuid) to authenticated;
create or replace function public.get_catalog_product(p_slug text)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'slug', product.slug,
    'name', product.name,
    'description', product.description,
    'category', jsonb_build_object('slug', category.slug, 'name', category.name),
    'seo_title', product.seo_title,
    'seo_description', product.seo_description,
    'specifications', product.specifications,
    'variants', (
      select jsonb_agg(
        jsonb_build_object(
          'sku', variant.sku,
          'name', variant.name,
          'price_minor', variant.price_minor,
          'currency', variant.currency,
          'in_stock', dwellune_private.is_catalog_variant_in_stock(variant.id)
        ) order by variant.sku
      )
      from public.catalog_variants as variant
      where variant.product_id = product.id
        and dwellune_private.is_catalog_variant_in_stock(variant.id) is not null
    ),
    'media', (
      select jsonb_agg(
        jsonb_build_object('path', media.path, 'alt_text', media.alt_text, 'sort_order', media.sort_order, 'provider', media.provider)
        order by media.sort_order
      )
      from public.catalog_media as media
      where media.product_id = product.id
    )
  )
  from public.catalog_products as product
  join public.catalog_categories as category on category.id = product.category_id
  where product.slug = p_slug and dwellune_private.is_catalog_product_public(product.id);
$$;

revoke all on function public.get_catalog_product(text) from public, anon, authenticated;
grant execute on function public.get_catalog_product(text) to anon, authenticated;


commit;
