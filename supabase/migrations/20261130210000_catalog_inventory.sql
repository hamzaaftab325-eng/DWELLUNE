begin;

create schema dwellune_private;
revoke all on schema dwellune_private from public, anon, authenticated;
grant usage on schema dwellune_private to anon, authenticated;

create table dwellune_private.owner_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade
);

alter table dwellune_private.owner_accounts enable row level security;
revoke all on dwellune_private.owner_accounts from public, anon, authenticated;

-- Owner membership is provisioned by a privileged operator using an approved Auth UUID.
create function dwellune_private.is_owner()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from dwellune_private.owner_accounts as owner
    where owner.user_id = (select auth.uid())
      and coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') <> 'true'
  );
$$;

revoke all on function dwellune_private.is_owner() from public, anon, authenticated;
grant execute on function dwellune_private.is_owner() to authenticated;

create table public.catalog_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 100),
  name text not null check (btrim(name) <> ''),
  is_active boolean not null default true
);

create table public.catalog_products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.catalog_categories (id),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 100),
  name text not null check (btrim(name) <> ''),
  description text,
  seo_title text,
  seo_description text,
  specifications jsonb not null default '{}'::jsonb
    check (jsonb_typeof(specifications) = 'object'
      and not jsonb_path_exists(specifications, '$.* ? (@.type() != "string")')),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  approved_at timestamptz,
  constraint catalog_products_publication_fields check (
    status <> 'published' or (
      approved_at is not null
      and coalesce(btrim(description), '') <> ''
      and coalesce(btrim(seo_title), '') <> ''
      and coalesce(btrim(seo_description), '') <> ''
    )
  )
);

create index catalog_products_category_idx on public.catalog_products (category_id);

create table public.catalog_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.catalog_products (id) on delete cascade,
  sku text not null unique check (sku ~ '^[A-Z0-9][A-Z0-9_-]{0,63}$'),
  name text not null check (btrim(name) <> ''),
  price_minor integer not null check (price_minor > 0),
  currency text not null default 'PKR' check (currency = 'PKR'),
  is_active boolean not null default true
);

create index catalog_variants_product_idx on public.catalog_variants (product_id);

create table public.catalog_media (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.catalog_products (id) on delete cascade,
  path text not null unique
    check (path ~ '^[a-z0-9][a-z0-9_-]{0,79}/[a-z0-9][a-z0-9_-]{0,119}[.](webp|png|jpe?g)$'),
  alt_text text not null check (btrim(alt_text) <> ''),
  sort_order integer not null default 0 check (sort_order >= 0),
  unique (product_id, sort_order)
);

create table public.inventory_balances (
  variant_id uuid primary key references public.catalog_variants (id),
  quantity integer not null default 0 check (quantity >= 0)
);

create table public.inventory_movements (
  id uuid primary key,
  variant_id uuid not null references public.catalog_variants (id),
  delta integer not null check (delta <> 0),
  quantity_after integer not null check (quantity_after >= 0),
  actor_id uuid not null,
  created_at timestamptz not null default now()
);

create index inventory_movements_variant_created_idx
  on public.inventory_movements (variant_id, created_at desc);

-- This private helper returns only whether the catalog entry is ready to show.
create function dwellune_private.is_catalog_product_public(p_product_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.catalog_products as product
    join public.catalog_categories as category on category.id = product.category_id
    where product.id = p_product_id
      and product.status = 'published'
      and product.approved_at is not null
      and category.is_active
      and exists (
        select 1
        from public.catalog_variants as variant
        join public.inventory_balances as inventory on inventory.variant_id = variant.id
        where variant.product_id = product.id and variant.is_active
      )
      and exists (select 1 from public.catalog_media as media where media.product_id = product.id)
  );
$$;

revoke all on function dwellune_private.is_catalog_product_public(uuid) from public, anon, authenticated;
grant execute on function dwellune_private.is_catalog_product_public(uuid) to anon, authenticated;

-- A null boolean means the variant is not ready for the public catalog.
create function dwellune_private.is_catalog_variant_in_stock(p_variant_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select inventory.quantity > 0
  from public.inventory_balances as inventory
  join public.catalog_variants as variant on variant.id = inventory.variant_id
  where inventory.variant_id = p_variant_id
    and variant.is_active
    and dwellune_private.is_catalog_product_public(variant.product_id);
$$;

revoke all on function dwellune_private.is_catalog_variant_in_stock(uuid) from public, anon, authenticated;
grant execute on function dwellune_private.is_catalog_variant_in_stock(uuid) to anon, authenticated;

alter table public.catalog_categories enable row level security;
alter table public.catalog_products enable row level security;
alter table public.catalog_variants enable row level security;
alter table public.catalog_media enable row level security;
alter table public.inventory_balances enable row level security;
alter table public.inventory_movements enable row level security;

revoke all on public.catalog_categories, public.catalog_products, public.catalog_variants,
  public.catalog_media, public.inventory_balances, public.inventory_movements
  from public, anon, authenticated;

grant select on public.catalog_categories, public.catalog_products, public.catalog_variants,
  public.catalog_media to anon, authenticated;
grant insert, update, delete on public.catalog_categories, public.catalog_products,
  public.catalog_variants, public.catalog_media to authenticated;
grant select on public.inventory_balances, public.inventory_movements to authenticated;

create policy catalog_categories_public_read on public.catalog_categories for select
  to anon, authenticated using (is_active);
create policy catalog_categories_owner_manage on public.catalog_categories for all
  to authenticated using ((select dwellune_private.is_owner()))
  with check ((select dwellune_private.is_owner()));

create policy catalog_products_public_read on public.catalog_products for select
  to anon, authenticated using (dwellune_private.is_catalog_product_public(id));
create policy catalog_products_owner_manage on public.catalog_products for all
  to authenticated using ((select dwellune_private.is_owner()))
  with check ((select dwellune_private.is_owner()));

create policy catalog_variants_public_read on public.catalog_variants for select
  to anon, authenticated using (dwellune_private.is_catalog_variant_in_stock(id) is not null);
create policy catalog_variants_owner_manage on public.catalog_variants for all
  to authenticated using ((select dwellune_private.is_owner()))
  with check ((select dwellune_private.is_owner()));

create policy catalog_media_public_read on public.catalog_media for select
  to anon, authenticated using (dwellune_private.is_catalog_product_public(product_id));
create policy catalog_media_owner_manage on public.catalog_media for all
  to authenticated using ((select dwellune_private.is_owner()))
  with check ((select dwellune_private.is_owner()));

create policy inventory_balances_owner_read on public.inventory_balances for select
  to authenticated using ((select dwellune_private.is_owner()));
create policy inventory_movements_owner_read on public.inventory_movements for select
  to authenticated using ((select dwellune_private.is_owner()));

create function public.get_catalog_product(p_slug text)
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
        jsonb_build_object('path', media.path, 'alt_text', media.alt_text, 'sort_order', media.sort_order)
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

-- Lock the variant balance so any accepted adjustment preserves the ledger and stock together.
create function dwellune_private.adjust_inventory(p_variant_id uuid, p_delta integer, p_movement_id uuid)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  balance integer;
  next_balance bigint;
  movement public.inventory_movements%rowtype;
begin
  if not dwellune_private.is_owner() then
    raise exception 'Owner access required' using errcode = '42501';
  end if;

  if p_variant_id is null or p_delta is null or p_delta = 0 or p_movement_id is null then
    raise exception 'Variant, nonzero adjustment and movement ID required' using errcode = '22023';
  end if;

  insert into public.inventory_balances (variant_id) values (p_variant_id)
  on conflict (variant_id) do nothing;

  select quantity into strict balance from public.inventory_balances
  where variant_id = p_variant_id for update;

  select * into movement from public.inventory_movements where id = p_movement_id;
  if found then
    if movement.variant_id <> p_variant_id or movement.delta <> p_delta or movement.actor_id <> actor then
      raise exception 'Movement ID already belongs to a different adjustment' using errcode = '23505';
    end if;
    return movement.quantity_after;
  end if;

  next_balance := balance::bigint + p_delta;
  if next_balance < 0 or next_balance > 2147483647 then
    raise exception 'Adjustment would put available stock out of range' using errcode = '23514';
  end if;

  -- A reused ID on another variant also fails through the movement primary key.
  insert into public.inventory_movements (id, variant_id, delta, quantity_after, actor_id)
  values (p_movement_id, p_variant_id, p_delta, next_balance::integer, actor);

  update public.inventory_balances set quantity = next_balance::integer where variant_id = p_variant_id;
  return next_balance::integer;
end;
$$;

revoke all on function dwellune_private.adjust_inventory(uuid, integer, uuid) from public, anon, authenticated;
grant execute on function dwellune_private.adjust_inventory(uuid, integer, uuid) to authenticated;

create function public.adjust_catalog_inventory(p_variant_id uuid, p_delta integer, p_movement_id uuid)
returns integer
language sql volatile security invoker set search_path = ''
as $$
  select dwellune_private.adjust_inventory(p_variant_id, p_delta, p_movement_id);
$$;

revoke all on function public.adjust_catalog_inventory(uuid, integer, uuid) from public, anon, authenticated;
grant execute on function public.adjust_catalog_inventory(uuid, integer, uuid) to authenticated;

commit;
