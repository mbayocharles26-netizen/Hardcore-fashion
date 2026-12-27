import Link from 'next/link';
export default function NotFound() {
  return <div className="wrap py-20"><h1 className="display text-4xl">We can&apos;t find that page</h1><p className="mt-4 text-lg">The item may have sold out or moved.</p><Link href="/shop" className="btn mt-6">Shop everything</Link></div>;
}
