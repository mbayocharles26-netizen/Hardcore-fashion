'use client';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import { addCategory, deleteProduct, saveProduct, type ProductInput } from '@/app/admin/actions';
import { isShoeSize, mediaUrl } from '@/lib/format';
import { shrinkImage } from '@/lib/shrink-image';
import { createClient } from '@/lib/supabase/client';
import type { Category, Product } from '@/lib/types';

const letterSizes = (): ProductInput['variants'] => ['S', 'M', 'L', 'XL'].map((size) => ({ id: null, size, color: '', stock: 0, originalStock: null }));
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function ProductForm({ product: p, categories: initial }: { product: Product | null; categories: Category[] }) {
  const [f, setF] = useState<ProductInput>({
    id: p?.id ?? null, name: p?.name ?? '', slug: p?.slug ?? '', description: p?.description ?? '', category_id: p?.category?.id ?? null,
    price: p?.price ?? 0, compare_at_price: p?.compare_at_price ?? null, shipping_days: p?.shipping_days ?? 3,
    is_active: p?.is_active ?? true, is_featured: p?.is_featured ?? false, needs_review: p?.needs_review ?? false,
    variants: p?.variants.map((v) => ({ id: v.id, size: v.size, color: v.color, stock: v.stock, originalStock: v.stock }))
      ?? letterSizes(),
    images: p?.images.map((i) => i.path) ?? [],
  });
  const [categories, setCategories] = useState(initial);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');
  const router = useRouter();
  const set = (change: Partial<ProductInput>) => { setF((now) => ({ ...now, ...change })); setMessage(''); };
  const setVariant = (i: number, change: Partial<ProductInput['variants'][number]>) => set({ variants: f.variants.map((v, n) => (n === i ? { ...v, ...change } : v)) });

  const numberSizes = !!categories.find((c) => c.id === f.category_id)?.number_sizes;
  function chooseCategory(id: number | null) {
    const next = !!categories.find((c) => c.id === id)?.number_sizes;
    let variants = f.variants;
    if (next && !numberSizes) variants = variants.filter((v) => isShoeSize(v.size));
    if (!next && numberSizes && !variants.length) variants = letterSizes();
    set({ category_id: id, variants });
  }
  /** Adds every size in the range, keeping the ones already listed. */
  function addSizes(from: number, to: number, color: string, stock: number) {
    const added: ProductInput['variants'] = [];
    for (let n = from; n <= to; n++) {
      if (!f.variants.some((v) => v.size === String(n) && v.color.trim() === color)) added.push({ id: null, size: String(n), color, stock, originalStock: null });
    }
    set({ variants: [...f.variants, ...added].sort((a, b) => a.color.localeCompare(b.color) || Number(a.size) - Number(b.size)) });
  }

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy('Uploading photos…');
    const failed: string[] = [];
    for (const file of files) {
      try {
        const blob = await shrinkImage(file, 'image/webp');
        const path = `products/${crypto.randomUUID()}.${blob.type === 'image/webp' ? 'webp' : 'png'}`;
        const { error } = await createClient().storage.from('media').upload(path, blob, { contentType: blob.type, cacheControl: '31536000' });
        if (error) throw error;
        setF((now) => ({ ...now, images: [...now.images, path] }));
      } catch { failed.push(file.name); }
    }
    setBusy('');
    setMessage(failed.length ? `Could not upload: ${failed.join(', ')}` : 'Photos added. Save to keep them.');
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (numberSizes && !f.variants.length) return setMessage('Add the sizes you have in stock first.');
    setBusy('Saving…');
    const r = await saveProduct(f).catch(() => ({ error: 'No connection. Nothing was saved.', id: undefined }));
    setBusy('');
    if (r.error) return setMessage(r.error);
    router.push('/admin/products'); router.refresh();
  }
  async function remove() {
    if (!f.id || !window.confirm(`Delete ${f.name}? Past orders keep their details. To take it off the store for now, untick “Show in store” instead.`)) return;
    const r = await deleteProduct(f.id);
    if (r.error) return setMessage(r.error);
    router.push('/admin/products'); router.refresh();
  }
  async function newCategory() {
    const name = window.prompt('Name of the new category');
    if (!name) return;
    const r = await addCategory(name);
    if (!r.id) return setMessage(r.error ?? 'Not added.');
    setCategories([...categories, { id: r.id, name, slug: '', sort_order: 100 }]);
    chooseCategory(r.id);
  }

  const number = (label: string, key: 'price' | 'shipping_days', min: number) => (
    <label><span className="label">{label}</span><input type="number" inputMode="numeric" min={min} step={1} required value={f[key] || ''} onChange={(e) => set({ [key]: Number(e.target.value) })} className="field" /></label>
  );
  const check = (label: string, key: 'is_active' | 'is_featured' | 'needs_review') => (
    <label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={f[key]} onChange={(e) => set({ [key]: e.target.checked })} className="size-5 accent-ink" />{label}</label>
  );

  return (
    <form onSubmit={save} className="grid gap-12 lg:grid-cols-[1.4fr_1fr]">
      <div className="space-y-5">
        <label className="block"><span className="label">Name</span><input required maxLength={200} value={f.name} onChange={(e) => set({ name: e.target.value, ...(p ? {} : { slug: slugify(e.target.value) }) })} className="field" /></label>
        <label className="block"><span className="label">Description</span><textarea rows={4} value={f.description} onChange={(e) => set({ description: e.target.value })} className="field" /></label>
        <div className="grid gap-4 sm:grid-cols-2">
          {number('Price (RWF)', 'price', 1)}
          <label><span className="label">Old price, if on sale (RWF)</span><input type="number" min={1} step={1} value={f.compare_at_price ?? ''} onChange={(e) => set({ compare_at_price: e.target.value ? Number(e.target.value) : null })} className="field" /></label>
          <div><label className="label" htmlFor="category">Category</label><select id="category" value={f.category_id ?? ''} onChange={(e) => chooseCategory(Number(e.target.value) || null)} className="field"><option value="">None</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select><button type="button" onClick={newCategory} className="link mt-2 text-sm">Add a category</button></div>
          {number('Days to deliver', 'shipping_days', 1)}
        </div>
        <fieldset>
          <legend className="label">Sizes, colours and stock</legend>
          {numberSizes && <ShoeSizes onAdd={addSizes} />}
          <div className="space-y-2">
            {f.variants.map((v, i) => (
              <div key={v.id ?? `new-${i}`} className="grid grid-cols-[1fr_1fr_5.5rem_2.75rem] gap-2">
                <input aria-label={`Size, option ${i + 1}`} placeholder="Size" {...(numberSizes ? { type: 'number', inputMode: 'decimal', min: 10, max: 59.5, step: 0.5, required: true } : { maxLength: 40 })} value={v.size} onChange={(e) => setVariant(i, { size: e.target.value })} className="field" />
                <input aria-label={`Colour, option ${i + 1}`} placeholder="Colour" maxLength={40} value={v.color} onChange={(e) => setVariant(i, { color: e.target.value })} className="field" />
                <input aria-label={`Stock, option ${i + 1}`} type="number" min={0} step={1} required value={v.stock} onChange={(e) => setVariant(i, { stock: Number(e.target.value) })} className="field" />
                <button type="button" aria-label={`Remove option ${i + 1}`} onClick={() => set({ variants: f.variants.filter((_, n) => n !== i) })} className="grid place-items-center hover:bg-mist"><X size={18} /></button>
              </div>
            ))}
          </div>
          <p className="mt-2 text-sm text-smoke">{numberSizes ? 'Every size must be a number. Set stock to 0 for a size that is sold out. Leave colour empty if there is only one.' : "Leave size or colour empty if it doesn't apply."}</p>
          <button type="button" onClick={() => set({ variants: [...f.variants, { id: null, size: '', color: '', stock: 0, originalStock: null }] })} className="btn-line btn-sm mt-3">Add an option</button>
        </fieldset>
        <label className="block"><span className="label">Web address: /product/</span><input required value={f.slug} onChange={(e) => set({ slug: e.target.value })} className="field" /></label>
      </div>
      <div className="space-y-6">
        <div>
          <p className="label">Photos (the first one is the main photo)</p>
          <ul className="grid grid-cols-3 gap-2">
            {f.images.map((path, i) => (
              <li key={path} className="relative aspect-[4/5] bg-mist">
                <Image src={mediaUrl(path)} alt={`Photo ${i + 1}`} fill sizes="150px" className="object-cover" />
                {i > 0 && <button type="button" aria-label={`Move photo ${i + 1} earlier`} onClick={() => set({ images: f.images.map((x, n) => (n === i - 1 ? path : n === i ? f.images[i - 1] : x)) })} className="absolute bottom-0 left-0 grid size-9 place-items-center bg-white"><ArrowLeft size={16} /></button>}
                <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => set({ images: f.images.filter((x) => x !== path) })} className="absolute right-0 top-0 grid size-9 place-items-center bg-white"><X size={16} /></button>
              </li>
            ))}
          </ul>
          <input type="file" accept="image/*" multiple aria-label="Add photos" onChange={(e) => { upload(e.target.files); e.target.value = ''; }} className="field mt-3 file:mr-3 file:border-0 file:bg-mist file:px-3 file:py-1" />
        </div>
        <div>{check('Show in store', 'is_active')}{check('Show in “Our picks” on the homepage', 'is_featured')}{check('Still needs checking', 'needs_review')}</div>
        <p role="status" className={busy || message ? 'notice' : ''}>{busy || message}</p>
        <div className="flex gap-2"><button disabled={!!busy} className="btn flex-1">Save product</button>{p && <button type="button" onClick={remove} disabled={!!busy} className="btn-line">Delete</button>}</div>
      </div>
    </form>
  );
}

/** Shoes and slippers: add a run of number sizes in one go. */
function ShoeSizes({ onAdd }: { onAdd: (from: number, to: number, color: string, stock: number) => void }) {
  const [v, setV] = useState({ from: '', to: '', color: '', stock: '' });
  const [error, setError] = useState('');
  function add() {
    const from = Number(v.from), to = Number(v.to || v.from), stock = Number(v.stock || 0);
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 10 || to > 59 || to < from) return setError('Use whole numbers, with the smallest size first. For example 38 to 45.');
    if (!Number.isInteger(stock) || stock < 0) return setError('Stock must be 0 or more.');
    setError('');
    onAdd(from, to, v.color.trim(), stock);
  }
  const input = (key: keyof typeof v, label: string, number = true) => (
    <label><span className="label">{label}</span><input value={v[key]} onChange={(e) => setV({ ...v, [key]: e.target.value })} {...(number ? { type: 'number', inputMode: 'numeric' as const, min: 0, step: 1 } : { maxLength: 40 })}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} className="field" /></label>
  );
  return (
    <div className="mb-4 bg-mist p-4">
      <p className="mb-3 font-medium">Add the shoe sizes you have</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{input('from', 'From size')}{input('to', 'To size')}{input('color', 'Colour (optional)', false)}{input('stock', 'Stock of each')}</div>
      <button type="button" onClick={add} className="btn btn-sm mt-3">Add these sizes</button>
      <p role="alert" className="mt-2 text-sm text-print">{error}</p>
    </div>
  );
}
