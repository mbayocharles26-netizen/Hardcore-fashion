import type { Metadata } from 'next';
import { LookbookManager } from '@/components/admin/lookbook-manager';
import { requireStaff } from '@/lib/session';
import type { LookbookItem } from '@/lib/types';

export const metadata: Metadata = { title: 'Archives' };

export default async function AdminLookbook() {
  const { db } = await requireStaff();
  const [{ data, error }, { data: banners }] = await Promise.all([
    db.from('lookbook').select('*').order('sort_order').order('id'),
    db.from('banners').select('id,image_path,video_path,is_active'),
  ]);
  if (error) throw new Error(`Supabase: ${error.message}`);
  return <><h1 className="mb-6 text-3xl font-bold">Archives</h1><LookbookManager items={data as LookbookItem[]} slides={banners ?? []} /></>;
}
