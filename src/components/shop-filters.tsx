'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Category } from '@/lib/types';

type Value = { category: string; size: string; sort: string; q: string };

export function ShopFilters({ categories, sizes, value, count }: { categories: Category[]; sizes: string[]; value: Value; count: number }) {
  const router = useRouter();
  const url = (change: Partial<Value>) => {
    const params = new URLSearchParams(Object.entries({ ...value, ...change }).filter(([, v]) => v));
    return `/shop${params.size ? `?${params}` : ''}`;
  };
  return (
    <div className="mb-8 mt-6 flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-b border-line pb-4">
      <nav aria-label="Categories" className="-mx-4 flex gap-6 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {[{ slug: '', name: 'All' }, ...categories].map((c) => (
          <Link key={c.slug} href={url({ category: c.slug, size: '' })} aria-current={value.category === c.slug ? 'page' : undefined}
            className="shrink-0 py-2 font-medium text-smoke decoration-2 underline-offset-8 hover:text-ink aria-[current]:text-ink aria-[current]:underline">{c.name}</Link>
        ))}
      </nav>
      <div className="flex flex-wrap items-center gap-x-5 text-sm">
        <span className="text-smoke" role="status">{count} {count === 1 ? 'item' : 'items'}</span>
        {sizes.length > 0 && (
          <label className="flex items-center gap-1">Size
            <select value={value.size} onChange={(e) => router.push(url({ size: e.target.value }), { scroll: false })} className="min-h-11 bg-transparent font-semibold">
              <option value="">Any</option>{sizes.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
        )}
        <label className="flex items-center gap-1">Sort
          <select value={value.sort} onChange={(e) => router.push(url({ sort: e.target.value }), { scroll: false })} className="min-h-11 bg-transparent font-semibold">
            <option value="">Newest</option><option value="price-low">Price, low to high</option><option value="price-high">Price, high to low</option>
          </select>
        </label>
      </div>
    </div>
  );
}
