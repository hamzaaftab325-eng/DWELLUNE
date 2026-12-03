begin;
-- Phase 8: owner-only product studio. Preserve existing catalog RLS and public RPCs.
alter table public.catalog_variants add column compare_at_minor integer
  check(compare_at_minor is null or compare_at_minor > price_minor);

create function public.owner_product_studio(p_query text default '',p_filter text default 'all',p_sort text default 'default',p_offset integer default 0,p_id uuid default null)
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
   case when p_id is not null then (select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'sku',v.sku,'name',v.name,'price_minor',v.price_minor,'compare_at_minor',v.compare_at_minor,'is_active',v.is_active,'quantity',b.quantity,'configured',b.variant_id is not null) order by v.sku),'[]'::jsonb) from public.catalog_variants v left join public.inventory_balances b on b.variant_id=v.id where v.product_id=f.id) else '[]'::jsonb end variants
  from filtered f order by case when p_sort='desc' then name end desc,name,id limit 50 offset p_offset
 )
 select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),
 'total',(select count(*) from filtered),
 'counts',(select jsonb_build_object('all',count(*),'draft',count(*) filter(where status='draft'),'published',count(*) filter(where status='published'),'archived',count(*) filter(where status='archived')) from public.catalog_products),
 'categories',(select coalesce(jsonb_agg(to_jsonb(c) order by c.name),'[]'::jsonb) from public.catalog_categories c)) into result;
 return result;
end; $$;
revoke all on function public.owner_product_studio(text,text,text,integer,uuid) from public,anon,authenticated;
grant execute on function public.owner_product_studio(text,text,text,integer,uuid) to authenticated;

-- Explicit zero balance initialization is owner-only and never changes existing stock.
create function dwellune_private.initialize_variant_stock(p_variant uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501'; end if;
 insert into public.inventory_balances(variant_id,quantity) values(p_variant,0) on conflict(variant_id) do nothing;
end; $$;
revoke all on function dwellune_private.initialize_variant_stock(uuid) from public,anon,authenticated;
grant execute on function dwellune_private.initialize_variant_stock(uuid) to authenticated;

create function public.owner_product_mutation(p_action text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare target uuid; variant uuid; media uuid; source public.catalog_products%rowtype; price integer; compare_price integer; stock integer; media_ids uuid[]; item uuid; i integer; base_order integer; selected_ids uuid[]; category uuid;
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
   -- Published products require explicit unpublication before editing facts.
   update public.catalog_products set category_id=category,name=btrim(p_data->>'name'),slug=p_data->>'slug',description=p_data->>'description',seo_title=p_data->>'seo_title',seo_description=p_data->>'seo_description',specifications=coalesce(p_data->'specifications','{}') where id=target and status<>'published';
   if not found then raise exception 'Unpublish before editing product' using errcode='22023'; end if;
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
  perform id from public.catalog_products where id=target and status<>'published' for update;
  if not found then raise exception 'Unpublish before editing variants' using errcode='22023'; end if;
  variant:=nullif(p_data->>'id','')::uuid; price:=(p_data->>'price_minor')::integer; compare_price:=nullif(p_data->>'compare_at_minor','')::integer;
  if price is null or price<=0 or (compare_price is not null and compare_price<=price) or coalesce(p_data->>'sku','') !~ '^[A-Z0-9][A-Z0-9_-]{0,63}$' or length(btrim(coalesce(p_data->>'name',''))) not between 1 and 200 then raise exception 'Invalid variant fields' using errcode='22023'; end if;
  if variant is null then
   stock:=(p_data->>'stock')::integer;
   if stock is null or stock not between 0 and 1000000 or p_data->>'verified' is distinct from 'true' then raise exception 'Confirm actual initial stock' using errcode='22023'; end if;
   insert into public.catalog_variants(product_id,sku,name,price_minor,compare_at_minor,is_active) values(target,p_data->>'sku',btrim(p_data->>'name'),price,compare_price,coalesce((p_data->>'is_active')::boolean,true)) returning id into variant;
   perform dwellune_private.initialize_variant_stock(variant);
   if stock>0 then perform public.adjust_catalog_inventory(variant,stock,gen_random_uuid()); end if;
  else
   update public.catalog_variants set sku=p_data->>'sku',name=btrim(p_data->>'name'),price_minor=price,compare_at_minor=compare_price,is_active=coalesce((p_data->>'is_active')::boolean,true) where id=variant and product_id=target;
   if not found then raise exception 'Variant not found' using errcode='22023'; end if;
   if not exists(select 1 from public.inventory_balances where variant_id=variant) then
    stock:=(p_data->>'stock')::integer;
    if stock is null or stock not between 0 and 1000000 or p_data->>'verified' is distinct from 'true' then raise exception 'Confirm actual initial stock' using errcode='22023'; end if;
    perform dwellune_private.initialize_variant_stock(variant);
    if stock>0 then perform public.adjust_catalog_inventory(variant,stock,gen_random_uuid()); end if;
   end if;
  end if;
 when 'media_alt' then
  target:=(p_data->>'product_id')::uuid; media:=(p_data->>'id')::uuid;
  if length(btrim(coalesce(p_data->>'alt_text',''))) not between 1 and 250 then raise exception 'Alt text required' using errcode='22023'; end if;
  update public.catalog_media set alt_text=btrim(p_data->>'alt_text') where id=media and product_id=target;
  if not found then raise exception 'Media not found' using errcode='22023'; end if;
 when 'reorder' then
  target:=(p_data->>'product_id')::uuid;
  perform id from public.catalog_products where id=target and status<>'published' for update;
  if not found then raise exception 'Unpublish before changing media' using errcode='22023'; end if;
  select array_agg(value::uuid order by ordinality) into media_ids from jsonb_array_elements_text(p_data->'ids') with ordinality;
  if coalesce(cardinality(media_ids),0) not between 1 and 100 or cardinality(media_ids)<>(select count(distinct x) from unnest(media_ids) x) or cardinality(media_ids)<>(select count(*) from public.catalog_media where product_id=target) or exists(select 1 from unnest(media_ids) x where not exists(select 1 from public.catalog_media where id=x and product_id=target)) then raise exception 'Invalid media ordering' using errcode='22023'; end if;
  select coalesce(max(sort_order),0)+cardinality(media_ids)+1 into base_order from public.catalog_media where product_id=target;
  update public.catalog_media set sort_order=sort_order+base_order where product_id=target;
  i:=0; foreach item in array media_ids loop update public.catalog_media set sort_order=i where id=item and product_id=target;i:=i+1;end loop;
 else raise exception 'Unknown product action' using errcode='22023';
 end case;
 return jsonb_build_object('id',target);
end; $$;
revoke all on function public.owner_product_mutation(text,jsonb) from public,anon,authenticated;
grant execute on function public.owner_product_mutation(text,jsonb) to authenticated;
-- Compare-at prices are optional verified reference prices, never checkout prices.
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
          'compare_at_minor', variant.compare_at_minor,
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
commit;
