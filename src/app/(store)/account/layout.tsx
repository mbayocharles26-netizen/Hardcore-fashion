import type { Metadata } from 'next';
import Link from 'next/link';
import { SignOutButton } from '@/components/sign-out-button';

export const metadata: Metadata = { title: 'Your account', robots: { index: false } };

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="wrap max-w-5xl pt-10 lg:pt-14">
      <nav aria-label="Account" className="mb-8 flex items-center gap-6 border-b border-line text-[0.95rem] font-medium [&>*]:py-3">
        <Link href="/account" className="hover:underline">Orders</Link>
        <Link href="/account/refunds" className="hover:underline">Refunds</Link>
        <Link href="/wishlist" className="hover:underline">Wishlist</Link>
        <Link href="/account/details" className="hover:underline">Details</Link>
        <SignOutButton />
      </nav>
      {children}
    </div>
  );
}
