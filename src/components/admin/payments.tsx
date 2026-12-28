'use client';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { reviewPayment } from '@/app/admin/actions';
import { formatAmount, formatDate, variantLabel } from '@/lib/format';
import type { Order } from '@/lib/types';

export function PaymentReviewCard({ order, proofUrl }: { order: Order; proofUrl?: string }) {
  const [error, setError] = useState('');
  const [busy, start] = useTransition();
  const router = useRouter();

  function review(decision: 'accept' | 'reject') {
    const prompt = decision === 'accept'
      ? `Accept the payment for ${order.number} and move the order to Received?`
      : `Reject the payment for ${order.number}, cancel the order, and return its items to stock?`;
    if (!window.confirm(prompt)) return;
    start(async () => {
      const result = await reviewPayment(order.id, decision);
      setError(result.error ?? '');
      router.refresh();
    });
  }

  return <article className="border border-steel p-5">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="font-bold">{order.number} <span className="font-normal text-smoke">{formatDate(order.created_at)}</span></h2>
      <p className="font-semibold text-print">Payment needs review</p>
    </div>
    <div className="mt-4 grid gap-5 md:grid-cols-3">
      <ul className="space-y-1">{order.items.map((item) => <li key={item.id}>{item.quantity} × {item.product_name}{variantLabel(item) && <span className="text-smoke"> ({variantLabel(item)})</span>}</li>)}</ul>
      <address className="whitespace-pre-line break-words not-italic">{[order.customer_name, order.email, order.phone].filter(Boolean).join('\n')}</address>
      <div>
        <p className="text-lg font-bold tabular-nums">{formatAmount(order.payment_amount, order.currency)}</p>
        <p className="text-smoke">{order.payment_method === 'momo' ? 'MTN MoMo' : 'Flutterwave'}{order.transaction_id && ` · Ref ${order.transaction_id}`}</p>
        {proofUrl ? <a href={proofUrl} target="_blank" rel="noopener noreferrer" className="link mt-2 inline-block">Open payment screenshot</a> : <p className="mt-2 text-sm text-smoke">No screenshot attached.</p>}
      </div>
    </div>
    <div className="mt-5 flex flex-wrap items-center gap-3">
      <button type="button" disabled={busy} onClick={() => review('accept')} className="btn btn-sm">{busy ? 'Saving…' : 'Accept payment'}</button>
      <button type="button" disabled={busy} onClick={() => review('reject')} className="btn-line btn-sm">Reject payment</button>
      {error && <p role="alert" className="text-sm text-print">{error}</p>}
    </div>
  </article>;
}
