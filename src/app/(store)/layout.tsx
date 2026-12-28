import Image from 'next/image';
import Link from 'next/link';
import { CartDrawer } from '@/components/cart-drawer';
import { Header } from '@/components/header';
import { Price, StoreProvider } from '@/components/store-provider';
import { WishlistProvider } from '@/components/wishlist';
import { getCategories, getProducts, getSettings } from '@/lib/data';

export const revalidate = 60;

export default async function StoreLayout({ children }: { children: React.ReactNode }) {
  const [settings, categories, products] = await Promise.all([getSettings(), getCategories(), getProducts()]);
  const used = categories.filter((c) => products.some((p) => p.category?.id === c.id));
  const col = 'flex flex-col items-start gap-1 [&_a]:py-1 [&_a]:text-steel [&_a:hover]:text-white';
  return (
    <StoreProvider settings={settings}>
    <WishlistProvider>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:bg-white focus:p-3">Skip to content</a>
      <p className="on-dark bg-ink px-4 py-2 text-center text-sm text-white">
        {settings.shipping_fee === 0 ? 'Free delivery in Rwanda' : <>Free delivery in Rwanda over <Price rwf={settings.free_shipping_threshold} /></>}
      </p>
      <Header categories={used} />
      <main id="main" className="min-h-[60vh]">{children}</main>
      <footer className="on-dark mt-24 bg-ink text-white">
        <div className="wrap grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr]">
          <div>
            <Image src="/mark-white.png" alt="Hardcore Fashion" width={640} height={275} className="h-16 w-auto" />
            <p className="display mt-6 max-w-xs text-2xl">Be the exception, not the echo.</p>
          </div>
          <div className={col}><h2 className="mb-2 font-bold">Shop</h2><Link href="/shop">Shop all</Link>{used.map((c) => <Link key={c.id} href={`/shop?category=${c.slug}`}>{c.name}</Link>)}</div>
          <div className={col}><h2 className="mb-2 font-bold">Help</h2><Link href="/track">Track an order</Link><Link href="/contact">Contact</Link><Link href="/account">Your orders</Link><Link href="/wishlist">Wishlist</Link></div>
          <div className={col}>
            <h2 className="mb-2 font-bold">Follow</h2>
            <a href="https://www.instagram.com/hardcorefashion_rw/" target="_blank" rel="noopener noreferrer">Instagram</a>
            <a href="https://www.tiktok.com/@hardcore3_18" target="_blank" rel="noopener noreferrer">TikTok</a>
            <a href="https://wa.me/250793465439" target="_blank" rel="noopener noreferrer">WhatsApp</a>
          </div>
        </div>
        <div className="wrap"><p className="border-t border-white/15 py-5 text-sm text-steel">© {new Date().getFullYear()} Hardcore Fashion, Kigali</p></div>
      </footer>
      <CartDrawer />
    </WishlistProvider>
    </StoreProvider>
  );
}
