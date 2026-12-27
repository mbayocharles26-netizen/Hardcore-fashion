import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { PRODUCT_FIELDS, tidyProduct } from '@/lib/data';
import { formatAmount, mediaUrl } from '@/lib/format';
import { requireStaff } from '@/lib/session';

export const metadata: Metadata = { title: 'Products' };

export default async function AdminProducts() {
  const { db } = await requireStaff();
  const { data, error } = await db.from('products').select(PRODUCT_FIELDS).order('is_active', { ascending: false }).order('created_at', { ascending: false }).order('id');
  if (error) throw new Error(`Supabase: ${error.message}`);
  const products = data.map(tidyProduct);
  const review = products.filter((p) => p.needs_review).length;
  return (
    <>
      <div className="flex items-center justify-between gap-4"><h1 className="text-3xl font-bold">Products</h1><Link href="/admin/products/new" className="btn btn-sm">Add product</Link></div>
      {review > 0 && <p className="notice mt-5">{review} products still have placeholder prices, sizes or stock. Open each one, correct it and untick “Still needs checking”.</p>}
      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[40rem] text-left">
          <thead className="border-b border-ink text-sm"><tr><th className="py-2">Product</th><th>Price</th><th>Stock</th><th>Shown in store</th><th>Status</th></tr></thead>
          <tbody>
            {products.map((p) => {
              const stock = p.variants.reduce((n, v) => n + v.stock, 0), out = p.variants.filter((v) => v.stock === 0).length;
              return (
                <tr key={p.id} className="border-b border-line">
                  <td className="py-2"><Link href={`/admin/products/${p.id}`} className="flex items-center gap-3 font-medium hover:underline"><span className="relative h-14 w-11 shrink-0 bg-mist">{p.images[0] && <Image src={mediaUrl(p.images[0].path)} alt="" fill sizes="44px" className="object-cover" />}</span>{p.name}</Link></td>
                  <td className="tabular-nums">{formatAmount(p.price, 'RWF')}</td>
                  <td className="tabular-nums">{stock}{out > 0 && <span className="text-print"> ({out} sold out)</span>}</td>
                  <td>{p.is_active ? 'Yes' : <span className="text-smoke">Hidden</span>}</td>
                  <td>{p.needs_review && <span className="font-medium text-print">Needs checking</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
