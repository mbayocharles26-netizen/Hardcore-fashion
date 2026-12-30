'use client';

import { useState } from 'react';

export function RefundRequest({ orderId, orderNumber }: { orderId: number; orderNumber: string }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);

  async function submit() {
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/refunds', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'We could not submit your request. Please try again.');
      setSent(true);
      setMessage('Request sent. Our team will reply by email.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No connection. Please try again.');
    }
    setBusy(false);
  }

  return (
    <div className="text-right">
      <button type="button" disabled={busy || sent} onClick={submit} className="btn-line btn-sm">
        {sent ? 'Request sent' : busy ? 'Sending…' : 'Request refund'}
      </button>
      <p role="status" className="mt-2 max-w-xs text-xs text-smoke">{message || `Ask us to review order ${orderNumber}.`}</p>
    </div>
  );
}
