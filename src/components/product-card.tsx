import Image from 'next/image';
import Link from 'next/link';
import { mediaUrl } from '@/lib/format';
import type { Product } from '@/lib/types';
import { Price } from './store-provider';
import { WishButton } from './wishlist';
import { ProductRatingSummaries, ProductRatingSummary } from './product-rating-summaries';

export function ProductCard({ product: p, priority }: { product: Product; priority?: boolean }) {
  const [first, second] = p.images;
  const soldOut = p.variants.every((v) => v.stock === 0);
  const colors = new Set(p.variants.map((v) => v.color).filter(Boolean)).size;
  const sizes = 'object-cover transition-opacity duration-300';
  return (
    <div className="relative">
    <Link href={`/product/${p.slug}`} className="group block">
      <div className="relative aspect-[4/5] overflow-hidden bg-mist">
        {first && <Image src={mediaUrl(first.path)} alt="" fill priority={priority} sizes="(min-width:1024px) 25vw, 50vw" className={`${sizes} ${second ? 'group-hover:opacity-0' : ''}`} />}
        {second && <Image src={mediaUrl(second.path)} alt="" fill sizes="(min-width:1024px) 25vw, 50vw" className={`${sizes} opacity-0 group-hover:opacity-100`} />}
        {(soldOut || p.compare_at_price) && <span className={`absolute left-0 top-0 px-2.5 py-1 text-xs font-bold text-white ${soldOut ? 'bg-ink' : 'bg-print'}`}>{soldOut ? 'Sold out' : 'Sale'}</span>}
      </div>
      <h3 className="mt-3 font-semibold leading-snug group-hover:underline">{p.name}</h3>
      <p className="mt-0.5 text-[0.95rem]"><Price rwf={p.price} was={p.compare_at_price} className="tabular-nums" /></p>
      <ProductRatingSummary productId={p.id} />
      {colors > 1 && <p className="text-sm text-smoke">{colors} colours</p>}
    </Link>
    <Link href={`/product/${p.slug}#reviews`} className="link mt-2 inline-block text-sm">Rate &amp; review</Link>
    <WishButton id={p.id} name={p.name} look="card" />
    </div>
  );
}

export const ProductGrid = ({ products, priority = 0 }: { products: Product[]; priority?: number }) => (
  <ProductRatingSummaries productIds={products.map((product) => product.id)}>
    <ul className="grid grid-cols-2 gap-x-3 gap-y-9 sm:gap-x-5 lg:grid-cols-4">
      {products.map((p, i) => <li key={p.id}><ProductCard product={p} priority={i < priority} /></li>)}
    </ul>
  </ProductRatingSummaries>
);
