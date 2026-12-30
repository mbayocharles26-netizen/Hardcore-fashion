import type { Metadata } from 'next';
import Link from 'next/link';
import { requireStaff } from '@/lib/session';

export const metadata: Metadata = { title: { default: 'Store admin', template: '%s | Store admin' }, robots: { index: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireStaff();
  const links = [['/admin', 'Orders'], ['/admin/payments', 'Payments'], ['/admin/products', 'Products'], ['/admin/banners', 'Banner'], ['/admin/archives', 'Archives'], ['/admin/messages', 'Messages'], ['/admin/consent', 'Cookie consent'], ['/admin/users', 'Manage users'], ['/admin/settings', 'Settings']];
  return (
    <>
      <header className="on-dark bg-ink text-white">
        <div className="wrap flex flex-wrap items-center gap-x-6 text-[0.95rem] font-medium">
          <span className="shrink-0 py-3 font-bold">Hardcore admin</span>
          <nav aria-label="Admin" className="flex flex-wrap gap-x-5">{links.map(([href, name]) => <Link key={href} href={href} className="py-3 text-steel hover:text-white">{name}</Link>)}</nav>
          <Link href="/" className="ml-auto shrink-0 py-3 text-steel hover:text-white">View store</Link>
        </div>
      </header>
      <main className="wrap py-10">{children}</main>
    </>
  );
}
