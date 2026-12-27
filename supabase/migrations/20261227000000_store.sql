-- Hardcore Fashion: single-brand store schema.
-- Money is stored in whole RWF. Prices, stock and payment state are only ever
-- changed by staff or by the server (service_role), never by a shopper's browser.

create schema if not exists private;
grant usage on schema private to anon, authenticated, service_role;

-- ── Tables ──────────────────────────────────────────────────────────────────

create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  full_name  text not null default '' check (length(full_name) <= 200),
  phone      text not null default '' check (length(phone) <= 40),
  address    text not null default '' check (length(address) <= 500),
  city       text not null default '' check (length(city) <= 100),
  country    text not null default 'Rwanda' check (length(country) <= 100),
  created_at timestamptz not null default now()
);

create table public.staff (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.categories (
  id         bigint generated always as identity primary key,
  name       text not null check (length(name) between 1 and 100),
  slug       text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  sort_order int not null default 0
);

create table public.products (
  id               bigint generated always as identity primary key,
  category_id      bigint references public.categories (id) on delete set null,
  name             text not null check (length(name) between 1 and 200),
  slug             text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description      text not null default '',
  price            int not null check (price > 0),
  compare_at_price int check (compare_at_price > price),
  shipping_days    int not null default 3 check (shipping_days between 1 and 90),
  is_featured      boolean not null default false,
  is_active        boolean not null default false,
  needs_review     boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index on public.products (category_id);
comment on column public.products.needs_review is 'Price or stock is a placeholder the owner has not confirmed yet.';

create table public.product_variants (
  id         bigint generated always as identity primary key,
  product_id bigint not null references public.products (id) on delete cascade,
  size       text not null default '' check (length(size) <= 40),
  color      text not null default '' check (length(color) <= 40),
  stock      int not null default 0 check (stock >= 0),
  sort_order int not null default 0,
  unique (product_id, size, color)
);

create table public.product_images (
  id         bigint generated always as identity primary key,
  product_id bigint not null references public.products (id) on delete cascade,
  path       text not null,
  sort_order int not null default 0
);
create index on public.product_images (product_id);

create table public.lookbook (
  id          bigint generated always as identity primary key,
  title       text not null default '',
  kind        text not null check (kind in ('image', 'video')),
  path        text not null,
  poster_path text,
  sort_order  int not null default 0,
  is_active   boolean not null default true
);

create table public.store_settings (
  id                      int primary key default 1 check (id = 1),
  usd_to_rwf              numeric(12, 4) not null default 1478.63 check (usd_to_rwf > 0),
  usd_to_lrd              numeric(12, 4) not null default 160.99 check (usd_to_lrd > 0),
  shipping_fee            int not null default 0 check (shipping_fee >= 0),
  free_shipping_threshold int not null default 50000 check (free_shipping_threshold >= 0),
  momo_number             text not null default '',
  updated_at              timestamptz not null default now()
);

create table public.wishlist (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  product_id bigint not null references public.products (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);
create index on public.wishlist (product_id);

create table public.orders (
  id              bigint generated always as identity primary key,
  number          text not null unique,
  access_token    uuid not null default gen_random_uuid(),
  user_id         uuid references auth.users (id) on delete set null,
  customer_name   text not null,
  email           text not null,
  phone           text not null,
  address         text not null,
  city            text not null,
  country         text not null,
  notes           text not null default '',
  status          text not null default 'pending'
                  check (status in ('pending', 'processing', 'shipped', 'delivered', 'cancelled')),
  payment_method  text not null check (payment_method in ('momo', 'flutterwave')),
  payment_status  text not null default 'awaiting'
                  check (payment_status in ('awaiting', 'review', 'paid', 'refunded')),
  payment_ref     text unique,
  transaction_id  text,
  proof_path      text,
  subtotal        int not null check (subtotal >= 0),
  shipping        int not null check (shipping >= 0),
  total           int not null check (total >= 0),
  currency        text not null check (currency in ('RWF', 'USD', 'LRD')),
  payment_amount  numeric(14, 2) not null,
  tracking_note   text not null default '',
  paid_at         timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index on public.orders (user_id);
create index on public.orders (created_at desc);

create table public.order_items (
  id           bigint generated always as identity primary key,
  order_id     bigint not null references public.orders (id) on delete cascade,
  product_id   bigint references public.products (id) on delete set null,
  variant_id   bigint references public.product_variants (id) on delete set null,
  product_name text not null,
  size         text not null default '',
  color        text not null default '',
  image_path   text,
  unit_price   int not null,
  quantity     int not null check (quantity > 0)
);
create index on public.order_items (order_id);
create index on public.order_items (product_id);
create index on public.order_items (variant_id);

create table public.messages (
  id         bigint generated always as identity primary key,
  name       text not null check (length(name) between 1 and 200),
  email      text not null check (length(email) between 3 and 254),
  body       text not null check (length(body) between 1 and 5000),
  is_done    boolean not null default false,
  created_at timestamptz not null default now()
);

create table private.rate_limits (
  key          text primary key,
  hits         int not null,
  window_start timestamptz not null
);

insert into public.store_settings (id, momo_number) values (1, '+250 793 465 439');

-- ── Helpers ─────────────────────────────────────────────────────────────────

create function private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff where user_id = (select auth.uid()));
$$;
revoke execute on function private.is_staff() from public;
grant execute on function private.is_staff() to anon, authenticated, service_role;

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create trigger touch before update on public.products for each row execute function private.touch_updated_at();
create trigger touch before update on public.orders for each row execute function private.touch_updated_at();
create trigger touch before update on public.store_settings for each row execute function private.touch_updated_at();

create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 200))
  on conflict do nothing;
  return new;
end $$;
revoke execute on function private.handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- Returns true while the caller is within the limit.
create function public.within_rate_limit(p_key text, p_max int, p_seconds int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_hits int;
begin
  insert into private.rate_limits as r (key, hits, window_start) values (p_key, 1, now())
  on conflict (key) do update set
    hits = case when r.window_start < now() - make_interval(secs => p_seconds) then 1 else r.hits + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => p_seconds) then now() else r.window_start end
  returning hits into v_hits;
  delete from private.rate_limits where window_start < now() - interval '2 days';
  return v_hits <= p_max;
end $$;

-- ── Orders ──────────────────────────────────────────────────────────────────

-- Cancels once and puts the items back on the shelf.
create function private.cancel_order(p_id bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.orders set status = 'cancelled'
  where id = p_id and status in ('pending', 'processing');
  if not found then return false; end if;
  update public.product_variants v set stock = v.stock + i.quantity
  from (select variant_id, sum(quantity)::int as quantity from public.order_items
        where order_id = p_id and variant_id is not null group by variant_id) i
  where v.id = i.variant_id;
  return true;
end $$;

create function public.cancel_unpaid_order(p_number text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  select id into v_id from public.orders
  where number = p_number and status = 'pending' and payment_status = 'awaiting' for update;
  if v_id is null then return false; end if;
  return private.cancel_order(v_id);
end $$;

create function public.place_order(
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
    select (e ->> 'variantId')::bigint as variant_id, sum((e ->> 'quantity')::int)::int as quantity
    from jsonb_array_elements(p_items) e group by 1;
  select count(*) into v_wanted from _wanted;
  if v_wanted = 0 or v_wanted > 50 or exists (select 1 from _wanted where quantity not between 1 and 20) then
    raise exception 'INVALID_ITEMS';
  end if;

  -- Lock in id order so two shoppers buying the last item queue up instead of overselling.
  for r in select v.id, v.stock, w.quantity, p.price, p.name, p.is_active
           from public.product_variants v
           join _wanted w on w.variant_id = v.id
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
  select v_order.id, p.id, v.id, p.name, v.size, v.color,
         (select path from public.product_images where product_id = p.id order by sort_order, id limit 1),
         p.price, w.quantity
  from _wanted w
  join public.product_variants v on v.id = w.variant_id
  join public.products p on p.id = v.product_id;

  update public.product_variants v set stock = v.stock - w.quantity
  from _wanted w where v.id = w.variant_id;

  drop table _wanted;
  return to_jsonb(v_order);
end $$;

-- Called only after the server has checked the transaction with Flutterwave.
create function public.mark_order_paid(p_ref text, p_transaction_id text, p_amount numeric, p_currency text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_new boolean := false;
begin
  select * into o from public.orders where payment_ref = p_ref for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if p_currency <> o.currency or p_amount < o.payment_amount then raise exception 'PAYMENT_MISMATCH'; end if;
  if o.payment_status = 'awaiting' then
    -- A cancelled order stays cancelled; staff see it as paid and refund it.
    update public.orders set payment_status = 'paid', paid_at = now(), transaction_id = p_transaction_id,
      status = case when status = 'pending' then 'processing' else status end
    where id = o.id returning * into o;
    v_new := true;
  end if;
  return to_jsonb(o) || jsonb_build_object('newly_paid', v_new);
end $$;

create function public.staff_update_order(p_id bigint, p_action text, p_note text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  if not private.is_staff() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;

  if p_action = 'confirm_payment' and o.status = 'pending' and o.payment_status in ('awaiting', 'review') then
    update public.orders set payment_status = 'paid', paid_at = now(), status = 'processing' where id = p_id;
  elsif p_action = 'ship' and o.status = 'processing' then
    update public.orders set status = 'shipped', tracking_note = left(coalesce(p_note, ''), 500) where id = p_id;
  elsif p_action = 'deliver' and o.status = 'shipped' then
    update public.orders set status = 'delivered' where id = p_id;
  elsif p_action = 'cancel' and o.status in ('pending', 'processing') then
    perform private.cancel_order(p_id);
  elsif p_action = 'refund' and o.payment_status = 'paid' then
    update public.orders set payment_status = 'refunded' where id = p_id;
  else
    raise exception 'INVALID_ACTION';
  end if;
  select * into o from public.orders where id = p_id;
  return to_jsonb(o);
end $$;

-- ── Function permissions ────────────────────────────────────────────────────

revoke execute on function private.cancel_order(bigint) from public, anon, authenticated;
revoke execute on function private.touch_updated_at() from public, anon, authenticated;
revoke execute on function public.within_rate_limit(text, int, int) from public, anon, authenticated;
revoke execute on function public.cancel_unpaid_order(text) from public, anon, authenticated;
revoke execute on function public.place_order(jsonb, jsonb, text, text, int, uuid, text) from public, anon, authenticated;
revoke execute on function public.mark_order_paid(text, text, numeric, text) from public, anon, authenticated;
revoke execute on function public.staff_update_order(bigint, text, text) from public, anon;
grant execute on function public.within_rate_limit(text, int, int) to service_role;
grant execute on function public.cancel_unpaid_order(text) to service_role;
grant execute on function public.place_order(jsonb, jsonb, text, text, int, uuid, text) to service_role;
grant execute on function public.mark_order_paid(text, text, numeric, text) to service_role;
grant execute on function public.staff_update_order(bigint, text, text) to authenticated;

-- ── Table permissions and row level security ────────────────────────────────

revoke all on all tables in schema public from anon, authenticated;
grant all on all tables in schema public to service_role;

grant select on public.categories, public.products, public.product_variants, public.product_images,
  public.lookbook, public.store_settings to anon, authenticated;
grant insert, update, delete on public.categories, public.products, public.product_variants,
  public.product_images, public.lookbook to authenticated;
grant update on public.store_settings to authenticated;
grant select on public.profiles, public.staff, public.orders, public.order_items to authenticated;
grant update (full_name, phone, address, city, country) on public.profiles to authenticated;
grant select, insert, delete on public.wishlist to authenticated;
grant select, update, delete on public.messages to authenticated;

alter table public.profiles enable row level security;
alter table public.staff enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.product_images enable row level security;
alter table public.lookbook enable row level security;
alter table public.store_settings enable row level security;
alter table public.wishlist enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.messages enable row level security;
alter table private.rate_limits enable row level security;

create policy "own profile or staff" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_staff()));
create policy "update own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "see own staff row" on public.staff for select to authenticated using (user_id = (select auth.uid()));

create policy "public read" on public.categories for select to anon, authenticated using (true);
create policy "staff insert" on public.categories for insert to authenticated with check ((select private.is_staff()));
create policy "staff update" on public.categories for update to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));
create policy "staff delete" on public.categories for delete to authenticated using ((select private.is_staff()));

create policy "read visible" on public.products for select to anon, authenticated
  using (is_active or (select private.is_staff()));
create policy "staff insert" on public.products for insert to authenticated with check ((select private.is_staff()));
create policy "staff update" on public.products for update to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));
create policy "staff delete" on public.products for delete to authenticated using ((select private.is_staff()));

-- Variants and images follow the visibility of their product.
create policy "read visible" on public.product_variants for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id));
create policy "staff insert" on public.product_variants for insert to authenticated with check ((select private.is_staff()));
create policy "staff update" on public.product_variants for update to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));
create policy "staff delete" on public.product_variants for delete to authenticated using ((select private.is_staff()));

create policy "read visible" on public.product_images for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id));
create policy "staff insert" on public.product_images for insert to authenticated with check ((select private.is_staff()));
create policy "staff update" on public.product_images for update to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));
create policy "staff delete" on public.product_images for delete to authenticated using ((select private.is_staff()));

create policy "read visible" on public.lookbook for select to anon, authenticated
  using (is_active or (select private.is_staff()));
create policy "staff insert" on public.lookbook for insert to authenticated with check ((select private.is_staff()));
create policy "staff update" on public.lookbook for update to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));
create policy "staff delete" on public.lookbook for delete to authenticated using ((select private.is_staff()));

create policy "public read" on public.store_settings for select to anon, authenticated using (true);
create policy "staff update" on public.store_settings for update to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));

create policy "read own" on public.wishlist for select to authenticated using (user_id = (select auth.uid()));
create policy "add own" on public.wishlist for insert to authenticated with check (user_id = (select auth.uid()));
create policy "remove own" on public.wishlist for delete to authenticated using (user_id = (select auth.uid()));

-- Orders are written only through the functions above.
create policy "own orders or staff" on public.orders for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_staff()));
create policy "own order items or staff" on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id));

create policy "staff read" on public.messages for select to authenticated using ((select private.is_staff()));
create policy "staff update" on public.messages for update to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));
create policy "staff delete" on public.messages for delete to authenticated using ((select private.is_staff()));

-- ── Storage ─────────────────────────────────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('media', 'media', true, 52428800, array['image/jpeg', 'image/png', 'image/webp', 'video/mp4']),
  ('payment-proofs', 'payment-proofs', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']);

create policy "staff read store files" on storage.objects for select to authenticated
  using (bucket_id in ('media', 'payment-proofs') and (select private.is_staff()));
create policy "staff upload media" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (select private.is_staff()));
create policy "staff update media" on storage.objects for update to authenticated
  using (bucket_id = 'media' and (select private.is_staff())) with check (bucket_id = 'media' and (select private.is_staff()));
create policy "staff delete media" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (select private.is_staff()));

-- Staff order screen updates live; row level security still applies.
alter publication supabase_realtime add table public.orders;
