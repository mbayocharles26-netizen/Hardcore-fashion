create or replace function public.place_order(
  p_items jsonb, p_customer jsonb, p_method text, p_currency text,
  p_expected_total int, p_user_id uuid, p_proof_path text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.store_settings;
  r record;
  v_order public.orders;
  v_subtotal int := 0;
  v_shipping int;
  v_total int;
  v_wanted int;
  v_lines int;
  v_found int := 0;
  v_rate numeric;
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_number text;
begin
  if p_method = 'momo' and (p_proof_path is null or p_currency <> 'RWF') then
    raise exception 'INVALID_PAYMENT';
  end if;

  -- Card checkouts abandoned for two hours give their stock back.
  for r in select id from public.orders
           where payment_method = 'flutterwave' and status = 'pending' and payment_status = 'awaiting'
             and created_at < now() - interval '2 hours'
           order by id for update skip locked
  loop perform private.cancel_order(r.id); end loop;

  select * into strict s from public.store_settings where id = 1;

  create temp table _wanted on commit drop as
    with raw as (
      select (e ->> 'variantId')::bigint as variant_id,
             nullif(btrim(e ->> 'color'), '') as color,
             (e ->> 'quantity')::int as quantity
      from jsonb_array_elements(p_items) e
    ), normalized as (
      select raw.variant_id,
             coalesce(raw.color, (
               select nullif(btrim(split_part(v.color, ',', 1)), '')
               from public.product_variants v where v.id = raw.variant_id
             )) as color,
             raw.quantity
      from raw
    )
    select variant_id, color, sum(quantity)::int as quantity
    from normalized group by variant_id, color;

  select count(*), count(distinct variant_id) into v_lines, v_wanted from _wanted;
  if v_lines = 0 or v_lines > 50 or v_wanted = 0
     or exists (select 1 from _wanted where quantity not between 1 and 20)
     or exists (select 1 from _wanted group by variant_id having sum(quantity) not between 1 and 20) then
    raise exception 'INVALID_ITEMS';
  end if;

  if exists (
    select 1
    from _wanted w
    join public.product_variants v on v.id = w.variant_id
    where (w.color is null and nullif(btrim(v.color), '') is not null)
       or (w.color is not null and not exists (
         select 1 from unnest(string_to_array(v.color, ',')) as choice(value)
         where btrim(choice.value) = w.color
       ))
  ) then
    raise exception 'INVALID_ITEMS';
  end if;

  -- Lock each size's shared stock row once, even when the cart has several colors of it.
  for r in select v.id, v.stock, w.quantity, p.price, p.name, p.is_active
           from public.product_variants v
           join (select variant_id, sum(quantity)::int as quantity from _wanted group by variant_id) w on w.variant_id = v.id
           join public.products p on p.id = v.product_id
           order by v.id for update of v
  loop
    v_found := v_found + 1;
    if not r.is_active then raise exception 'UNAVAILABLE:%', r.name; end if;
    if r.stock < r.quantity then raise exception 'OUT_OF_STOCK:%', r.name; end if;
    v_subtotal := v_subtotal + r.price * r.quantity;
  end loop;
  if v_found <> v_wanted then raise exception 'UNAVAILABLE:An item in your cart'; end if;

  v_shipping := case when v_subtotal >= s.free_shipping_threshold then 0 else s.shipping_fee end;
  v_total := v_subtotal + v_shipping;
  if v_total <> p_expected_total then raise exception 'PRICE_CHANGED'; end if;

  v_rate := case p_currency when 'USD' then s.usd_to_rwf
                            when 'LRD' then s.usd_to_rwf / s.usd_to_lrd else 1 end;

  select 'HC-' || string_agg(substr(v_alphabet, 1 + (get_byte(b, i) % length(v_alphabet)), 1), '')
    into v_number
    from (select extensions.gen_random_bytes(8) as b) x, generate_series(0, 7) i;

  insert into public.orders (number, user_id, customer_name, email, phone, address, city, country, notes,
    payment_method, payment_status, payment_ref, proof_path, subtotal, shipping, total, currency, payment_amount)
  values (v_number, p_user_id, p_customer ->> 'name', lower(p_customer ->> 'email'), p_customer ->> 'phone',
    p_customer ->> 'address', p_customer ->> 'city', p_customer ->> 'country', coalesce(p_customer ->> 'notes', ''),
    p_method, case when p_method = 'momo' then 'review' else 'awaiting' end,
    v_number || '-' || replace(gen_random_uuid()::text, '-', ''), p_proof_path,
    v_subtotal, v_shipping, v_total, p_currency,
    round(v_total / v_rate, case when p_currency = 'RWF' then 0 else 2 end))
  returning * into v_order;

  insert into public.order_items (order_id, product_id, variant_id, product_name, size, color, image_path, unit_price, quantity)
  select v_order.id, p.id, v.id, p.name, v.size, coalesce(w.color, ''),
         (select path from public.product_images where product_id = p.id order by sort_order, id limit 1),
         p.price, w.quantity
  from _wanted w
  join public.product_variants v on v.id = w.variant_id
  join public.products p on p.id = v.product_id;

  update public.product_variants v set stock = v.stock - w.quantity
  from (select variant_id, sum(quantity)::int as quantity from _wanted group by variant_id) w
  where v.id = w.variant_id;

  drop table _wanted;
  return to_jsonb(v_order);
end $$;
