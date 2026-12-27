import { NextResponse } from 'next/server';
import { publicClient } from '@/lib/supabase/server';
import { fail } from '@/lib/request';

/** Current price and stock for the items in a shopper's cart. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const ids = Array.isArray(body?.ids) ? body.ids.filter((n: unknown) => Number.isSafeInteger(n)).slice(0, 50) : [];
  if (!ids.length) return NextResponse.json({ items: [] });
  const { data, error } = await publicClient().from('product_variants')
    .select('id,stock,product:products!inner(name,price,is_active)').in('id', ids).eq('products.is_active', true);
  if (error) {
    console.error('cart lookup:', error.message);
    return fail('Could not check your cart. Please try again.', 503);
  }
  const rows = data as unknown as { id: number; stock: number; product: { name: string; price: number } }[];
  return NextResponse.json({ items: rows.map((r) => ({ variantId: r.id, stock: r.stock, name: r.product.name, price: r.product.price })) });
}
