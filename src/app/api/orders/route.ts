import { after, NextResponse } from 'next/server';
import { adminClient, createClient } from '@/lib/supabase/server';
import { createPaymentLink, flutterwaveEnabled } from '@/lib/flutterwave';
import { sendOrderEmail } from '@/lib/email';
import { COUNTRIES, CURRENCIES } from '@/lib/format';
import { fail, isEmail, isSameOrigin, text, withinLimit } from '@/lib/request';
import type { Order } from '@/lib/types';

const MAX_PROOF = 4 * 1024 * 1024;

function imageType(b: Uint8Array) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { mime: 'image/png', ext: 'png' };
  const s = String.fromCharCode(...b.slice(0, 12));
  if (s.startsWith('RIFF') && s.endsWith('WEBP')) return { mime: 'image/webp', ext: 'webp' };
  return null;
}

function explain(message: string): [string, number] {
  const [code, name] = message.split(':');
  if (code === 'OUT_OF_STOCK') return [`Sorry, there isn't enough stock left of ${name}. Please update your cart.`, 409];
  if (code === 'UNAVAILABLE') return [`${name} is no longer available. Please remove it from your cart.`, 409];
  if (code === 'PRICE_CHANGED') return ['A price changed while you were shopping. Check the new total and try again.', 409];
  if (code === 'INVALID_ITEMS') return ['Your cart could not be read. Please check the quantities.', 400];
  return ['We could not place your order. Please try again.', 500];
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return fail('Request blocked.', 403);
  if (!(await withinLimit('order', 10, 3600))) return fail('Too many orders from this connection. Please try again later.', 429);

  const form = await request.formData().catch(() => null);
  let input;
  try { input = JSON.parse(String(form?.get('order'))); } catch { return fail('Invalid order.'); }

  const customer = {
    name: text(input?.name, 200), email: text(input?.email, 254).toLowerCase(), phone: text(input?.phone, 40),
    address: text(input?.address, 500), city: text(input?.city, 100), country: text(input?.country, 100), notes: text(input?.notes, 1000),
  };
  if (!customer.name || !customer.phone || !customer.address || !customer.city) return fail('Please fill in your name, phone, address and city.');
  if (!isEmail(customer.email)) return fail('Please enter a valid email address.');
  if (!COUNTRIES.includes(customer.country)) return fail('Please choose a country.');

  const items = Array.isArray(input.items) ? input.items.slice(0, 51) : [];
  if (!items.length || !items.every((i: { variantId: unknown; quantity: unknown; color?: unknown }) => Number.isSafeInteger(i?.variantId) && Number.isSafeInteger(i?.quantity) && (i.color === undefined || (typeof i.color === 'string' && i.color.length <= 40))))
    return fail('Your cart is empty.');

  const method = input.method;
  const currency = method === 'momo' ? 'RWF' : input.currency;
  if (method !== 'momo' && !(method === 'flutterwave' && flutterwaveEnabled())) return fail('Please choose a payment method.');
  if (!CURRENCIES.includes(currency) || !Number.isSafeInteger(input.expectedTotal)) return fail('Invalid order.');

  const db = adminClient();
  let proofPath: string | null = null;
  if (method === 'momo') {
    const file = form!.get('proof');
    if (!(file instanceof File) || !file.size) return fail('Please add a screenshot of your Mobile Money payment.');
    if (file.size > MAX_PROOF) return fail('That screenshot is too large. Please use one under 4 MB.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = imageType(bytes);
    if (!type) return fail('The screenshot must be a JPG, PNG or WebP image.');
    proofPath = `${crypto.randomUUID()}.${type.ext}`;
    const { error } = await db.storage.from('payment-proofs').upload(proofPath, bytes, { contentType: type.mime });
    if (error) {
      console.error('proof upload:', error.message);
      return fail('We could not save your screenshot. Please try again.', 503);
    }
  }

  const { data: claims } = await (await createClient()).auth.getClaims();
  const { data, error } = await db.rpc('place_order', {
    p_items: items.map((i: { variantId: number; quantity: number; color?: string }) => ({ variantId: i.variantId, color: i.color?.trim() ?? '', quantity: i.quantity })),
    p_customer: customer, p_method: method, p_currency: currency, p_expected_total: input.expectedTotal,
    p_user_id: claims?.claims.sub ?? null, p_proof_path: proofPath,
  });
  if (error) {
    if (proofPath) await db.storage.from('payment-proofs').remove([proofPath]);
    const [message, status] = explain(error.message);
    if (status === 500) console.error('place_order:', error.message);
    return fail(message, status);
  }

  const order = data as Order;
  if (method === 'flutterwave') {
    try {
      return NextResponse.json({ url: await createPaymentLink(order) });
    } catch (e) {
      console.error(e);
      await db.rpc('cancel_unpaid_order', { p_number: order.number });
      return fail('Card payment is not available right now. Please try again or use Mobile Money.', 502);
    }
  }
  after(() => sendOrderEmail(order, 'received'));
  return NextResponse.json({ url: `/order/${order.number}?key=${order.access_token}` });
}
