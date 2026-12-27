import 'server-only';
import { cache } from 'react';
import { publicClient } from './supabase/server';
import type { Banner, Category, LookbookItem, Product, Settings } from './types';

export const PRODUCT_FIELDS =
  'id,slug,name,description,price,compare_at_price,shipping_days,is_featured,is_active,needs_review,created_at,' +
  'category:categories(id,name,slug,sort_order),images:product_images(id,path,sort_order),' +
  'variants:product_variants(id,size,color,stock,sort_order)';

const bySort = <T extends { sort_order: number; id: number }>(a: T, b: T) => a.sort_order - b.sort_order || a.id - b.id;

export function tidyProduct(row: unknown): Product {
  const p = row as Product;
  return { ...p, images: [...p.images].sort(bySort), variants: [...p.variants].sort(bySort) };
}

function must<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error || result.data === null) throw new Error(`Supabase: ${result.error?.message ?? 'no data'}`);
  return result.data;
}

export const getProducts = cache(async () =>
  must(await publicClient().from('products').select(PRODUCT_FIELDS).eq('is_active', true)
    .order('created_at', { ascending: false }).order('id')).map(tidyProduct));

export const getProduct = cache(async (slug: string) => {
  const { data, error } = await publicClient().from('products').select(PRODUCT_FIELDS)
    .eq('slug', slug).eq('is_active', true).maybeSingle();
  if (error) throw new Error(`Supabase: ${error.message}`);
  return data ? tidyProduct(data) : null;
});

export const getCategories = cache(async () =>
  must(await publicClient().from('categories').select('id,name,slug,sort_order').order('sort_order')) as Category[]);

export const getSettings = cache(async () => {
  const s = must<Settings>(await publicClient().from('store_settings')
    .select('usd_to_rwf,usd_to_lrd,shipping_fee,free_shipping_threshold,momo_number').single());
  return { ...s, usd_to_rwf: Number(s.usd_to_rwf), usd_to_lrd: Number(s.usd_to_lrd) };
});

export const getLookbook = cache(async () =>
  must(await publicClient().from('lookbook').select('*').eq('is_active', true).order('sort_order').order('id')) as LookbookItem[]);

export const getBanners = cache(async () =>
  must(await publicClient().from('banners').select('*').eq('is_active', true).order('sort_order').order('id')) as Banner[]);
