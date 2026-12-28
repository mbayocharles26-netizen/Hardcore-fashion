'use client';
import Image from 'next/image';
import { useState } from 'react';
import { mediaUrl, sortSizes, variantLabel } from '@/lib/format';
import type { Product } from '@/lib/types';
import { Price, useStore } from './store-provider';
import { WishButton } from './wishlist';

const unique = (list: string[]) => [...new Set(list)].filter(Boolean);

export function ProductView({ product: p }: { product: Product }) {
  const { add, settings } = useStore();
  const variantColors = (value: string) => unique(value.split(',').map((c) => c.trim()));
  const colors = unique(p.variants.flatMap((v) => variantColors(v.color))), sizes = sortSizes(unique(p.variants.map((v) => v.size)));
  const [color, setColor] = useState(colors.length === 1 ? colors[0] : '');
  const [size, setSize] = useState(sizes.length === 1 ? sizes[0] : '');
  const [error, setError] = useState('');

  const find = (c: string, s: string) => p.variants.find((v) => variantColors(v.color).includes(c) && v.size === s);
  const stockOf = (match: { color?: string; size?: string }) => p.variants
    .filter((v) => (!match.color || variantColors(v.color).includes(match.color)) && (!match.size || v.size === match.size))
    .reduce((n, v) => n + v.stock, 0);
  const needColor = colors.length > 0 && !color, needSize = sizes.length > 0 && !size;
  const chosen = needColor || needSize ? undefined : find(color, size);
  const soldOut = stockOf({}) === 0;

  function addToCart() {
    if (needColor || needSize) return setError(`Choose a ${[needColor && 'colour', needSize && 'size'].filter(Boolean).join(' and ')} first.`);
    if (!chosen || chosen.stock === 0) return setError('That option is sold out.');
    setError('');
    add({ variantId: chosen.id, selectedColor: color, slug: p.slug, name: p.name, label: variantLabel({ color, size: chosen.size }), image: p.images[0]?.path ?? null, price: p.price, stock: chosen.stock, quantity: 1 });
  }

  const options = (legend: string, list: string[], value: string, set: (v: string) => void, stock: (v: string) => number) => (
    <fieldset className="mt-7">
      <legend className="mb-2.5 font-semibold">{legend}{value && <span className="font-normal text-smoke"> {value}</span>}</legend>
      <div className="flex flex-wrap gap-2">
        {list.map((o) => (
          <label key={o} className="relative">
            <input type="radio" name={legend} value={o} checked={value === o} disabled={stock(o) === 0} onChange={() => { set(o); setError(''); }} className="peer absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed" />
            <span className="grid h-12 min-w-14 place-items-center border border-steel px-4 font-medium peer-checked:border-ink peer-checked:bg-ink peer-checked:text-white peer-hover:border-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-disabled:border-line peer-disabled:text-smoke peer-disabled:line-through">{o}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );

  return (
    <div className="grid gap-8 lg:grid-cols-[1.45fr_1fr] lg:gap-14">
      <ul className={`-mx-4 flex snap-x snap-mandatory gap-2 overflow-x-auto sm:mx-0 lg:grid lg:gap-3 lg:overflow-visible ${p.images.length > 1 ? 'lg:grid-cols-2' : ''}`}>
        {p.images.map((img, i) => (
          <li key={img.id} className={`relative aspect-[4/5] shrink-0 snap-center bg-mist lg:w-auto ${p.images.length > 1 ? 'w-[88%]' : 'w-full'}`}>
            <Image src={mediaUrl(img.path)} alt={`${p.name}, photo ${i + 1}`} fill priority={i === 0} sizes={p.images.length > 1 ? '(min-width:1024px) 30vw, 88vw' : '(min-width:1024px) 58vw, 100vw'} className="object-cover" />
          </li>
        ))}
      </ul>
      <div className="lg:sticky lg:top-24 lg:self-start">
        <h1 className="display text-3xl lg:text-[2.6rem]">{p.name}</h1>
        <p className="mt-3 text-xl"><Price rwf={p.price} was={p.compare_at_price} className="tabular-nums" /></p>
        <p className="mt-5 max-w-prose whitespace-pre-line leading-relaxed">{p.description}</p>
        {colors.length === 1 && <p className="mt-7"><span className="font-semibold">Colour</span> <span className="text-smoke">{colors[0]}</span></p>}
        {colors.length > 1 && options('Colour', colors, color, setColor, (c) => stockOf({ color: c, size: sizes.length > 1 ? size : '' }))}
        {colors.length > 1 && <p className="mt-2 text-sm text-smoke">Add each colour separately to choose different colours for different pairs.</p>}
        {sizes.length > 0 && options('Size', sizes, size, setSize, (s) => stockOf({ size: s, color }))}
        {chosen && chosen.stock > 0 && chosen.stock <= 3 && <p className="mt-4 text-sm font-medium text-print">Only {chosen.stock} left</p>}
        <p role="alert" className="mt-4 min-h-5 text-sm font-medium text-print">{error}</p>
        <div className="mt-2 flex gap-2">
          <button onClick={addToCart} disabled={soldOut} className="btn flex-1">{soldOut ? 'Sold out' : 'Add to cart'}</button>
          <WishButton id={p.id} name={p.name} look="box" />
        </div>
        <dl className="mt-8 divide-y divide-line border-y border-line text-[0.95rem]">
          <div className="flex justify-between gap-6 py-3"><dt className="text-smoke">Delivery in Rwanda</dt><dd className="text-right">{p.shipping_days} to {p.shipping_days + 2} days{settings.shipping_fee === 0 && ', free'}</dd></div>
          <div className="flex justify-between gap-6 py-3"><dt className="text-smoke">Questions about fit</dt><dd><a className="link" href={`https://wa.me/250793465439?text=${encodeURIComponent(`Hi, I have a question about the ${p.name}`)}`} target="_blank" rel="noopener noreferrer">Ask on WhatsApp</a></dd></div>
        </dl>
      </div>
    </div>
  );
}
