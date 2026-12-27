import type { Metadata } from 'next';
import Link from 'next/link';
import { ProductGrid } from '@/components/product-card';
import { ShopFilters } from '@/components/shop-filters';
import { getCategories, getProducts } from '@/lib/data';
import { sortSizes } from '@/lib/format';

type Query = Record<string, string | string[] | undefined>;
const one = (v: Query[string]) => (Array.isArray(v) ? v[0] : v) ?? '';

export async function generateMetadata({ searchParams }: { searchParams: Promise<Query> }): Promise<Metadata> {
  const slug = one((await searchParams).category);
  return { title: (await getCategories()).find((c) => c.slug === slug)?.name ?? 'Shop all' };
}

export default async function Shop({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const [q, categorySlug, size, sort] = [one(query.q).slice(0, 80).trim(), one(query.category), one(query.size), one(query.sort)];
  const [all, categories] = await Promise.all([getProducts(), getCategories()]);
  const category = categories.find((c) => c.slug === categorySlug);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);

  const matching = all.filter((p) => {
    if (category && p.category?.id !== category.id) return false;
    const haystack = [p.name, p.description, p.category?.name, ...p.variants.map((v) => v.color)].join(' ').toLowerCase();
    return words.every((w) => haystack.includes(w));
  });
  const sizes = sortSizes([...new Set(matching.flatMap((p) => p.variants.map((v) => v.size)).filter(Boolean))]);
  const shown = matching.filter((p) => !size || p.variants.some((v) => v.size === size && v.stock > 0));
  if (sort === 'price-low') shown.sort((a, b) => a.price - b.price);
  if (sort === 'price-high') shown.sort((a, b) => b.price - a.price);

  return (
    <div className="wrap pt-10 lg:pt-14">
      <h1 className="display text-4xl lg:text-5xl">{q ? `Results for “${q}”` : category?.name ?? 'Shop all'}</h1>
      <ShopFilters categories={categories.filter((c) => all.some((p) => p.category?.id === c.id))} sizes={sizes}
        value={{ category: category?.slug ?? '', size, sort, q }} count={shown.length} />
      {shown.length ? <ProductGrid products={shown} priority={4} /> : (
        <div className="py-16">
          <p className="text-lg">Nothing matches that. Try another word or size.</p>
          <Link href="/shop" className="btn mt-6">Show everything</Link>
        </div>
      )}
    </div>
  );
}
