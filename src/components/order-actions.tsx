'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

/** Shows the latest status when someone comes back to the tab. */
export function RefreshOnReturn() {
  const router = useRouter();
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') router.refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [router]);
  return null;
}

export function PayAgain({ number, orderKey }: { number: string; orderKey: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function pay() {
    setBusy(true); setError('');
    try {
      const res = await fetch(`/api/orders/${number}/pay`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: orderKey }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      window.location.assign(data.url);
    } catch (e) {
      setError(e instanceof TypeError ? 'No connection. Please try again.' : (e as Error).message);
      setBusy(false);
    }
  }
  return <div className="mt-6"><button onClick={pay} disabled={busy} className="btn">{busy ? 'One moment…' : 'Finish payment'}</button><p role="alert" className="mt-2 text-print">{error}</p></div>;
}
