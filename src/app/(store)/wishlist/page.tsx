import type { Metadata } from 'next';
import { WishlistView } from '@/components/wishlist-view';
import { getProducts } from '@/lib/data';

export const metadata: Metadata = { title: 'Wishlist', robots: { index: false } };
export const revalidate = 60;

export default async function Page() {
  return <div className="wrap pt-10 lg:pt-14"><h1 className="display text-4xl lg:text-5xl">Wishlist</h1><WishlistView products={await getProducts()} /></div>;
}
