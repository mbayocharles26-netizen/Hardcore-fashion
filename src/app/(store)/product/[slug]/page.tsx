import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ProductGrid } from '@/components/product-card';
import { ProductReviews } from '@/components/product-reviews';
import { ProductView } from '@/components/product-view';
import { getProduct, getProducts } from '@/lib/data';
import { mediaUrl } from '@/lib/format';

export const revalidate = 60;
type Props = { params: Promise<{ slug: string }> };

export const generateStaticParams = async () => (await getProducts()).map((p) => ({ slug: p.slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await getProduct((await params).slug);
  if (!p) return { title: 'Not found' };
  return { title: p.name, description: p.description.slice(0, 160), openGraph: { title: p.name, images: p.images.slice(0, 1).map((i) => mediaUrl(i.path)) } };
}

export default async function ProductPage({ params }: Props) {
  const product = await getProduct((await params).slug);
  if (!product) notFound();
  const others = (await getProducts()).filter((p) => p.id !== product.id);
  const related = [...others.filter((p) => p.category?.id === product.category?.id), ...others.filter((p) => p.category?.id !== product.category?.id)].slice(0, 4);
  const jsonLd = {
    '@context': 'https://schema.org', '@type': 'Product', name: product.name, description: product.description,
    image: product.images.map((i) => mediaUrl(i.path)),
    offers: { '@type': 'Offer', priceCurrency: 'RWF', price: product.price, availability: `https://schema.org/${product.variants.some((v) => v.stock > 0) ? 'InStock' : 'OutOfStock'}` },
  };
  return (
    <div className="wrap pt-5">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <nav aria-label="Breadcrumb" className="mb-4 flex gap-2 text-sm text-smoke">
        <Link href="/shop" className="py-1 hover:text-ink hover:underline">Shop</Link>
        {product.category && <><span className="py-1">/</span><Link href={`/shop?category=${product.category.slug}`} className="py-1 hover:text-ink hover:underline">{product.category.name}</Link></>}
      </nav>
      <ProductView key={product.id} product={product} />
      <ProductReviews productId={product.id} slug={product.slug} />
      {related.length > 0 && <section className="pt-24"><h2 className="display mb-8 text-3xl">More from Hardcore</h2><ProductGrid products={related} /></section>}
    </div>
  );
}
