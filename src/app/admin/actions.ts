'use server';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { sendOrderEmail, sendPaymentReceipt } from '@/lib/email';
import { isShoeSize, safeNext } from '@/lib/format';
import { requireStaff } from '@/lib/session';
import { adminClient } from '@/lib/supabase/server';
import type { Banner, Order } from '@/lib/types';

type Result = { error?: string; id?: number };
const refreshStore = () => revalidatePath('/', 'layout');

export async function updateOrder(id: number, action: string, note = ''): Promise<Result> {
  const { db } = await requireStaff();
  const { data, error } = await db.rpc('staff_update_order', { p_id: id, p_action: action, p_note: note });
  if (error) {
    if (error.message === 'INVALID_ACTION') return { error: 'This order has already changed. The page has been refreshed.' };
    console.error('staff_update_order:', error.message);
    return { error: 'The order was not updated. Please try again.' };
  }
  if (action === 'confirm_payment') after(() => sendPaymentReceipt((data as Order).id));
  const kind = action === 'ship' ? 'shipped' : action === 'cancel' ? (data.payment_status === 'rejected' ? 'rejected' : 'cancelled') : undefined;
  if (kind) after(() => sendOrderEmail(data as Order, kind));
  refreshStore();
  return {};
}

export async function setOrderStatus(id: number, status: 'pending' | 'processing' | 'shipped' | 'delivered'): Promise<Result> {
  const { db } = await requireStaff();
  if (!Number.isSafeInteger(id) || !['pending', 'processing', 'shipped', 'delivered'].includes(status)) return { error: 'Choose a valid order status.' };
  const { error } = await db.rpc('staff_update_order', { p_id: id, p_action: 'set_status', p_note: status });
  if (error) {
    if (error.message === 'INVALID_ACTION') return { error: 'That status cannot be used for this order.' };
    console.error('setOrderStatus:', error.message);
    return { error: 'The order status was not changed.' };
  }
  revalidatePath('/admin');
  return {};
}

export async function reviewPayment(id: number, decision: 'accept' | 'reject'): Promise<Result> {
  const { db } = await requireStaff();
  if (!Number.isSafeInteger(id) || !['accept', 'reject'].includes(decision)) return { error: 'Choose a valid payment action.' };
  const action = decision === 'accept' ? 'confirm_payment' : 'reject_payment';
  const { data, error } = await db.rpc('staff_update_order', { p_id: id, p_action: action, p_note: '' });
  if (error) {
    if (error.message === 'INVALID_ACTION') return { error: 'This payment has already been reviewed.' };
    console.error('reviewPayment:', error.message);
    return { error: 'The payment was not updated.' };
  }
  if (decision === 'accept') after(() => sendPaymentReceipt((data as Order).id));
  else after(() => sendOrderEmail(data as Order, 'rejected'));
  revalidatePath('/admin/payments');
  revalidatePath('/admin');
  return {};
}

export type ProductInput = {
  id: number | null; name: string; slug: string; description: string; category_id: number | null;
  price: number; compare_at_price: number | null; shipping_days: number;
  is_active: boolean; is_featured: boolean; needs_review: boolean;
  variants: { id: number | null; size: string; color: string; stock: number; originalStock: number | null }[];
  images: string[];
};

export async function saveProduct(input: ProductInput): Promise<Result> {
  const { db } = await requireStaff();
  const { id, variants, images, ...f } = input;
  if (!f.name.trim() || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(f.slug)) return { error: 'Add a name, and a web address using only small letters, numbers and dashes.' };
  if (!Number.isSafeInteger(f.price) || f.price <= 0) return { error: 'The price must be a whole number above 0.' };
  if (f.compare_at_price !== null && !(f.compare_at_price > f.price)) return { error: 'The old price must be higher than the price.' };
  if (!variants.length || variants.some((v) => !Number.isSafeInteger(v.stock) || v.stock < 0)) return { error: 'Add at least one option, with stock of 0 or more.' };
  const keys = variants.map((v) => `${v.size.trim()}|${v.color.trim()}`);
  if (new Set(keys).size !== keys.length) return { error: 'Two options have the same size and colour.' };

  if (f.category_id) {
    const { data: category, error } = await db.from('categories').select('name,number_sizes').eq('id', f.category_id).maybeSingle();
    if (error || !category) return { error: 'Choose the category again, then save.' };
    if (category.number_sizes && !variants.every((v) => isShoeSize(v.size.trim())))
      return { error: `${category.name} need a number for every size, from 10 to 59.5, such as 42 or 42.5.` };
  }

  const fields = {
    name: f.name.trim(), slug: f.slug, description: f.description.trim(), category_id: f.category_id, price: f.price,
    compare_at_price: f.compare_at_price, shipping_days: f.shipping_days, is_active: f.is_active, is_featured: f.is_featured, needs_review: f.needs_review,
  };
  try {
    const check = <T,>({ data, error }: { data: T; error: { message: string; code?: string } | null }) => {
      if (error) throw Object.assign(new Error(error.message), { code: error.code });
      return data;
    };
    const saved = check(id
      ? await db.from('products').update(fields).eq('id', id).select('id').single()
      : await db.from('products').insert(fields).select('id').single()) as { id: number };

    const old = check(await db.from('product_variants').select('id').eq('product_id', saved.id)) as { id: number }[];
    const gone = old.filter((o) => !variants.some((v) => v.id === o.id)).map((o) => o.id);
    if (gone.length) check(await db.from('product_variants').delete().in('id', gone));
    for (const [sort_order, v] of variants.entries()) {
      const row = { size: v.size.trim(), color: v.color.trim(), sort_order };
      if (!v.id) check(await db.from('product_variants').insert({ ...row, product_id: saved.id, stock: v.stock }));
      // Leave stock alone unless it was edited, so a sale made meanwhile isn't overwritten.
      else check(await db.from('product_variants').update(v.stock === v.originalStock ? row : { ...row, stock: v.stock }).eq('id', v.id));
    }

    const oldImages = check(await db.from('product_images').select('id,path').eq('product_id', saved.id)) as { id: number; path: string }[];
    const removed = oldImages.filter((o) => !images.includes(o.path)).map((o) => o.id);
    if (removed.length) check(await db.from('product_images').delete().in('id', removed));
    for (const [sort_order, path] of images.entries()) {
      const existing = oldImages.find((o) => o.path === path);
      if (existing) check(await db.from('product_images').update({ sort_order }).eq('id', existing.id));
      else check(await db.from('product_images').insert({ product_id: saved.id, path, sort_order }));
    }
    refreshStore();
    return { id: saved.id };
  } catch (e) {
    refreshStore();
    if ((e as { code?: string }).code === '23505') return { error: 'Another product already uses that web address, or two options match.' };
    console.error('saveProduct:', (e as Error).message);
    return { error: 'Not everything was saved. Check the product and save again.' };
  }
}

export async function deleteProduct(id: number): Promise<Result> {
  const { db } = await requireStaff();
  const { error } = await db.from('products').delete().eq('id', id);
  if (error) return { error: 'The product was not deleted.' };
  refreshStore();
  return {};
}

export async function addCategory(name: string): Promise<Result> {
  const { db } = await requireStaff();
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!slug) return { error: 'Type a category name.' };
  const { data, error } = await db.from('categories').insert({ name: name.trim().slice(0, 100), slug, sort_order: 100 }).select('id').single();
  if (error) return { error: error.code === '23505' ? 'That category already exists.' : 'The category was not added.' };
  refreshStore();
  return { id: data.id };
}

export async function addLookbook(item: { title: string; kind: 'image' | 'video'; path: string; poster_path: string | null }): Promise<Result> {
  const { db } = await requireStaff();
  const { error } = await db.from('lookbook').insert({ title: item.title.slice(0, 200), kind: item.kind, path: item.path, poster_path: item.poster_path, sort_order: 0 });
  if (error) return { error: 'It was not added.' };
  refreshStore();
  return {};
}

export async function removeLookbook(id: number): Promise<Result> {
  const { db } = await requireStaff();
  const { error } = await db.from('lookbook').delete().eq('id', id);
  if (error) return { error: 'It was not removed.' };
  refreshStore();
  return {};
}

export async function setMessageDone(id: number, done: boolean): Promise<Result> {
  const { db } = await requireStaff();
  const { error } = await db.from('messages').update({ is_done: done }).eq('id', id);
  revalidatePath('/admin/messages');
  return error ? { error: 'Not updated.' } : {};
}

export async function saveSettings(_: { error?: string; done?: string }, form: FormData) {
  const { db } = await requireStaff();
  const n = (k: string) => Number(form.get(k));
  const row = {
    usd_to_rwf: n('usd_to_rwf'), usd_to_lrd: n('usd_to_lrd'), shipping_fee: n('shipping_fee'),
    free_shipping_threshold: n('free_shipping_threshold'), momo_number: String(form.get('momo_number') ?? '').trim().slice(0, 40),
  };
  if (!(row.usd_to_rwf > 0) || !(row.usd_to_lrd > 0) || !Number.isSafeInteger(row.shipping_fee) || row.shipping_fee < 0
    || !Number.isSafeInteger(row.free_shipping_threshold) || row.free_shipping_threshold < 0 || !row.momo_number) return { error: 'Check the numbers and try again.' };
  const { error } = await db.from('store_settings').update(row).eq('id', 1);
  if (error) return { error: 'Settings were not saved.' };
  refreshStore();
  return { done: 'Saved.' };
}

export async function saveBanner(b: Omit<Banner, 'id' | 'sort_order'> & { id: number | null }): Promise<Result> {
  const { db } = await requireStaff();
  const row = {
    title: b.title.trim().slice(0, 80), body: b.body.trim().slice(0, 200), button_label: b.button_label.trim().slice(0, 40),
    link: safeNext(b.link, '/shop'), image_path: b.image_path || null, video_path: b.video_path || null, background: b.background.toLowerCase(), focus: b.focus, is_active: b.is_active,
  };
  if (!row.title || !(row.image_path || row.video_path)) return { error: 'Add a photo or video, and a headline.' };
  let error;
  if (b.id) ({ error } = await db.from('banners').update(row).eq('id', b.id));
  else {
    const { data: last } = await db.from('banners').select('sort_order').order('sort_order', { ascending: false }).limit(1).maybeSingle();
    ({ error } = await db.from('banners').insert({ ...row, sort_order: (last?.sort_order ?? 0) + 1 }));
  }
  if (error) { console.error('saveBanner:', error.message); return { error: 'The slide was not saved. Please try again.' }; }
  refreshStore();
  return {};
}

export async function orderBanners(ids: number[]): Promise<Result> {
  const { db } = await requireStaff();
  const results = await Promise.all(ids.slice(0, 50).map((id, i) => db.from('banners').update({ sort_order: i + 1 }).eq('id', id)));
  refreshStore();
  return results.some((r) => r.error) ? { error: 'The order was not saved. Please try again.' } : {};
}

export async function deleteBanner(id: number): Promise<Result> {
  const { db } = await requireStaff();
  const { error } = await db.from('banners').delete().eq('id', id);
  if (error) return { error: 'The slide was not deleted.' };
  refreshStore();
  return {};
}

const isUserId = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);

export async function setUserActive(userId: string, active: boolean): Promise<Result> {
  const session = await requireStaff();
  if (!isUserId(userId) || typeof active !== 'boolean') return { error: 'That user could not be updated.' };
  if (userId === session.userId) return { error: 'You cannot deactivate your own account.' };
  const { error } = await adminClient().auth.admin.updateUserById(userId, { ban_duration: active ? 'none' : '876000h' });
  if (error) {
    console.error('setUserActive:', error.message);
    return { error: 'The account status was not changed.' };
  }
  revalidatePath('/admin/users');
  return {};
}

export async function deleteUser(userId: string): Promise<Result> {
  const session = await requireStaff();
  if (!isUserId(userId)) return { error: 'That user could not be deleted.' };
  if (userId === session.userId) return { error: 'You cannot delete your own account.' };
  const { error } = await adminClient().auth.admin.deleteUser(userId);
  if (error) {
    console.error('deleteUser:', error.message);
    return { error: 'The account was not deleted.' };
  }
  revalidatePath('/admin/users');
  return {};
}
