begin;
-- Additive revision counters protect editor saves; existing data is unchanged.
alter table public.catalog_products add column revision bigint not null default 1;
alter table public.catalog_variants add column revision bigint not null default 1;
create table dwellune_private.catalog_price_audit (
 id uuid primary key default gen_random_uuid(),
 variant_id uuid not null,
 actor_id uuid,
 old_price_minor integer not null,
 new_price_minor integer not null,
 old_compare_at_minor integer,
 new_compare_at_minor integer,
 created_at timestamptz not null default now()
);
alter table dwellune_private.catalog_price_audit enable row level security;
revoke all on dwellune_private.catalog_price_audit from public,anon,authenticated;
create function dwellune_private.bump_catalog_revision() returns trigger
language plpgsql security invoker set search_path='' as $$
begin new.revision:=old.revision+1;return new;end;$$;
revoke all on function dwellune_private.bump_catalog_revision() from public,anon,authenticated;
create trigger catalog_products_revision before update on public.catalog_products for each row execute function dwellune_private.bump_catalog_revision();
create trigger catalog_variants_revision before update on public.catalog_variants for each row execute function dwellune_private.bump_catalog_revision();
create function dwellune_private.log_catalog_price() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.price_minor is distinct from new.price_minor or old.compare_at_minor is distinct from new.compare_at_minor then
  insert into dwellune_private.catalog_price_audit(variant_id,actor_id,old_price_minor,new_price_minor,old_compare_at_minor,new_compare_at_minor)
  values(new.id,auth.uid(),old.price_minor,new.price_minor,old.compare_at_minor,new.compare_at_minor);
 end if;
 return new;
end;$$;
revoke all on function dwellune_private.log_catalog_price() from public,anon,authenticated;
create trigger catalog_variant_price_audit after update on public.catalog_variants for each row execute function dwellune_private.log_catalog_price();
create or replace function public.owner_product_studio(p_query text default '',p_filter text default 'all',p_sort text default 'default',p_offset integer default 0,p_id uuid default null)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare result jsonb;
begin
 if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501'; end if;
 if p_offset not between 0 and 1000000 or p_filter not in ('all','draft','published','archived') or p_sort not in ('default','asc','desc') or length(p_query)>100 then raise exception 'Invalid filters' using errcode='22023'; end if;
 with filtered as (
  select p.*,c.name category_name,c.is_active category_active
  from public.catalog_products p join public.catalog_categories c on c.id=p.category_id
  where (p_id is null or p.id=p_id) and (p_id is not null or (p_filter='all' or p.status=p_filter) and strpos(lower(concat_ws(' ',p.name,p.slug,c.name)),lower(btrim(p_query)))>0)
 ), page as (
  select f.*,
   (select count(*) from public.catalog_media m where m.product_id=f.id) media_count,
   (select jsonb_build_object('id',m.id,'path',m.path,'alt_text',m.alt_text,'provider',m.provider,'sort_order',m.sort_order) from public.catalog_media m where m.product_id=f.id order by m.sort_order limit 1) thumbnail,
   (select min(v.price_minor) from public.catalog_variants v where v.product_id=f.id and v.is_active) price_minor,
   (select max(v.price_minor) from public.catalog_variants v where v.product_id=f.id and v.is_active) max_price_minor,
   (select coalesce(sum(b.quantity),0) from public.catalog_variants v join public.inventory_balances b on b.variant_id=v.id where v.product_id=f.id and v.is_active) stock,
   (select count(*) from public.catalog_variants v where v.product_id=f.id and v.is_active) variant_count,
   (select count(*) from public.catalog_variants v join public.inventory_balances b on b.variant_id=v.id where v.product_id=f.id and v.is_active) configured_variant_count,
   case when p_id is not null then (select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'path',m.path,'alt_text',m.alt_text,'provider',m.provider,'sort_order',m.sort_order,'storage_exists',case when m.provider='supabase' then exists(select 1 from storage.objects o where o.bucket_id='catalog-media' and o.name=m.path) else null end) order by m.sort_order),'[]'::jsonb) from public.catalog_media m where m.product_id=f.id) else '[]'::jsonb end media,
   case when p_id is not null then (select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'revision',v.revision,'sku',v.sku,'name',v.name,'price_minor',v.price_minor,'compare_at_minor',v.compare_at_minor,'is_active',v.is_active,'quantity',b.quantity,'configured',b.variant_id is not null) order by v.sku),'[]'::jsonb) from public.catalog_variants v left join public.inventory_balances b on b.variant_id=v.id where v.product_id=f.id) else '[]'::jsonb end variants
  from filtered f order by case when p_sort='desc' then name end desc,name,id limit 50 offset p_offset
 )
 select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),
 'total',(select count(*) from filtered),
 'counts',(select jsonb_build_object('all',count(*),'draft',count(*) filter(where status='draft'),'published',count(*) filter(where status='published'),'archived',count(*) filter(where status='archived')) from public.catalog_products),
 'categories',(select coalesce(jsonb_agg(to_jsonb(c) order by c.name),'[]'::jsonb) from public.catalog_categories c)) into result;
 return result;
end; $$;
create or replace function public.owner_product_mutation(p_action text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare target uuid; variant uuid; media uuid; source public.catalog_products%rowtype; price integer; compare_price integer; stock integer; media_ids uuid[]; item uuid; i integer; base_order integer; selected_ids uuid[]; category uuid; expected_revision bigint; current_revision bigint; live boolean;
begin
 if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501'; end if;
 case p_action
 when 'save' then
  target:=nullif(p_data->>'id','')::uuid; category:=(p_data->>'category_id')::uuid;
  if not exists(select 1 from public.catalog_categories where id=category and is_active) then raise exception 'Active category required' using errcode='22023'; end if;
  if length(btrim(coalesce(p_data->>'name',''))) not between 1 and 200 or coalesce(p_data->>'slug','') !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(p_data->>'slug')>100 or length(coalesce(p_data->>'description',''))>5000 or length(coalesce(p_data->>'seo_title',''))>120 or length(coalesce(p_data->>'seo_description',''))>320 then raise exception 'Invalid product fields' using errcode='22023'; end if;
  if target is null then
   insert into public.catalog_products(category_id,name,slug,description,seo_title,seo_description,specifications)
    values(category,btrim(p_data->>'name'),p_data->>'slug',p_data->>'description',p_data->>'seo_title',p_data->>'seo_description',coalesce(p_data->'specifications','{}')) returning id into target;
  else
   select status='published',revision into strict live,current_revision from public.catalog_products where id=target for update;
   expected_revision:=nullif(p_data->>'revision','')::bigint;
   if (live or expected_revision is not null) and expected_revision is distinct from current_revision then
    raise exception 'Product changed since it was opened' using errcode='40001';
   end if;
   if live and p_data->>'slug' is distinct from (select slug from public.catalog_products where id=target) then
    raise exception 'Published URL handle cannot change' using errcode='22023';
   end if;
   update public.catalog_products set category_id=category,name=btrim(p_data->>'name'),slug=p_data->>'slug',description=p_data->>'description',seo_title=p_data->>'seo_title',seo_description=p_data->>'seo_description',specifications=coalesce(p_data->'specifications','{}') where id=target;
   if not found then raise exception 'Product not found' using errcode='22023'; end if;
  end if;
 when 'duplicate' then
  select * into strict source from public.catalog_products where id=(p_data->>'id')::uuid;
  insert into public.catalog_products(category_id,name,slug,description,seo_title,seo_description,specifications)
  values(source.category_id,left(source.name,193)||' (copy)',rtrim(left(source.slug,83),'-')||'-copy-'||left(gen_random_uuid()::text,8),source.description,source.seo_title,source.seo_description,source.specifications) returning id into target;
 when 'status' then
  target:=(p_data->>'id')::uuid;
  if p_data->>'status'='published' and exists(select 1 from public.catalog_variants v left join public.inventory_balances b on b.variant_id=v.id where v.product_id=target and v.is_active and b.variant_id is null) then raise exception 'Configure all active variant balances' using errcode='23514'; end if;
  perform public.owner_catalog_action('product_status',p_data);
 when 'bulk_archive' then
  select array_agg(value::uuid) into selected_ids from jsonb_array_elements_text(p_data->'ids');
  if coalesce(cardinality(selected_ids),0) not between 1 and 50 then raise exception 'Invalid selection' using errcode='22023'; end if;
  update public.catalog_products set status='archived',approved_at=null where id=any(selected_ids);
 when 'variant' then
  target:=(p_data->>'product_id')::uuid;
  select status='published' into strict live from public.catalog_products where id=target for update;
  variant:=nullif(p_data->>'id','')::uuid; price:=(p_data->>'price_minor')::integer; compare_price:=nullif(p_data->>'compare_at_minor','')::integer;
  if price is null or price<=0 or (compare_price is not null and compare_price<=price) or coalesce(p_data->>'sku','') !~ '^[A-Z0-9][A-Z0-9_-]{0,63}$' or length(btrim(coalesce(p_data->>'name',''))) not between 1 and 200 then raise exception 'Invalid variant fields' using errcode='22023'; end if;
  if variant is null then
   stock:=(p_data->>'stock')::integer;
   if stock is null or stock not between 0 and 1000000 or p_data->>'verified' is distinct from 'true' then raise exception 'Confirm actual initial stock' using errcode='22023'; end if;
   insert into public.catalog_variants(product_id,sku,name,price_minor,compare_at_minor,is_active) values(target,p_data->>'sku',btrim(p_data->>'name'),price,compare_price,coalesce((p_data->>'is_active')::boolean,true)) returning id into variant;
   perform dwellune_private.initialize_variant_stock(variant);
   if stock>0 then perform public.adjust_catalog_inventory(variant,stock,gen_random_uuid()); end if;
  else
   select revision into strict current_revision from public.catalog_variants where id=variant and product_id=target for update;
   expected_revision:=nullif(p_data->>'revision','')::bigint;
   if (live or expected_revision is not null) and expected_revision is distinct from current_revision then raise exception 'Variant changed since it was opened' using errcode='40001'; end if;
   update public.catalog_variants set sku=p_data->>'sku',name=btrim(p_data->>'name'),price_minor=price,compare_at_minor=compare_price,is_active=coalesce((p_data->>'is_active')::boolean,true) where id=variant and product_id=target;
   if not found then raise exception 'Variant not found' using errcode='22023'; end if;
   if not exists(select 1 from public.inventory_balances where variant_id=variant) then
    stock:=(p_data->>'stock')::integer;
    if stock is null or stock not between 0 and 1000000 or p_data->>'verified' is distinct from 'true' then raise exception 'Confirm actual initial stock' using errcode='22023'; end if;
    perform dwellune_private.initialize_variant_stock(variant);
    if stock>0 then perform public.adjust_catalog_inventory(variant,stock,gen_random_uuid()); end if;
   end if;
  end if;
  if live and (not exists(select 1 from public.catalog_variants v join public.inventory_balances b on b.variant_id=v.id where v.product_id=target and v.is_active)
   or exists(select 1 from public.catalog_variants v left join public.inventory_balances b on b.variant_id=v.id where v.product_id=target and v.is_active and b.variant_id is null)) then raise exception 'Keep an active configured variant on a published product' using errcode='23514'; end if;
 when 'media_alt' then
  target:=(p_data->>'product_id')::uuid; media:=(p_data->>'id')::uuid;
  if length(btrim(coalesce(p_data->>'alt_text',''))) not between 1 and 250 then raise exception 'Alt text required' using errcode='22023'; end if;
  update public.catalog_media set alt_text=btrim(p_data->>'alt_text') where id=media and product_id=target;
  if not found then raise exception 'Media not found' using errcode='22023'; end if;
 when 'reorder' then
  target:=(p_data->>'product_id')::uuid;
  select status='published' into strict live from public.catalog_products where id=target for update;
  select array_agg(value::uuid order by ordinality) into media_ids from jsonb_array_elements_text(p_data->'ids') with ordinality;
  if coalesce(cardinality(media_ids),0) not between 1 and 100 or cardinality(media_ids)<>(select count(distinct x) from unnest(media_ids) x) or cardinality(media_ids)<>(select count(*) from public.catalog_media where product_id=target) or exists(select 1 from unnest(media_ids) x where not exists(select 1 from public.catalog_media where id=x and product_id=target)) then raise exception 'Invalid media ordering' using errcode='22023'; end if;
  if live and p_data->'expected_ids' is distinct from (select jsonb_agg(id order by sort_order) from public.catalog_media where product_id=target) then raise exception 'Gallery changed since it was opened' using errcode='40001'; end if;
  select coalesce(max(sort_order),0)+cardinality(media_ids)+1 into base_order from public.catalog_media where product_id=target;
  update public.catalog_media set sort_order=sort_order+base_order where product_id=target;
  i:=0; foreach item in array media_ids loop update public.catalog_media set sort_order=i where id=item and product_id=target;i:=i+1;end loop;
 else raise exception 'Unknown product action' using errcode='22023';
 end case;
 return jsonb_build_object('id',target,'revision',(select revision from public.catalog_products where id=target));
end; $$;
create or replace function public.owner_cloudinary_attach(p_product uuid,p_path text,p_alt text,p_asset_id text,p_public_id text,p_version bigint,p_signed_url text default null)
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
  if (select count(*) from public.catalog_media where product_id=p_product)>=100 and not exists(select 1 from public.catalog_media where product_id=p_product and path=p_path) then raise exception 'Gallery limit reached' using errcode='23514'; end if;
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
-- A removal or replacement is atomic in the catalog; storage deletion is retriable.
create function dwellune_private.remove_or_replace_media(p_media uuid,p_replacement uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare target uuid; live boolean; old_image public.catalog_media%rowtype; new_image public.catalog_media%rowtype;
begin
 if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501'; end if;
 select product_id into strict target from public.catalog_media where id=p_media;
 select status='published' into strict live from public.catalog_products where id=target for update;
 select * into strict old_image from public.catalog_media where id=p_media and product_id=target for update;
 if p_replacement is not null then
  if p_replacement=p_media then raise exception 'Replacement must differ' using errcode='22023'; end if;
  select * into strict new_image from public.catalog_media where id=p_replacement and product_id=target for update;
 elsif live and (select count(*) from public.catalog_media where product_id=target)<=1 then
  raise exception 'Keep at least one image on a published product' using errcode='23514';
 end if;
 insert into dwellune_private.product_media_cleanup(path,provider,asset_id,public_id,version)
 values(old_image.path,old_image.provider,old_image.cloudinary_asset_id,old_image.cloudinary_public_id,old_image.cloudinary_version);
 delete from public.catalog_media where id=p_media;
 if p_replacement is not null then
  update public.catalog_media set sort_order=old_image.sort_order where id=p_replacement;
 end if;
 return jsonb_build_object('product_id',target);
end;$$;
revoke all on function dwellune_private.remove_or_replace_media(uuid,uuid) from public,anon,authenticated;
grant execute on function dwellune_private.remove_or_replace_media(uuid,uuid) to authenticated;
create function public.owner_remove_or_replace_media(p_media uuid,p_replacement uuid default null)
returns jsonb language sql security invoker set search_path='' as $$
 select dwellune_private.remove_or_replace_media(p_media,p_replacement)
$$;
revoke all on function public.owner_remove_or_replace_media(uuid,uuid) from public,anon,authenticated;
grant execute on function public.owner_remove_or_replace_media(uuid,uuid) to authenticated;
-- Prevent a cleanup-pending asset from being reattached during a retry.
create function dwellune_private.reject_cleanup_media() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from dwellune_private.product_media_cleanup c where c.path=new.path or (c.asset_id is not null and c.asset_id=new.cloudinary_asset_id)) then raise exception 'Image cleanup pending' using errcode='23514';end if;
 return new;
end;$$;
revoke all on function dwellune_private.reject_cleanup_media() from public,anon,authenticated;
create trigger catalog_media_cleanup_guard before insert or update of path,cloudinary_asset_id on public.catalog_media for each row execute function dwellune_private.reject_cleanup_media();
commit;
