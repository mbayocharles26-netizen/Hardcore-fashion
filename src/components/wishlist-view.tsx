'use client';
import Link from 'next/link';
import type { Product } from '@/lib/types';
import { ProductGrid } from './product-card';
import { useWishlist } from './wishlist';

export function WishlistView({ products }: { products: Product[] }) {
  const { ids, ready, signedIn } = useWishlist();
  if (!ready) return <p className="mt-6 text-smoke">Loading your wishlist…</p>;
  const saved = ids.flatMap((id) => products.find((p) => p.id === id) ?? []);
  return (
    <>
      {!signedIn && saved.length > 0 && <p className="mt-3">Saved on this device. <Link href="/login?next=/wishlist" className="link">Sign in</Link> to keep it on all your devices.</p>}
      {saved.length ? <div className="mt-8"><ProductGrid products={saved} priority={4} /></div>
        : <div className="mt-6"><p className="text-lg">Tap the heart on anything you like and it will wait for you here.</p><Link href="/shop" className="btn mt-6">Shop everything</Link></div>}
    </>
  );
}
