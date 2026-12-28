alter table public.orders drop constraint if exists orders_payment_status_check;
alter table public.orders add constraint orders_payment_status_check
  check (payment_status in ('awaiting', 'review', 'paid', 'refunded', 'rejected'));

update public.orders
set payment_status = 'rejected'
where status = 'cancelled' and payment_status = 'review';

create or replace function public.staff_update_order(p_id bigint, p_action text, p_note text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  if not private.is_staff() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;

  if p_action = 'confirm_payment' and o.status = 'pending' and o.payment_status in ('awaiting', 'review') then
    update public.orders set payment_status = 'paid', paid_at = now(), status = 'processing' where id = p_id;
  elsif p_action = 'reject_payment' and o.status = 'pending' and o.payment_status = 'review' then
    perform private.cancel_order(p_id);
    update public.orders set payment_status = 'rejected' where id = p_id;
  elsif p_action = 'ship' and o.status = 'processing' then
    update public.orders set status = 'shipped', tracking_note = left(coalesce(p_note, ''), 500) where id = p_id;
  elsif p_action = 'deliver' and o.status = 'shipped' then
    update public.orders set status = 'delivered' where id = p_id;
  elsif p_action = 'set_status'
        and p_note in ('pending', 'processing', 'shipped', 'delivered')
        and o.status <> 'cancelled'
        and o.payment_status not in ('rejected', 'refunded')
        and (p_note = 'pending' or o.payment_status = 'paid') then
    update public.orders set status = p_note where id = p_id;
  elsif p_action = 'cancel' and o.status in ('pending', 'processing') then
    perform private.cancel_order(p_id);
    if o.payment_status = 'review' then
      update public.orders set payment_status = 'rejected' where id = p_id;
    end if;
  elsif p_action = 'refund' and o.payment_status = 'paid' then
    update public.orders set payment_status = 'refunded' where id = p_id;
  else
    raise exception 'INVALID_ACTION';
  end if;
  select * into o from public.orders where id = p_id;
  return to_jsonb(o);
end $$;
