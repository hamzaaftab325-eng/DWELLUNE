begin;

create table public.customer_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (btrim(display_name) <> ''),
  created_at timestamptz not null default now()
);

create table public.customer_addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.customer_profiles (user_id) on delete cascade,
  recipient_name text not null check (btrim(recipient_name) <> ''),
  phone text not null check (btrim(phone) <> ''),
  address_line text not null check (btrim(address_line) <> ''),
  city text not null check (btrim(city) <> ''),
  postal_code text,
  created_at timestamptz not null default now()
);

create index customer_addresses_user_idx on public.customer_addresses (user_id);

create table public.delivery_rules (
  id uuid primary key default gen_random_uuid(),
  city_slug text not null unique check (city_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(city_slug) <= 100),
  city_name text not null check (btrim(city_name) <> ''),
  fee_minor integer not null check (fee_minor >= 0),
  currency text not null default 'PKR' check (currency = 'PKR'),
  is_active boolean not null default true
);

alter table public.customer_profiles enable row level security;
alter table public.customer_addresses enable row level security;
alter table public.delivery_rules enable row level security;

revoke all on public.customer_profiles, public.customer_addresses, public.delivery_rules
  from public, anon, authenticated;

grant select, insert, update, delete on public.customer_profiles, public.customer_addresses to authenticated;
grant select on public.delivery_rules to anon, authenticated;
grant insert, update, delete on public.delivery_rules to authenticated;

create policy customer_profiles_self_manage on public.customer_profiles for all
  to authenticated using (
    user_id = (select auth.uid())
    and coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') <> 'true'
  )
  with check (
    user_id = (select auth.uid())
    and coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') <> 'true'
  );

create policy customer_profiles_owner_read on public.customer_profiles for select
  to authenticated using ((select dwellune_private.is_owner()));

create policy customer_addresses_self_manage on public.customer_addresses for all
  to authenticated using (
    user_id = (select auth.uid())
    and coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') <> 'true'
  )
  with check (
    user_id = (select auth.uid())
    and coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') <> 'true'
  );

create policy customer_addresses_owner_read on public.customer_addresses for select
  to authenticated using ((select dwellune_private.is_owner()));

create policy delivery_rules_public_read on public.delivery_rules for select
  to anon, authenticated using (is_active);

create policy delivery_rules_owner_manage on public.delivery_rules for all
  to authenticated using ((select dwellune_private.is_owner()))
  with check ((select dwellune_private.is_owner()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('catalog-media', 'catalog-media', false, 8388608, array['image/jpeg', 'image/png', 'image/webp']);

-- A private bucket lets the app sign only media authorized by the catalog's publication state.
create policy dwellune_catalog_media_public_read on storage.objects for select
  to anon, authenticated using (
    bucket_id = 'catalog-media'
    and exists (
      select 1 from public.catalog_media as media
      where media.path = storage.objects.name
        and dwellune_private.is_catalog_product_public(media.product_id)
    )
  );

create policy dwellune_catalog_media_owner_read on storage.objects for select
  to authenticated using (
    bucket_id = 'catalog-media' and (select dwellune_private.is_owner())
  );

create policy dwellune_catalog_media_owner_insert on storage.objects for insert
  to authenticated with check (
    bucket_id = 'catalog-media'
    and (select dwellune_private.is_owner())
    and name ~ '^[a-z0-9][a-z0-9_-]{0,79}/[a-z0-9][a-z0-9_-]{0,119}[.](webp|png|jpe?g)$'
  );

create policy dwellune_catalog_media_owner_update on storage.objects for update
  to authenticated using (
    bucket_id = 'catalog-media' and (select dwellune_private.is_owner())
  )
  with check (
    bucket_id = 'catalog-media'
    and (select dwellune_private.is_owner())
    and name ~ '^[a-z0-9][a-z0-9_-]{0,79}/[a-z0-9][a-z0-9_-]{0,119}[.](webp|png|jpe?g)$'
  );

create policy dwellune_catalog_media_owner_delete on storage.objects for delete
  to authenticated using (
    bucket_id = 'catalog-media' and (select dwellune_private.is_owner())
  );

commit;
