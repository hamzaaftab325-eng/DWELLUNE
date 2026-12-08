-- Public catalog projection only. Keep the canonical product publication predicate.
-- The private helper does not expose stock quantities, drafts, costs or customer records.
begin;
create function dwellune_private.list_public_catalog(
  p_category_slug text default null,
  p_sort text default 'newest',
  p_in_stock boolean default false,
  p_page integer default 1
)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  category_summary jsonb;
  listing jsonb;
begin
  if p_category_slug is not null and (
    length(p_category_slug) > 100 or p_category_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  ) then
    return null;
  end if;

  if p_sort is null or p_sort not in ('newest', 'price-asc', 'price-desc')
    or p_in_stock is null or p_page is null or p_page not between 1 and 1000
  then
    raise exception 'Invalid catalog listing options' using errcode = '22023';
  end if;

  if p_category_slug is not null then
    select jsonb_build_object('slug', p_category_slug, 'name',
      case when p_category_slug = 'lighting' and category.slug = 'table-lamps'
        then 'Lighting' else category.name end
    )
    into category_summary
    from public.catalog_categories as category
    where category.is_active and (
      category.slug = p_category_slug
      or (p_category_slug = 'lighting' and category.slug = 'table-lamps')
    )
    order by (category.slug = p_category_slug) desc
    limit 1;

    if not found then return null; end if;
  end if;

  with products as materialized (
    select product.id, product.slug, product.name, product.approved_at,
      jsonb_build_object(
        'slug', case when category.slug = 'table-lamps' then 'lighting' else category.slug end,
        'name', case when category.slug = 'table-lamps' then 'Lighting' else category.name end
      ) as category,
      variants.price_minor, variants.max_price_minor > variants.price_minor as has_price_range, variants.in_stock
    from public.catalog_products as product
    join public.catalog_categories as category on category.id = product.category_id
    cross join lateral (
      select
        coalesce(min(variant.price_minor) filter (where stock.in_stock), min(variant.price_minor)) as price_minor,
        coalesce(max(variant.price_minor) filter (where stock.in_stock), max(variant.price_minor)) as max_price_minor,
        bool_or(stock.in_stock) as in_stock
      from public.catalog_variants as variant
      join public.inventory_balances as balance on balance.variant_id = variant.id
      cross join lateral (select balance.quantity > 0 as in_stock) as stock
      where variant.product_id = product.id and variant.is_active
    ) as variants
    where dwellune_private.is_catalog_product_public(product.id)
      and (p_category_slug is null or category.slug = p_category_slug
        or (p_category_slug = 'lighting' and category.slug = 'table-lamps'))
      and (not p_in_stock or variants.in_stock)
  ), page as (
    select *, row_number() over (
      order by case when p_sort = 'price-asc' then price_minor end asc,
        case when p_sort = 'price-desc' then price_minor end desc,
        approved_at desc, slug asc
    ) as position
    from products
    order by position
    offset ((p_page - 1) * 12)
    limit 12
  )
  select jsonb_build_object(
    'category', category_summary,
    'total', (select count(*) from products),
    'products', coalesce(jsonb_agg(jsonb_build_object(
      'slug', page.slug, 'name', page.name, 'category', page.category,
      'price_minor', page.price_minor, 'has_price_range', page.has_price_range,
      'in_stock', page.in_stock, 'media', cover.media
    ) order by page.position), '[]'::jsonb)
  )
  into listing
  from page
  cross join lateral (
    select jsonb_build_object(
      'path', media.path, 'alt_text', media.alt_text, 'sort_order', media.sort_order
    ) as media
    from public.catalog_media as media
    where media.product_id = page.id
    order by media.sort_order
    limit 1
  ) as cover;

  return listing;
end;
$$;


revoke all on function dwellune_private.list_public_catalog(text,text,boolean,integer) from public,anon,authenticated;
grant execute on function dwellune_private.list_public_catalog(text,text,boolean,integer) to anon,authenticated;
create or replace function public.list_catalog_products(
 p_category_slug text default null,p_sort text default 'newest',p_in_stock boolean default false,p_page integer default 1
) returns jsonb language sql stable security invoker set search_path='' as $$
 select dwellune_private.list_public_catalog(p_category_slug,p_sort,p_in_stock,p_page)
$$;
commit;
