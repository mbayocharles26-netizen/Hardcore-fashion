import type { Currency, Order, Settings } from './types';

export const CURRENCIES: Currency[] = ['RWF', 'USD', 'LRD'];
export const COUNTRIES = ['Rwanda', 'Liberia', 'Other'];

export const mediaUrl = (path: string) =>
  `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/${path}`;

export function formatAmount(amount: number, currency: Currency) {
  const digits = currency === 'RWF' ? 0 : 2;
  return `${currency} ${Number(amount).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

/** Same rule the database uses when it places the order. */
export function fromRwf(rwf: number, currency: Currency, s: Pick<Settings, 'usd_to_rwf' | 'usd_to_lrd'>) {
  if (currency === 'USD') return rwf / s.usd_to_rwf;
  if (currency === 'LRD') return (rwf / s.usd_to_rwf) * s.usd_to_lrd;
  return rwf;
}

export const shippingFor = (subtotal: number, s: Settings) =>
  subtotal >= s.free_shipping_threshold ? 0 : s.shipping_fee;

export const variantLabel = (v: { size: string; color: string }) => [v.color, isShoeSize(v.size) ? `Size ${v.size}` : v.size].filter(Boolean).join(' / ');

export function orderStatusText(o: Pick<Order, 'status' | 'payment_status' | 'payment_method'>) {
  if (o.payment_status === 'refunded') return 'Refunded';
  if (o.status === 'pending') return o.payment_status === 'review' ? 'Checking your payment' : 'Waiting for payment';
  return { processing: 'Preparing your order', shipped: 'On its way', delivered: 'Delivered', cancelled: 'Cancelled' }[o.status];
}

/** Only same-site paths are allowed as a redirect target. */
export const safeNext = (next: unknown, fallback = '/') =>
  typeof next === 'string' && /^\/(?![/\\])[^\\\s]*$/.test(next) ? next : fallback;

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Kigali' });

/** Whether white or black text reads better on this colour. */
export function isDark(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.18;
}

/** Shoe sizes: whole or half numbers, such as 42 or 42.5. */
export const isShoeSize = (size: string) => /^[1-5]\d(\.5)?$/.test(size);

/** S, M, L first in the order given, then number sizes from small to large. */
export const sortSizes = (sizes: string[]) =>
  [...sizes].sort((a, b) => (isShoeSize(a) && isShoeSize(b) ? Number(a) - Number(b) : Number(isShoeSize(a)) - Number(isShoeSize(b))));
