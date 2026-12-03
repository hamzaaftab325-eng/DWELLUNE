begin;
-- Keep the platform RLS event trigger in place; remove only unnecessary API execution grants.
do $$
begin
  if exists (select 1 from pg_proc where oid=to_regprocedure('public.rls_auto_enable()') and prorettype='event_trigger'::regtype) then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end; $$;
-- Retain explicit deny-by-default RLS for the owner membership and proxy key tables.
-- Consolidate only overlapping SELECT policies. Writes retain the existing predicates.

drop policy catalog_categories_owner_manage on public.catalog_categories;
drop policy catalog_categories_public_read on public.catalog_categories;
create policy catalog_categories_guest_read on public.catalog_categories for select to anon using (is_active);
create policy catalog_categories_signed_in_read on public.catalog_categories for select to authenticated using ((select dwellune_private.is_owner()) or (is_active));
create policy catalog_categories_owner_insert on public.catalog_categories for insert to authenticated with check ((select dwellune_private.is_owner()));
create policy catalog_categories_owner_update on public.catalog_categories for update to authenticated using ((select dwellune_private.is_owner())) with check ((select dwellune_private.is_owner()));
create policy catalog_categories_owner_delete on public.catalog_categories for delete to authenticated using ((select dwellune_private.is_owner()));

drop policy catalog_media_owner_manage on public.catalog_media;
drop policy catalog_media_public_read on public.catalog_media;
create policy catalog_media_guest_read on public.catalog_media for select to anon using (dwellune_private.is_catalog_product_public(product_id));
create policy catalog_media_signed_in_read on public.catalog_media for select to authenticated using ((select dwellune_private.is_owner()) or (dwellune_private.is_catalog_product_public(product_id)));
create policy catalog_media_owner_insert on public.catalog_media for insert to authenticated with check ((select dwellune_private.is_owner()));
create policy catalog_media_owner_update on public.catalog_media for update to authenticated using ((select dwellune_private.is_owner())) with check ((select dwellune_private.is_owner()));
create policy catalog_media_owner_delete on public.catalog_media for delete to authenticated using ((select dwellune_private.is_owner()));

drop policy catalog_products_owner_manage on public.catalog_products;
drop policy catalog_products_public_read on public.catalog_products;
create policy catalog_products_guest_read on public.catalog_products for select to anon using (dwellune_private.is_catalog_product_public(id));
create policy catalog_products_signed_in_read on public.catalog_products for select to authenticated using ((select dwellune_private.is_owner()) or (dwellune_private.is_catalog_product_public(id)));
create policy catalog_products_owner_insert on public.catalog_products for insert to authenticated with check ((select dwellune_private.is_owner()));
create policy catalog_products_owner_update on public.catalog_products for update to authenticated using ((select dwellune_private.is_owner())) with check ((select dwellune_private.is_owner()));
create policy catalog_products_owner_delete on public.catalog_products for delete to authenticated using ((select dwellune_private.is_owner()));

drop policy catalog_variants_owner_manage on public.catalog_variants;
drop policy catalog_variants_public_read on public.catalog_variants;
create policy catalog_variants_guest_read on public.catalog_variants for select to anon using (dwellune_private.is_catalog_variant_in_stock(id) is not null);
create policy catalog_variants_signed_in_read on public.catalog_variants for select to authenticated using ((select dwellune_private.is_owner()) or (dwellune_private.is_catalog_variant_in_stock(id) is not null));
create policy catalog_variants_owner_insert on public.catalog_variants for insert to authenticated with check ((select dwellune_private.is_owner()));
create policy catalog_variants_owner_update on public.catalog_variants for update to authenticated using ((select dwellune_private.is_owner())) with check ((select dwellune_private.is_owner()));
create policy catalog_variants_owner_delete on public.catalog_variants for delete to authenticated using ((select dwellune_private.is_owner()));

drop policy delivery_rules_owner_manage on public.delivery_rules;
drop policy delivery_rules_public_read on public.delivery_rules;
create policy delivery_rules_guest_read on public.delivery_rules for select to anon using (is_active);
create policy delivery_rules_signed_in_read on public.delivery_rules for select to authenticated using ((select dwellune_private.is_owner()) or (is_active));
create policy delivery_rules_owner_insert on public.delivery_rules for insert to authenticated with check ((select dwellune_private.is_owner()));
create policy delivery_rules_owner_update on public.delivery_rules for update to authenticated using ((select dwellune_private.is_owner())) with check ((select dwellune_private.is_owner()));
create policy delivery_rules_owner_delete on public.delivery_rules for delete to authenticated using ((select dwellune_private.is_owner()));

drop policy customer_addresses_owner_read on public.customer_addresses;
drop policy customer_addresses_self_manage on public.customer_addresses;
create policy customer_addresses_authorized_read on public.customer_addresses for select to authenticated using ((select dwellune_private.is_owner()) or (user_id = (select auth.uid()) and coalesce((select auth.jwt())->>'is_anonymous','false') <> 'true'));
create policy customer_addresses_self_insert on public.customer_addresses for insert to authenticated with check ((user_id = (select auth.uid()) and coalesce((select auth.jwt())->>'is_anonymous','false') <> 'true'));
create policy customer_addresses_self_update on public.customer_addresses for update to authenticated using ((user_id = (select auth.uid()) and coalesce((select auth.jwt())->>'is_anonymous','false') <> 'true')) with check ((user_id = (select auth.uid()) and coalesce((select auth.jwt())->>'is_anonymous','false') <> 'true'));
create policy customer_addresses_self_delete on public.customer_addresses for delete to authenticated using ((user_id = (select auth.uid()) and coalesce((select auth.jwt())->>'is_anonymous','false') <> 'true'));

drop policy customer_profiles_owner_read on public.customer_profiles;
drop policy customer_profiles_self_manage on public.customer_profiles;
create policy customer_profiles_authorized_read on public.customer_profiles for select to authenticated using ((select dwellune_private.is_owner()) or (user_id = (select auth.uid()) and coalesce((select auth.jwt())->>'is_anonymous','false') <> 'true'));
create policy customer_profiles_self_insert on public.customer_profiles for insert to authenticated with check ((user_id = (select auth.uid()) and coalesce((select auth.jwt())->>'is_anonymous','false') <> 'true'));
create policy customer_profiles_self_update on public.customer_profiles for update to authenticated using ((user_id = (select auth.uid()) and coalesce((select auth.jwt())->>'is_anonymous','false') <> 'true')) with check ((user_id = (select auth.uid()) and coalesce((select auth.jwt())->>'is_anonymous','false') <> 'true'));
create policy customer_profiles_self_delete on public.customer_profiles for delete to authenticated using ((user_id = (select auth.uid()) and coalesce((select auth.jwt())->>'is_anonymous','false') <> 'true'));
-- Cover the order-item variant foreign key, without dropping useful indexes on a young store.
create index if not exists order_items_variant_id_idx on public.order_items(variant_id);
commit;
