-- Homepage banner slides, managed by staff in /admin/banners.
create table public.banners (
  id           bigint generated always as identity primary key,
  title        text not null check (length(title) between 1 and 80),
  body         text not null default '' check (length(body) <= 200),
  button_label text not null default '' check (length(button_label) <= 40),
  link         text not null default '/shop' check (link ~ '^/([^/\\]|$)'),
  image_path   text not null,
  background   text not null default '#0c0d0e' check (background ~ '^#[0-9a-f]{6}$'),
  focus        text not null default 'center' check (focus in ('top', 'center', 'bottom')),
  sort_order   int not null default 0,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now()
);

revoke all on public.banners from anon, authenticated;
grant all on public.banners to service_role;
grant select on public.banners to anon, authenticated;
grant insert, update, delete on public.banners to authenticated;
alter table public.banners enable row level security;

create policy "read visible" on public.banners for select to anon, authenticated
  using (is_active or (select private.is_staff()));
create policy "staff insert" on public.banners for insert to authenticated with check ((select private.is_staff()));
create policy "staff update" on public.banners for update to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));
create policy "staff delete" on public.banners for delete to authenticated using ((select private.is_staff()));

insert into public.banners (title, body, button_label, link, image_path, background, focus, sort_order) values
  ('Be the exception, not the echo.', 'Hoodies, tees and jerseys from Hardcore Fashion, Kigali.', 'Shop everything', '/shop', 'products/thorn-h-duo.webp', '#21140a', 'top', 1),
  ('Thorns down both sleeves.', 'The Thorn H Hoodie, in cream.', 'See the hoodie', '/product/thorn-h-hoodie', 'products/thorn-h-studio.webp', '#cbdcfb', 'center', 2),
  ('Worn on match day.', 'See how people wear Hardcore.', 'Open the lookbook', '/lookbook', 'lookbook/look-11.webp', '#0c0d0e', 'center', 3);
