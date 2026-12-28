'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { setOrderStatus, updateOrder } from '@/app/admin/actions';
import { formatAmount, formatDate, orderStatusText, variantLabel } from '@/lib/format';
import { createClient } from '@/lib/supabase/client';
import type { Order } from '@/lib/types';

const ORDER_STATUSES = [
  ['pending', 'Pending'], ['processing', 'Received'], ['shipped', 'In transit'], ['delivered', 'Delivered'],
] as const;
type OrderStatus = typeof ORDER_STATUSES[number][0];

/** Refreshes the list when an order changes, and when staff come back to the tab. */
export function LiveOrders() {
  const router = useRouter();
  useEffect(() => {
    const db = createClient();
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(() => router.refresh(), 400); };
    const channel = db.channel('admin-orders').on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, refresh);
    // The live connection needs the staff session before it subscribes.
    db.auth.getSession().then(() => channel.subscribe());
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible); db.removeChannel(channel); };
  }, [router]);
  return null;
}

export function OrderCard({ order: o, proofUrl }: { order: Order; proofUrl?: string }) {
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, start] = useTransition();
  const router = useRouter();
  const run = (action: string, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    start(async () => { const r = await updateOrder(o.id, action, note); setError(r.error ?? ''); router.refresh(); });
  };
  const refundDue = o.status === 'cancelled' && o.payment_status === 'paid';
  return (
    <article className="border border-steel p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-bold">{o.number} <span className="font-normal text-smoke">{formatDate(o.created_at)}</span></h2>
        <p className={`font-semibold ${refundDue || o.payment_status === 'review' ? 'text-print' : ''}`}>{refundDue ? 'Paid but cancelled: refund due' : o.payment_status === 'review' && o.status === 'pending' ? 'Check payment' : orderStatusText(o)}</p>
      </div>
      <div className="mt-4 grid gap-6 md:grid-cols-3">
        <ul className="space-y-1">{o.items.map((i) => <li key={i.id}>{i.quantity} × {i.product_name}{variantLabel(i) && <span className="text-smoke"> ({variantLabel(i)})</span>}</li>)}</ul>
        <address className="whitespace-pre-line break-words not-italic">{[o.customer_name, o.phone, o.email, o.address, `${o.city}, ${o.country}`, o.notes && `Note: ${o.notes}`].filter(Boolean).join('\n')}</address>
        <div>
          <p className="text-lg font-bold tabular-nums">{formatAmount(o.payment_amount, o.currency)}</p>
          <p className="text-smoke">{o.payment_method === 'momo' ? 'MTN MoMo, sent by customer' : 'Flutterwave'}{o.transaction_id && `, ref ${o.transaction_id}`}</p>
          {proofUrl && <a href={proofUrl} target="_blank" rel="noopener noreferrer" className="link mt-1 inline-block">Open payment screenshot</a>}
          {o.tracking_note && <p className="mt-1">Delivery: {o.tracking_note}</p>}
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm font-medium">Order status
          <select aria-label={`Order status for ${o.number}`} value={o.status} disabled={busy || o.status === 'cancelled'} onChange={(e) => {
            const status = e.target.value as OrderStatus;
            start(async () => { const r = await setOrderStatus(o.id, status); setError(r.error ?? ''); router.refresh(); });
          }} className="field min-h-10 py-1.5">
            {o.status === 'cancelled' && <option value="cancelled">Cancelled</option>}
            {ORDER_STATUSES.map(([status, label]) => <option key={status} value={status} disabled={status !== 'pending' && o.payment_status !== 'paid'}>{label}</option>)}
          </select>
        </label>
        {o.status === 'processing' && <><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} aria-label="Delivery details for the customer" placeholder="Rider name, phone or tracking number" className="field min-h-10 max-w-xs py-1.5 text-sm" /><button disabled={busy} onClick={() => run('ship')} className="btn btn-sm">Mark as sent</button></>}
        {o.status === 'shipped' && <button disabled={busy} onClick={() => run('deliver')} className="btn btn-sm">Mark as delivered</button>}
        {(o.status === 'pending' || o.status === 'processing') && <button disabled={busy} onClick={() => run('cancel', `Cancel ${o.number} and put the items back in stock? The customer will be emailed.`)} className="btn-line btn-sm">Cancel order</button>}
        {o.payment_status === 'paid' && (o.status === 'cancelled' || o.status === 'delivered') && <button disabled={busy} onClick={() => run('refund', `Have you already sent the refund for ${o.number}? This only records it; it does not move money.`)} className="btn-line btn-sm">Record refund</button>}
        <p role="alert" className="text-sm text-print">{error}</p>
      </div>
    </article>
  );
}
