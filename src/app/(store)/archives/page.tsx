import type { Metadata } from 'next';
import Image from 'next/image';
import { getLookbook } from '@/lib/data';
import { mediaUrl } from '@/lib/format';

export const metadata: Metadata = { title: 'Archives' };
export const revalidate = 60;

export default async function Lookbook() {
  const items = await getLookbook();
  return (
    <div className="wrap pt-10 lg:pt-14">
      <h1 className="display text-4xl lg:text-5xl">Archives</h1>
      {items.length === 0 && <p className="mt-6 text-lg">New photos are on the way.</p>}
      <ul className="mt-8 gap-5 sm:columns-2 lg:columns-3">
        {items.map((l) => (
          <li key={l.id} className="mb-5 break-inside-avoid">
            {l.kind === 'video'
              ? <video src={mediaUrl(l.path)} poster={l.poster_path ? mediaUrl(l.poster_path) : undefined} controls loop playsInline preload="none" className="w-full bg-ink" aria-label={l.title || 'Hardcore video'} />
              : <Image src={mediaUrl(l.path)} alt={l.title} width={1200} height={1600} sizes="(min-width:1024px) 33vw, (min-width:640px) 50vw, 100vw" className="h-auto w-full bg-mist" />}
            {l.title && <p className="mt-2 font-medium">{l.title}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
