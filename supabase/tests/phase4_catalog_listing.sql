-- Run against a disposable Supabase database after applying the catalog migrations.
begin;

create temp table phase4_verification (id integer);
create function pg_temp.assert_true(p_condition boolean, p_message text) returns void
language plpgsql as $$
begin
  if p_condition is distinct from true then raise exception 'Verification failed: %', p_message; end if;
end;
$$;
create function pg_temp.assert_invalid_options() returns void
language plpgsql as $$
begin
  perform public.list_catalog_products(null, 'untrusted', false, 1);
  raise exception 'Invalid sort unexpectedly accepted';
exception when sqlstate '22023' then return;
end;
$$;

insert into public.catalog_categories (slug, name, is_active) values
  ('table-lamps', 'Table lamps', true), ('review-hidden', 'Hidden category', false);

insert into public.catalog_products (category_id, slug, name, description, seo_title, seo_description, status, approved_at)
select c.id, 'review-public-' || i, 'Public ' || i, 'Sample copy', 'SEO title', 'SEO description', 'published',
  '2026-11-01 00:00+00'::timestamptz + i * interval '1 day'
from generate_series(1,13) i cross join public.catalog_categories c
where c.slug = 'table-lamps';

insert into public.catalog_products (category_id, slug, name, description, seo_title, seo_description, status, approved_at)
select c.id, x.slug, x.slug, 'Sample copy', 'SEO title', 'SEO description', x.status, now()
from (values
  ('lighting', 'review-draft', 'draft'),
  ('lighting', 'review-archived', 'archived'),
  ('review-hidden', 'review-inactive', 'published'),
  ('lighting', 'review-no-media', 'published')
) as x(category,slug,status) join public.catalog_categories c on c.slug=x.category;

insert into public.catalog_variants (product_id, sku, name, price_minor)
select p.id, upper(p.slug), 'Default option', case when p.slug='review-public-13' then 300 else 1000 end
from public.catalog_products p where p.slug like 'review-%';

insert into public.catalog_variants (product_id, sku, name, price_minor, is_active)
select p.id, x.sku, x.sku, x.price, x.is_active
from public.catalog_products p cross join (values
  ('TEST-SOLD-OUT-LOWER',100,true),
  ('TEST-AVAILABLE-HIGHER',500,true),
  ('TEST-DISABLED-LOWER',50,false),
  ('TEST-NO-BALANCE',70,true)
) x(sku,price,is_active) where p.slug='review-public-13';

insert into public.inventory_balances (variant_id, quantity)
select v.id, case when v.sku in ('TEST-SOLD-OUT-LOWER','REVIEW-PUBLIC-12') then 0 else 1 end
from public.catalog_variants v
join public.catalog_products p on p.id = v.product_id
where p.slug like 'review-%' and v.sku <> 'TEST-NO-BALANCE';

insert into public.catalog_media (product_id,path,alt_text)
select p.id, p.slug || '/front.webp', 'Fixture photo'
from public.catalog_products p where p.slug like 'review-%' and p.slug <> 'review-no-media';

insert into storage.objects(bucket_id,name)
select 'catalog-media', path from public.catalog_media where path like 'review-%';
insert into storage.objects(bucket_id,name) values ('catalog-media','verify-unlinked/hidden.webp');

insert into auth.users (id, email) values ('aaaabbbb-1111-4000-8888-222222222222', 'owner@example.invalid');
insert into dwellune_private.owner_accounts (user_id) values ('aaaabbbb-1111-4000-8888-222222222222');

set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{"role":"anon"}', true);

select pg_temp.assert_true(
  public.list_catalog_products() ->> 'total' = '13'
  and jsonb_array_length(public.list_catalog_products() -> 'products') = 12
  and public.list_catalog_products() #>> '{products,0,slug}' = 'review-public-13',
  'all-products listing contains only approved records and starts with newest');
select pg_temp.assert_true(
  public.list_catalog_products('lighting', 'newest',false,2) #>> '{products,0,slug}' = 'review-public-1'
  and jsonb_array_length(public.list_catalog_products('lighting','newest',false,3)->'products') = 0,
  'legacy Lighting alias paginates unchanged total and has an empty out-of-range page');
select pg_temp.assert_true(
  public.list_catalog_products('lighting','price-asc',false,1) #>> '{products,0,price_minor}' = '300'
  and public.list_catalog_products('lighting','price-asc',false,1) #>> '{products,0,has_price_range}' = 'true'
  and public.list_catalog_products('lighting','price-asc',false,1) #>> '{products,0,in_stock}' = 'true',
  'lowest available price excludes sold-out, disabled and uninitialized cheaper variants');
select pg_temp.assert_true(
  public.list_catalog_products('lighting','price-desc',false,1) #>> '{products,0,price_minor}' = '1000'
  and public.list_catalog_products('lighting','price-desc',false,1) #>> '{products,0,has_price_range}' = 'false',
  'descending order honors fixed-price products');
select pg_temp.assert_true(
  public.list_catalog_products('lighting','newest',true,1) ->> 'total' = '12'
  and public.list_catalog_products('lighting','newest',true,1) #>> '{products,1,slug}' = 'review-public-11',
  'availability filter excludes sold-out products');
select pg_temp.assert_true(
  public.list_catalog_products('lighting','newest',false,1) #>> '{products,1,in_stock}' = 'false',
  'sold-out listing stays visible without availability filter');
select pg_temp.assert_true(
  public.list_catalog_products('review-hidden') is null and public.list_catalog_products('totally-missing') is null
  and public.list_catalog_products('indoor-plants') ->> 'total' = '0',
  'inactive and unknown categories stay hidden and active empty collection stays visible');
select pg_temp.assert_true(
  jsonb_array_length(public.list_catalog_sitemap_products()) = 13
  and jsonb_array_length(public.list_catalog_sitemap_products('review-public-8')) = 1
  and public.list_catalog_sitemap_products() #>> '{0,image_path}' = 'review-public-1/front.webp',
  'sitemap provides published cover paths in stable cursor order');
select pg_temp.assert_true(
  (select count(*) from storage.objects where bucket_id = 'catalog-media') = 13,
  'anonymous storage RLS exposes only published linked objects');
select pg_temp.assert_true(
  not (public.list_catalog_products()#>'{products,0}') ? 'quantity',
  'listing never exposes exact inventory');
select pg_temp.assert_invalid_options();
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaabbbb-1111-4000-8888-222222222222', true);
select set_config('request.jwt.claims', '{"role":"authenticated","is_anonymous":false}', true);
select pg_temp.assert_true(
  dwellune_private.is_owner()
  and exists(select from public.catalog_products where slug='review-draft')
  and public.list_catalog_products()->>'total' = '13'
  and jsonb_array_length(public.list_catalog_sitemap_products()) = 13,
  'owner-managed drafts remain excluded from both public RPCs');
rollback;
