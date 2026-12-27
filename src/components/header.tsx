'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Menu, Search, ShoppingBag, User, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { CURRENCIES } from '@/lib/format';
import type { Category, Currency } from '@/lib/types';
import { useStore } from './store-provider';
import { WishlistLink } from './wishlist';

export function CurrencySelect({ className = '' }: { className?: string }) {
  const { currency, setCurrency } = useStore();
  return (
    <select aria-label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value as Currency)} className={`min-h-9 bg-transparent text-sm font-medium ${className}`}>
      {CURRENCIES.map((c) => <option key={c} className="text-ink">{c}</option>)}
    </select>
  );
}

export function Header({ categories }: { categories: Category[] }) {
  const { count, ready, setCartOpen } = useStore();
  const [signedIn, setSignedIn] = useState(false);
  const [searching, setSearching] = useState(false);
  const menu = useRef<HTMLDialogElement>(null);
  const router = useRouter();

  useEffect(() => {
    // Fires straight away with the saved session, then on sign-in, sign-out and refresh.
    const { data } = createClient().auth.onAuthStateChange((_event, session) => setSignedIn(!!session));
    return () => data.subscription.unsubscribe();
  }, []);

  const links = [{ href: '/shop', name: 'Shop all' }, ...categories.slice(0, 6).map((c) => ({ href: `/shop?category=${c.slug}`, name: c.name })), { href: '/archives', name: 'Archives' }];
  const account = signedIn ? { href: '/account', name: 'Your orders' } : { href: '/login', name: 'Sign in' };
  const icon = 'grid size-11 place-items-center hover:bg-mist';

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white">
      <div className="wrap flex h-16 items-center gap-1 lg:h-[4.5rem]">
        <button className={`${icon} -ml-2.5 xl:hidden`} onClick={() => menu.current?.showModal()} aria-label="Menu"><Menu size={22} /></button>
        <Link href="/" className="mr-auto flex items-center gap-3 xl:mr-8" aria-label="Hardcore Fashion, home">
          <Image src="/mark-black.png" alt="" width={640} height={275} className="h-8 w-auto lg:h-9" priority />
          <span className="display hidden text-lg uppercase sm:block">Hardcore</span>
        </Link>
        <nav aria-label="Main" className="mr-auto hidden gap-6 xl:flex">
          {links.map((l) => <Link key={l.href} href={l.href} className="py-3 text-[0.95rem] font-medium decoration-2 underline-offset-8 hover:underline">{l.name}</Link>)}
        </nav>
        <CurrencySelect className="mr-2 hidden lg:block" />
        <button className={icon} onClick={() => setSearching(!searching)} aria-expanded={searching} aria-label="Search"><Search size={21} /></button>
        <Link href={account.href} className={`${icon} max-[374px]:hidden`} aria-label={account.name} title={account.name}><User size={21} /></Link>
        <WishlistLink className={icon} />
        <button className={`${icon} relative -mr-2.5`} onClick={() => setCartOpen(true)} aria-label={`Cart, ${ready ? count : 0} items`}>
          <ShoppingBag size={21} />
          {ready && count > 0 && <span className="absolute right-0.5 top-0.5 grid h-[1.15rem] min-w-[1.15rem] place-items-center rounded-full bg-print px-1 text-[0.7rem] font-bold text-white">{count}</span>}
        </button>
      </div>

      {searching && (
        <form role="search" className="border-t border-line" onSubmit={(e) => {
          e.preventDefault();
          const q = String(new FormData(e.currentTarget).get('q')).trim();
          setSearching(false);
          router.push(q ? `/shop?q=${encodeURIComponent(q)}` : '/shop');
        }}>
          <div className="wrap flex items-center gap-3">
            <input autoFocus name="q" type="search" maxLength={80} aria-label="Search products" placeholder="Search hoodies, tees, jerseys" className="h-16 w-full bg-transparent text-xl outline-none placeholder:text-smoke" onKeyDown={(e) => e.key === 'Escape' && setSearching(false)} />
            <button className="btn btn-sm">Search</button>
          </div>
        </form>
      )}

      <dialog ref={menu} aria-label="Menu" onClick={(e) => (e.target === e.currentTarget || (e.target as HTMLElement).closest('a')) && menu.current?.close()} className="m-0 h-dvh max-h-none w-[85%] max-w-sm bg-white text-ink">
        <div className="flex h-full flex-col px-5 py-3">
          <button className="-ml-2.5 grid size-11 place-items-center" onClick={() => menu.current?.close()} aria-label="Close menu"><X size={22} /></button>
          <nav aria-label="Mobile" className="mt-4 flex flex-col">
            {links.map((l) => <Link key={l.href} href={l.href} className="display py-2.5 text-2xl">{l.name}</Link>)}
          </nav>
          <div className="mt-auto flex flex-col gap-1 border-t border-line pt-4">
            <Link href={account.href} className="py-2 font-medium">{account.name}</Link>
            <Link href="/wishlist" className="py-2 font-medium">Wishlist</Link>
            <Link href="/track" className="py-2 font-medium">Track an order</Link>
            <Link href="/contact" className="py-2 font-medium">Contact</Link>
            <CurrencySelect className="self-start" />
          </div>
        </div>
      </dialog>
    </header>
  );
}
