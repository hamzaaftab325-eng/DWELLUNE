begin;
create function public.owner_delete_empty_product(p_id uuid,p_confirmation text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare product public.catalog_products%rowtype;
begin
 if not dwellune_private.is_owner() then raise exception 'Owner access required' using errcode='42501'; end if;
 select * into product from public.catalog_products where id=p_id for update;
 if not found or product.status='published' or product.name is distinct from p_confirmation then raise exception 'Invalid deletion confirmation' using errcode='22023'; end if;
 if exists(select 1 from public.catalog_media where product_id=p_id) or exists(select 1 from public.catalog_variants where product_id=p_id) then raise exception 'Archive products with dependencies instead' using errcode='23514'; end if;
 delete from public.catalog_products where id=p_id;
 return jsonb_build_object('id',p_id);
end; $$;
revoke all on function public.owner_delete_empty_product(uuid,text) from public,anon,authenticated;
grant execute on function public.owner_delete_empty_product(uuid,text) to authenticated;
commit;
