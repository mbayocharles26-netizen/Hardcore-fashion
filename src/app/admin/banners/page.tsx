import type { Metadata } from 'next';
import { BannerManager } from '@/components/admin/banner-manager';
import { requireStaff } from '@/lib/session';
import type { Banner, LookbookItem } from '@/lib/types';

export const metadata: Metadata = { title: 'Banner' };

export default async function AdminBanners() {
  const { db } = await requireStaff();
  const [banners, categories, products, archives] = await Promise.all([
    db.from('banners').select('*').order('sort_order').order('id'),
    db.from('categories').select('name,slug').order('sort_order'),
    db.from('products').select('name,slug').eq('is_active', true).order('name'),
    db.from('lookbook').select('*').order('sort_order').order('id'),
  ]);
  if (banners.error) throw new Error(`Supabase: ${banners.error.message}`);
  const pages = [
    { name: 'Shop all', link: '/shop' }, { name: 'Archives', link: '/archives' }, { name: 'Contact', link: '/contact' },
    ...(categories.data ?? []).map((c) => ({ name: `Category: ${c.name}`, link: `/shop?category=${c.slug}` })),
    ...(products.data ?? []).map((p) => ({ name: `Product: ${p.name}`, link: `/product/${p.slug}` })),
  ];
  return (
    <>
      <h1 className="text-3xl font-bold">Homepage banner</h1>
      <p className="mt-2 text-smoke">Photos show for 6 seconds and videos for 12, in this order. Two to four slides work best.</p>
      <BannerManager banners={banners.data as Banner[]} pages={pages} archives={(archives.data ?? []) as LookbookItem[]} />
    </>
  );
}
