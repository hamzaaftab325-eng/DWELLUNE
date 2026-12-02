begin;

create function public.list_owner_orders()
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
begin
  if not dwellune_private.is_owner() then
    raise exception 'Owner access required' using errcode = '42501';
  end if;

  return (
    select coalesce(jsonb_agg(
      jsonb_build_object(
        'reference', recent.order_reference,
        'created_at', recent.created_at,
        'order_status', recent.order_status,
        'payment_status', recent.payment_status,
        'total_minor', recent.total_minor,
        'recipient_name', recent.recipient_name,
        'phone', recent.phone,
        'address_line', recent.address_line,
        'city_name', recent.city_name,
        'postal_code', recent.postal_code
      ) order by recent.created_at desc, recent.id desc
    ), '[]'::jsonb)
    from (
      select id, order_reference, created_at, order_status, payment_status, total_minor,
        recipient_name, phone, address_line, city_name, postal_code
      from public.orders
      order by created_at desc, id desc
      limit 20
    ) as recent
  );
end;
$$;

revoke all on function public.list_owner_orders() from public, anon, authenticated;
grant execute on function public.list_owner_orders() to authenticated;

commit;
