import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ProductForm } from '@/components/admin/product-form';
import { PRODUCT_FIELDS, tidyProduct } from '@/lib/data';
import { requireStaff } from '@/lib/session';
import type { Category } from '@/lib/types';

export const metadata: Metadata = { title: 'Edit product' };

export default async function EditProduct({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db } = await requireStaff();
  if (id !== 'new' && !/^\d+$/.test(id)) notFound();
  const [{ data: categories }, { data: row }] = await Promise.all([
    db.from('categories').select('id,name,slug,sort_order,number_sizes').order('sort_order'),
    id === 'new' ? { data: null } : db.from('products').select(PRODUCT_FIELDS).eq('id', id).maybeSingle(),
  ]);
  if (id !== 'new' && !row) notFound();
  const product = row ? tidyProduct(row) : null;
  return <><h1 className="mb-8 text-3xl font-bold">{product?.name ?? 'New product'}</h1><ProductForm key={id} product={product} categories={(categories ?? []) as Category[]} /></>;
}
