'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { COUNTRIES, formatAmount, fromRwf, shippingFor } from '@/lib/format';
import { shrinkImage } from '@/lib/shrink-image';
import type { Profile } from '@/lib/types';
import { CartLines } from './cart-drawer';
import { Price, useStore } from './store-provider';

export function CheckoutForm({ email, profile, card, testMode }: { email: string; profile: Profile | null; card: boolean; testMode: boolean }) {
  const { lines, ready, subtotal, settings, currency, clear, refresh } = useStore();
  const [method, setMethod] = useState<'momo' | 'flutterwave'>(card ? 'flutterwave' : 'momo');
  const [country, setCountry] = useState(profile?.country || 'Rwanda');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const router = useRouter();

  useEffect(() => {
    // Browsers can restore this page with the button still busy after Back from the payment page.
    const reset = (e: PageTransitionEvent) => e.persisted && setBusy(false);
    window.addEventListener('pageshow', reset);
    return () => window.removeEventListener('pageshow', reset);
  }, []);

  if (!ready) return <p className="mt-8 text-smoke">Loading your cart…</p>;
  if (!lines.length && !busy) return (
    <div className="mt-8"><p className="text-lg">Your cart is empty.</p><Link href="/shop" className="btn mt-6">Shop everything</Link></div>
  );

  const shipping = shippingFor(subtotal, settings), total = subtotal + shipping;
  const variantQuantities = new Map<number, number>();
  for (const line of lines) variantQuantities.set(line.variantId, (variantQuantities.get(line.variantId) ?? 0) + line.quantity);
  const blocked = lines.some((l) => (variantQuantities.get(l.variantId) ?? 0) > l.stock);
  const payIn = method === 'momo' ? 'RWF' : currency;
  const payText = formatAmount(fromRwf(total, payIn, settings), payIn);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    const f = new FormData(e.currentTarget);
    const body = new FormData();
    body.set('order', JSON.stringify({
      ...Object.fromEntries(['name', 'email', 'phone', 'address', 'city', 'country', 'notes'].map((k) => [k, f.get(k)])),
      method, currency: payIn, expectedTotal: total, items: lines.map((l) => ({ variantId: l.variantId, color: l.selectedColor, quantity: l.quantity })),
    }));
    setBusy(true);
    try {
      if (method === 'momo') {
        const file = f.get('proof') as File;
        try { body.set('proof', await shrinkImage(file), 'proof.jpg'); } catch { throw new Error('That screenshot could not be read. Try a JPG or PNG.'); }
      }
      const res = await fetch('/api/orders', { method: 'POST', body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { if (res.status === 409) await refresh(); throw new Error(data.error || 'We could not place your order. Please try again.'); }
      if (method === 'momo') { router.push(data.url); clear(); } else { clear(); window.location.assign(data.url); }
    } catch (err) {
      setError(err instanceof TypeError ? 'No connection. Check your internet and try again.' : (err as Error).message);
      setBusy(false);
    }
  }

  const input = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div><label htmlFor={name} className="label">{label}</label><input id={name} name={name} required maxLength={200} className="field" {...props} /></div>
  );

  return (
    <form onSubmit={submit} className="mt-8 grid gap-12 lg:grid-cols-[1.3fr_1fr] lg:gap-20">
      <div className="space-y-12">
        <section>
          <h2 className="text-xl font-bold">Contact</h2>
          {!email && <p className="mt-1 text-smoke">No account needed. <Link href="/login?next=/checkout" className="link">Sign in</Link> if you have one.</p>}
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {input('email', 'Email', { type: 'email', autoComplete: 'email', defaultValue: email, maxLength: 254 })}
            {input('phone', 'Phone', { type: 'tel', autoComplete: 'tel', defaultValue: profile?.phone, maxLength: 40, minLength: 7 })}
          </div>
        </section>
        <section>
          <h2 className="text-xl font-bold">Delivery</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">{input('name', 'Full name', { autoComplete: 'name', defaultValue: profile?.full_name })}</div>
            <div className="sm:col-span-2">{input('address', 'Address or landmark', { autoComplete: 'street-address', defaultValue: profile?.address, maxLength: 500 })}</div>
            {input('city', 'City or district', { autoComplete: 'address-level2', defaultValue: profile?.city, maxLength: 100 })}
            <div>
              <label htmlFor="country" className="label">Country</label>
              <select id="country" name="country" value={country} onChange={(e) => setCountry(e.target.value)} className="field">{COUNTRIES.map((c) => <option key={c}>{c}</option>)}</select>
            </div>
            {country !== 'Rwanda' && <p className="notice sm:col-span-2">Delivery outside Rwanda is arranged separately. We will contact you about the cost and time before we send anything.</p>}
            <div className="sm:col-span-2"><label htmlFor="notes" className="label">Note for delivery (optional)</label><textarea id="notes" name="notes" rows={2} maxLength={1000} className="field" /></div>
          </div>
        </section>
        <section>
          <h2 className="text-xl font-bold">Payment</h2>
          <div className="mt-5 divide-y divide-line border border-steel">
            {card && (
              <div className="p-4">
                <label className="flex cursor-pointer items-center gap-3 font-semibold"><input type="radio" name="method" checked={method === 'flutterwave'} onChange={() => setMethod('flutterwave')} className="size-5 accent-ink" />Card or mobile money online</label>
                {method === 'flutterwave' && <p className="mt-2 pl-8 text-[0.95rem] text-smoke">You will pay {payText} on Flutterwave&apos;s secure page, then come back here.{testMode && ' Test mode is on: no real money is taken.'}</p>}
              </div>
            )}
            <div className="p-4">
              <label className="flex cursor-pointer items-center gap-3 font-semibold"><input type="radio" name="method" checked={method === 'momo'} onChange={() => setMethod('momo')} className="size-5 accent-ink" />Send MTN MoMo yourself</label>
              {method === 'momo' && (
                <div className="mt-3 pl-8">
                  <ol className="list-decimal space-y-1 pl-5">
                    <li>Send <strong>{payText}</strong> to <strong className="whitespace-nowrap">{settings.momo_number}</strong>.</li>
                    <li>Take a screenshot of the confirmation.</li>
                    <li>Add it here and place your order.</li>
                  </ol>
                  <label htmlFor="proof" className="label mt-4">Payment screenshot</label>
                  <input id="proof" name="proof" type="file" accept="image/*" required className="field file:mr-3 file:border-0 file:bg-mist file:px-3 file:py-1 file:font-medium" />
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
      <section className="self-start bg-mist p-5 sm:p-7 lg:sticky lg:top-24">
        <h2 className="text-xl font-bold">Your order</h2>
        <CartLines />
        <dl className="space-y-2 border-t border-steel pt-4 tabular-nums">
          <div className="flex justify-between"><dt>Subtotal</dt><dd><Price rwf={subtotal} /></dd></div>
          <div className="flex justify-between"><dt>Delivery</dt><dd>{country !== 'Rwanda' ? 'We will contact you' : shipping ? <Price rwf={shipping} /> : 'Free'}</dd></div>
          <div className="flex justify-between border-t border-steel pt-3 text-lg font-bold"><dt>Total</dt><dd>{payText}</dd></div>
        </dl>
        <p role="alert" className={error || blocked ? 'notice mt-4 bg-white' : ''}>{error || (blocked ? 'The combined quantity for one or more sizes exceeds stock. Adjust your cart before checkout.' : '')}</p>
        <button disabled={busy || blocked} className="btn mt-5 w-full">{busy ? 'One moment…' : method === 'momo' ? 'Place order' : `Pay ${payText}`}</button>
      </section>
    </form>
  );
}
