import 'server-only';
import { adminClient, createClient } from './supabase/server';
import type { Order } from './types';

export const ORDER_FIELDS = '*,items:order_items(id,product_name,size,color,image_path,unit_price,quantity)';

/** Opens an order with its private link key, or for the account that placed it (row level security). */
export async function getOrder(number: string, key?: unknown): Promise<Order | null> {
  if (!/^HC-[A-Z0-9]{8}$/.test(number)) return null;
  const hasKey = typeof key === 'string' && /^[0-9a-f-]{36}$/.test(key);
  const { data, error } = hasKey
    ? await adminClient().from('orders').select(ORDER_FIELDS).eq('number', number).eq('access_token', key).maybeSingle()
    : await (await createClient()).from('orders').select(ORDER_FIELDS).eq('number', number).maybeSingle();
  if (error && error.code !== '42501') throw new Error(`Supabase: ${error.message}`);
  return data as Order | null;
}
