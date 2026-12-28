'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { Currency, Settings } from '@/lib/types';
import { CURRENCIES, formatAmount, fromRwf } from '@/lib/format';

export type CartLine = {
  variantId: number; selectedColor: string; slug: string; name: string; label: string; image: string | null;
  price: number; stock: number; quantity: number;
};
type Store = {
  settings: Settings;
  currency: Currency; setCurrency: (c: Currency) => void;
  lines: CartLine[]; count: number; subtotal: number; ready: boolean;
  add: (line: CartLine) => void; setQuantity: (variantId: number, selectedColor: string, quantity: number) => void; clear: () => void;
  refresh: () => Promise<void>;
  cartOpen: boolean; setCartOpen: (open: boolean) => void;
};

const Context = createContext<Store | null>(null);
export const useStore = () => useContext(Context)!;

// The cart and currency live in localStorage, so they survive refreshes and stay in step across tabs.
const listeners = new Set<() => void>();
const memory: Record<string, string> = {};
function read(key: string) {
  try { return localStorage.getItem(key) ?? ''; } catch { return memory[key] ?? ''; }
}
function write(key: string, value: string) {
  memory[key] = value;
  try { localStorage.setItem(key, value); } catch { /* private browsing */ }
  listeners.forEach((l) => l());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => { listeners.delete(listener); window.removeEventListener('storage', listener); };
}
const useStored = (key: string) => useSyncExternalStore(subscribe, () => read(key), () => '');
const useReady = () => useSyncExternalStore(subscribe, () => true, () => false);

const CART = 'hc-cart', CURRENCY = 'hc-currency';
function parse(raw: string): CartLine[] {
  try {
    const list = JSON.parse(raw || '[]');
    if (!Array.isArray(list)) return [];
    return list.filter((l) => Number.isSafeInteger(l?.variantId) && l.quantity > 0).map((l) => {
      let selectedColor = typeof l.selectedColor === 'string' ? l.selectedColor : '';
      let label = typeof l.label === 'string' ? l.label : '';
      if (!selectedColor) {
        const [oldColor, ...rest] = label.split('/');
        const choices = oldColor.split(',').map((c: string) => c.trim()).filter(Boolean);
        if (choices.length > 1) {
          selectedColor = choices[0];
          label = [selectedColor, ...rest].join(' / ').trim();
        }
      }
      return { ...l, selectedColor, label } as CartLine;
    });
  } catch { return []; }
}
const save = (lines: CartLine[]) => write(CART, JSON.stringify(lines));

export function StoreProvider({ settings, children }: { settings: Settings; children: React.ReactNode }) {
  const raw = useStored(CART);
  const storedCurrency = useStored(CURRENCY) as Currency;
  const ready = useReady();
  const [cartOpen, setCartOpen] = useState(false);
  const lines = useMemo(() => parse(raw), [raw]);
  const currency = CURRENCIES.includes(storedCurrency) ? storedCurrency : 'RWF';

  const refresh = useCallback(async () => {
    const ids = parse(read(CART)).map((l) => l.variantId);
    if (!ids.length) return;
    try {
      const res = await fetch('/api/cart', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) });
      if (!res.ok) return;
      const { items } = (await res.json()) as { items: { variantId: number; stock: number; price: number; name: string }[] };
      const fresh = new Map(items.map((i) => [i.variantId, i]));
      save(parse(read(CART)).map((l) => {
        if (!ids.includes(l.variantId)) return l;
        const now = fresh.get(l.variantId);
        return now ? { ...l, price: now.price, name: now.name, stock: now.stock } : { ...l, stock: 0 };
      }));
    } catch { /* offline: the server checks again when the order is placed */ }
  }, []);

  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    onVisible();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);

  const value = useMemo<Store>(() => ({
    settings, currency, setCurrency: (c) => write(CURRENCY, c), lines, ready,
    count: lines.reduce((n, l) => n + l.quantity, 0),
    subtotal: lines.reduce((n, l) => n + l.price * l.quantity, 0),
    add(line) {
      const now = parse(read(CART));
      const existing = now.find((l) => l.variantId === line.variantId && l.selectedColor === line.selectedColor);
      const usedByOtherColors = now.filter((l) => l.variantId === line.variantId && l.selectedColor !== line.selectedColor).reduce((n, l) => n + l.quantity, 0);
      const available = Math.max(0, line.stock - usedByOtherColors);
      const quantity = Math.min((existing?.quantity ?? 0) + line.quantity, available, 20);
      if (quantity === 0) { setCartOpen(true); return; }
      save(existing ? now.map((l) => (l === existing ? { ...line, quantity } : l)) : [...now, { ...line, quantity }]);
      setCartOpen(true);
    },
    setQuantity(variantId, selectedColor, quantity) {
      const now = parse(read(CART));
      const usedByOtherColors = now.filter((other) => other.variantId === variantId && other.selectedColor !== selectedColor).reduce((n, other) => n + other.quantity, 0);
      save(now.flatMap((l) => {
        if (l.variantId !== variantId || l.selectedColor !== selectedColor) return [l];
        const q = Math.min(quantity, Math.max(l.stock - usedByOtherColors, 0), 20);
        return q > 0 ? [{ ...l, quantity: q }] : [];
      }));
    },
    clear: () => save([]),
    refresh, cartOpen, setCartOpen,
  }), [settings, currency, lines, ready, refresh, cartOpen]);

  return <Context value={value}>{children}</Context>;
}

export function Price({ rwf, was, className }: { rwf: number; was?: number | null; className?: string }) {
  const { currency, settings } = useStore();
  const show = (n: number) => formatAmount(fromRwf(n, currency, settings), currency);
  return (
    <span className={className}>
      {was ? <><span className="sr-only">Was </span><s className="mr-2 text-smoke">{show(was)}</s><span className="sr-only">now </span></> : null}
      <span className={was ? 'text-print' : undefined}>{show(rwf)}</span>
    </span>
  );
}
