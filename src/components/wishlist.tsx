'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Heart } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

type Wishlist = { ids: number[]; ready: boolean; signedIn: boolean; toggle: (id: number) => void };
const Context = createContext<Wishlist | null>(null);
export const useWishlist = () => useContext(Context)!;

// Guests keep their list on this device. Signing in moves it into the account.
const KEY = 'hc-wishlist';
function readLocal(): number[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list.filter(Number.isSafeInteger).slice(0, 100) : [];
  } catch { return []; }
}
function writeLocal(ids: number[]) {
  try { if (ids.length) localStorage.setItem(KEY, JSON.stringify(ids)); else localStorage.removeItem(KEY); } catch { /* private browsing */ }
}

export function WishlistProvider({ children }: { children: React.ReactNode }) {
  const [ids, setIds] = useState<number[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const user = useRef<string | null>(null);
  const busy = useRef(new Set<number>());

  const load = useCallback(async () => {
    const who = user.current;
    if (!who) { setIds(readLocal()); setReady(true); return; }
    const db = createClient();
    const local = readLocal();
    if (local.length) {
      const results = await Promise.all([...local].reverse().map((product_id) => db.from('wishlist').upsert({ product_id }, { onConflict: 'user_id,product_id', ignoreDuplicates: true })));
      // 23503: the product no longer exists, so there is nothing to keep.
      writeLocal(local.filter((_, i) => { const e = results[local.length - 1 - i].error; return e && e.code !== '23503'; }));
    }
    const { data, error } = await db.from('wishlist').select('product_id').order('created_at', { ascending: false });
    if (user.current !== who) return;
    if (error) console.error('wishlist:', error.message); else setIds(data.map((r) => r.product_id));
    setReady(true);
  }, []);

  useEffect(() => {
    const { data } = createClient().auth.onAuthStateChange((event, session) => {
      const next = session?.user.id ?? null;
      if (event !== 'INITIAL_SESSION' && next === user.current) return;
      user.current = next;
      setUserId(next);
      setTimeout(load, 0); // Supabase must finish this callback before it can take another request.
    });
    const onStorage = (e: StorageEvent) => { if (e.key === KEY && !user.current) setIds(readLocal()); };
    const onVisible = () => { if (document.visibilityState === 'visible' && user.current && !busy.current.size) load(); };
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVisible);
    return () => { data.subscription.unsubscribe(); window.removeEventListener('storage', onStorage); document.removeEventListener('visibilitychange', onVisible); };
  }, [load]);

  async function toggle(id: number) {
    if (busy.current.has(id)) return;
    const saved = ids.includes(id);
    const change = (list: number[]) => (saved ? list.filter((x) => x !== id) : [id, ...list.filter((x) => x !== id)]);
    setError('');
    setIds(change);
    if (!userId) return writeLocal(change(readLocal()));
    busy.current.add(id);
    const db = createClient();
    const { error } = saved ? await db.from('wishlist').delete().eq('product_id', id) : await db.from('wishlist').upsert({ product_id: id }, { onConflict: 'user_id,product_id', ignoreDuplicates: true });
    busy.current.delete(id);
    if (error) {
      console.error('wishlist:', error.message);
      setIds((now) => (saved ? [id, ...now.filter((x) => x !== id)] : now.filter((x) => x !== id)));
      setError('Your wishlist was not updated. Please try again.');
      setTimeout(() => setError(''), 5000);
    }
  }

  return (
    <Context value={{ ids, ready, signedIn: !!userId, toggle }}>
      {children}
      <p role="status" className={error ? 'fixed inset-x-4 bottom-4 z-50 mx-auto w-fit bg-ink px-5 py-3 font-medium text-white' : 'sr-only'}>{error}</p>
    </Context>
  );
}

/** The heart. "card" sits on a product photo, "box" sits beside Add to cart. */
export function WishButton({ id, name, look }: { id: number; name: string; look: 'card' | 'box' }) {
  const { ids, toggle } = useWishlist();
  const saved = ids.includes(id);
  return (
    <button type="button" onClick={() => toggle(id)} aria-pressed={saved} aria-label={`${name}: wishlist`} title={saved ? 'Remove from wishlist' : 'Add to wishlist'}
      className={look === 'box' ? 'btn-line w-12 border-steel px-0 hover:border-ink' : 'absolute top-1.5 right-1.5 grid size-11 place-items-center rounded-full bg-white/90 text-ink transition-colors hover:bg-white'}>
      <Heart size={look === 'box' ? 20 : 19} className={saved ? 'fill-print text-print' : ''} />
    </button>
  );
}

export function WishlistLink({ className }: { className: string }) {
  const { ids } = useWishlist();
  return (
    <Link href="/wishlist" className={`${className} relative`} aria-label={`Wishlist, ${ids.length} items`} title="Wishlist">
      <Heart size={21} />
      {ids.length > 0 && <span className="absolute top-0.5 right-0.5 grid h-[1.15rem] min-w-[1.15rem] place-items-center rounded-full bg-print px-1 text-[0.7rem] font-bold text-white">{ids.length}</span>}
    </Link>
  );
}
