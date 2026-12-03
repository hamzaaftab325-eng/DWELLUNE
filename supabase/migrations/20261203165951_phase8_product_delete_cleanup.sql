begin;
-- The cleanup queue persists independently of deleted catalog rows.
create table dwellune_private.product_media_cleanup (
 id uuid primary key default gen_random_uuid(),
 path text not null unique,
 provider text not null check(provider in ('cloudinary','supabase')),
 asset_id text,
 public_id text,
 version bigint,
 created_at timestamptz not null default now(),
 check(path ~ '^[a-z0-9][a-z0-9_-]{0,79}/[a-z0-9][a-z0-9_-]{0,119}[.](webp|png|jpe?g)$'),
 check((provider='supabase' and asset_id is null and public_id is null and version is null) or
       (provider='cloudinary' and asset_id ~ '^[a-f0-9]{32}$' and public_id='dwellune/products/'||regexp_replace(path,'[.]webp$','') and version>0))
);
alter table dwellune_private.product_media_cleanup enable row level security;
revoke all on dwellune_private.product_media_cleanup from public,anon,authenticated;

create function dwellune_private.delete_unused_product(p_id uuid,p_confirmation text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare product public.catalog_products%rowtype;
begin
 if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501'; end if;
 select * into product from public.catalog_products where id=p_id for update;
 if not found or product.status='published' or product.name is distinct from p_confirmation then
   raise exception 'Unpublish and confirm product name before deletion' using errcode='22023';
 end if;
 perform 1 from public.catalog_variants where product_id=p_id order by id for update;
 perform 1 from public.inventory_balances b join public.catalog_variants v on v.id=b.variant_id where v.product_id=p_id order by b.variant_id for update of b;
 if exists(select 1 from public.inventory_balances b join public.catalog_variants v on v.id=b.variant_id where v.product_id=p_id and b.quantity<>0)
 or exists(select 1 from public.inventory_movements m join public.catalog_variants v on v.id=m.variant_id where v.product_id=p_id)
 or exists(select 1 from public.order_items o join public.catalog_variants v on v.id=o.variant_id where v.product_id=p_id)
 then raise exception 'Archive products with inventory or sales history' using errcode='23514'; end if;
 insert into dwellune_private.product_media_cleanup(path,provider,asset_id,public_id,version)
 select path,provider,cloudinary_asset_id,cloudinary_public_id,cloudinary_version from public.catalog_media where product_id=p_id;
 delete from public.inventory_balances b using public.catalog_variants v where v.id=b.variant_id and v.product_id=p_id;
 delete from public.catalog_products where id=p_id;
 return jsonb_build_object('id',p_id);
end; $$;
revoke all on function dwellune_private.delete_unused_product(uuid,text) from public,anon,authenticated;
grant execute on function dwellune_private.delete_unused_product(uuid,text) to authenticated;
create function public.owner_delete_product(p_id uuid,p_confirmation text) returns jsonb language sql security invoker set search_path='' as $$
 select dwellune_private.delete_unused_product(p_id,p_confirmation)
$$;
revoke all on function public.owner_delete_product(uuid,text) from public,anon,authenticated;
grant execute on function public.owner_delete_product(uuid,text) to authenticated;

create function dwellune_private.product_cleanup_batch(p_done uuid[] default '{}'::uuid[])
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501'; end if;
 if coalesce(cardinality(p_done),0)>3 then raise exception 'Invalid cleanup batch' using errcode='22023'; end if;
 delete from dwellune_private.product_media_cleanup where id=any(p_done);
 return jsonb_build_object('pending',(select count(*) from dwellune_private.product_media_cleanup),
 'items',(select coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) from (select id,path,provider,asset_id,public_id,version from dwellune_private.product_media_cleanup c
 where not exists(select 1 from public.catalog_media m where m.path=c.path or (c.asset_id is not null and m.cloudinary_asset_id=c.asset_id))
 order by created_at,id limit 3) q));
end; $$;
revoke all on function dwellune_private.product_cleanup_batch(uuid[]) from public,anon,authenticated;
grant execute on function dwellune_private.product_cleanup_batch(uuid[]) to authenticated;
create function public.owner_product_cleanup(p_done uuid[] default '{}'::uuid[]) returns jsonb language sql security invoker set search_path='' as $$
 select dwellune_private.product_cleanup_batch(p_done)
$$;
revoke all on function public.owner_product_cleanup(uuid[]) from public,anon,authenticated;
grant execute on function public.owner_product_cleanup(uuid[]) to authenticated;
commit;
