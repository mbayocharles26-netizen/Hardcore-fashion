import 'server-only';
import { adminClient } from './supabase/server';
import { siteUrl } from './request';
import { sendPaymentReceipt } from './email';
import type { Order } from './types';

const API = 'https://api.flutterwave.com/v3';
const key = () => process.env.FLUTTERWAVE_SECRET_KEY?.trim() ?? '';

export const flutterwaveEnabled = () => key().length > 0;
export const flutterwaveTestMode = () => key().includes('_TEST');

async function call(path: string, init?: RequestInit) {
  const res = await fetch(`${API}${path}`, {
    ...init, cache: 'no-store', signal: AbortSignal.timeout(20_000),
    headers: { Authorization: `Bearer ${key()}`, 'Content-Type': 'application/json' },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || body?.status !== 'success') throw new Error(`Flutterwave ${res.status}: ${body?.message ?? 'no response'}`);
  return body.data;
}

export async function createPaymentLink(o: Order): Promise<string> {
  const data = await call('/payments', {
    method: 'POST',
    body: JSON.stringify({
      tx_ref: o.payment_ref, amount: o.payment_amount, currency: o.currency,
      redirect_url: `${siteUrl()}/api/flutterwave/return`,
      customer: { email: o.email, name: o.customer_name, phonenumber: o.phone },
      customizations: { title: 'Hardcore Fashion', description: `Order ${o.number}` },
    }),
  });
  if (typeof data?.link !== 'string') throw new Error('Flutterwave returned no payment link');
  return data.link;
}

/** Asks Flutterwave itself whether the money arrived; never trusts the browser or the webhook body. */
export async function confirmPayment(transactionId: string): Promise<Order | null> {
  if (!/^\d{1,20}$/.test(transactionId)) return null;
  const tx = await call(`/transactions/${transactionId}/verify`);
  if (tx?.status !== 'successful') return null;
  const { data, error } = await adminClient().rpc('mark_order_paid', {
    p_ref: tx.tx_ref, p_transaction_id: String(tx.id), p_amount: tx.amount, p_currency: tx.currency,
  });
  if (error) throw new Error(`mark_order_paid: ${error.message}`);
  if (data.newly_paid) await sendPaymentReceipt(data.id);
  return data;
}
