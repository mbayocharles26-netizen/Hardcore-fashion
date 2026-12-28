'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import { mediaUrl } from '@/lib/format';
import { Price, useStore, type CartLine } from './store-provider';

export function CartLines({ onNavigate }: { onNavigate?: () => void }) {
  const { lines, setQuantity } = useStore();
  return (
    <ul className="divide-y divide-line">
      {lines.map((l) => {
        const sameSize = lines.filter((other) => other.variantId === l.variantId);
        const total = sameSize.reduce((n, other) => n + other.quantity, 0);
        const otherColors = sameSize.filter((other) => other.selectedColor !== l.selectedColor).reduce((n, other) => n + other.quantity, 0);
        return <Line key={`${l.variantId}:${l.selectedColor}`} line={l} maxQuantity={Math.max(0, l.stock - otherColors)} stockProblem={total > l.stock} set={(q) => setQuantity(l.variantId, l.selectedColor, q)} onNavigate={onNavigate} />;
      })}
    </ul>
  );
}

function Line({ line: l, maxQuantity, stockProblem, set, onNavigate }: { line: CartLine; maxQuantity: number; stockProblem: boolean; set: (q: number) => void; onNavigate?: () => void }) {
  const problem = l.stock === 0 ? 'Sold out. Remove it to continue.' : stockProblem ? `Only ${l.stock} total across these colors. Lower the combined quantity.` : '';
  return (
    <li className="flex gap-4 py-4">
      <div className="relative h-28 w-[5.6rem] shrink-0 bg-mist">
        {l.image && <Image src={mediaUrl(l.image)} alt="" fill sizes="90px" className="object-cover" />}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex justify-between gap-3">
          <Link href={`/product/${l.slug}`} onClick={onNavigate} className="font-semibold hover:underline">{l.name}</Link>
          <Price rwf={l.price * l.quantity} className="shrink-0 tabular-nums" />
        </div>
        {l.label && <p className="text-sm text-smoke">{l.label}</p>}
        {problem && <p className="mt-1 text-sm font-medium text-print">{problem}</p>}
        <div className="mt-auto flex items-center justify-between pt-2">
          <div className="flex items-center border border-steel">
            <button className="grid size-10 place-items-center hover:bg-mist" onClick={() => set(l.quantity - 1)} aria-label={`One less ${l.name}`}><Minus size={15} /></button>
            <span className="w-7 text-center tabular-nums" aria-label="Quantity">{l.quantity}</span>
            <button className="grid size-10 place-items-center hover:bg-mist disabled:text-steel" disabled={l.quantity >= Math.min(maxQuantity, 20)} onClick={() => set(l.quantity + 1)} aria-label={`One more ${l.name}`}><Plus size={15} /></button>
          </div>
          <button className="link min-h-10 text-sm" onClick={() => set(0)}>Remove</button>
        </div>
      </div>
    </li>
  );
}

export function CartDrawer() {
  const { cartOpen, setCartOpen, lines, count, subtotal, settings, refresh } = useStore();
  const ref = useRef<HTMLDialogElement>(null);
  const close = () => setCartOpen(false);

  useEffect(() => {
    const d = ref.current!;
    if (cartOpen && !d.open) { d.showModal(); refresh(); }
    if (!cartOpen && d.open) d.close();
  }, [cartOpen, refresh]);

  const missing = settings.free_shipping_threshold - subtotal;
  return (
    <dialog ref={ref} onClose={close} onClick={(e) => e.target === e.currentTarget && close()} aria-label="Your cart"
      className="m-0 ml-auto h-dvh max-h-none w-full max-w-md bg-white text-ink">
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 className="text-lg font-bold">Cart{count > 0 && ` (${count})`}</h2>
          <button onClick={close} className="-mr-2 grid size-11 place-items-center" aria-label="Close cart"><X size={22} /></button>
        </div>
        {lines.length === 0 ? (
          <div className="flex flex-1 flex-col items-start justify-center gap-5 px-5">
            <p className="display text-3xl">Nothing in here yet.</p>
            <Link href="/shop" onClick={close} className="btn">Shop everything</Link>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-5"><CartLines onNavigate={close} /></div>
            <div className="border-t border-line px-5 py-4">
              {settings.shipping_fee > 0 && missing > 0 && <p className="mb-3 text-sm text-smoke">Add <Price rwf={missing} className="font-semibold text-ink" /> more for free delivery.</p>}
              <p className="mb-4 flex justify-between text-lg font-bold"><span>Subtotal</span><Price rwf={subtotal} className="tabular-nums" /></p>
              <Link href="/checkout" onClick={close} className="btn w-full">Checkout</Link>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
