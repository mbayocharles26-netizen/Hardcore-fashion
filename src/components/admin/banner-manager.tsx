'use client';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { ArchiveThumb, archiveColour } from './archive-media';
import { deleteBanner, orderBanners, saveBanner } from '@/app/admin/actions';
import { isDark, mediaUrl } from '@/lib/format';
import { edgeColour, shrinkImage } from '@/lib/shrink-image';
import { createClient } from '@/lib/supabase/client';
import type { Banner, LookbookItem } from '@/lib/types';

type Page = { name: string; link: string };
type Draft = Omit<Banner, 'id' | 'sort_order'> & { id: number | null };
const EMPTY: Draft = { id: null, title: '', body: '', button_label: 'Shop now', link: '/shop', image_path: null, video_path: null, background: '#0c0d0e', focus: 'center', is_active: true };

export function BannerManager({ banners, pages, archives }: { banners: Banner[]; pages: Page[]; archives: LookbookItem[] }) {
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const router = useRouter();
  async function move(i: number, by: number) {
    const ids = banners.map((b) => b.id);
    [ids[i], ids[i + by]] = [ids[i + by], ids[i]];
    setBusy(true);
    const r = await orderBanners(ids).catch(() => ({ error: 'No connection. The order was not saved.' }));
    setError(r.error ?? ''); setBusy(false); router.refresh();
  }
  return (
    <>
      <p role="alert" className="mt-3 text-print">{error}</p>
      <ul className="mt-4 space-y-6">
        {banners.map((b, i) => (
          <li key={b.id} className="border border-steel p-5">
            <div className="mb-4 flex items-center gap-1">
              <h2 className="mr-auto text-lg font-bold">Slide {i + 1}{!b.is_active && <span className="font-normal text-smoke"> (hidden)</span>}</h2>
              <button disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label={`Move slide ${i + 1} up`} className="grid size-11 place-items-center hover:bg-mist disabled:text-steel"><ArrowUp size={18} /></button>
              <button disabled={busy || i === banners.length - 1} onClick={() => move(i, 1)} aria-label={`Move slide ${i + 1} down`} className="grid size-11 place-items-center hover:bg-mist disabled:text-steel"><ArrowDown size={18} /></button>
            </div>
            <BannerForm start={b} pages={pages} archives={archives} />
          </li>
        ))}
      </ul>
      {adding
        ? <section className="mt-6 border border-ink p-5"><h2 className="mb-4 text-lg font-bold">New slide</h2><BannerForm start={EMPTY} pages={pages} archives={archives} onDone={() => setAdding(false)} /></section>
        : <button onClick={() => setAdding(true)} className="btn mt-6">Add a slide</button>}
    </>
  );
}

function BannerForm({ start, pages, archives, onDone }: { start: Draft; pages: Page[]; archives: LookbookItem[]; onDone?: () => void }) {
  const [b, setB] = useState<Draft>(start);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const router = useRouter();
  const set = (change: Partial<Draft>) => { setB((now) => ({ ...now, ...change })); setMessage(''); };
  const links = pages.some((p) => p.link === b.link) ? pages : [{ name: b.link, link: b.link }, ...pages];

  async function upload(file?: File) {
    if (!file) return;
    setBusy(true); setMessage('Uploading photo…');
    try {
      const blob = await shrinkImage(file, 'image/webp', 2000);
      const path = `banners/${crypto.randomUUID()}.${blob.type === 'image/webp' ? 'webp' : 'png'}`;
      const { error } = await createClient().storage.from('media').upload(path, blob, { contentType: blob.type, cacheControl: '31536000' });
      if (error) throw error;
      set({ image_path: path, video_path: null, background: await edgeColour(blob) });
      setMessage('Photo added. Save to use it.');
    } catch { setMessage('The photo was not uploaded. Try a JPG or PNG.'); }
    setBusy(false);
  }
  async function pick(item: LookbookItem) {
    const cover = item.kind === 'video' ? item.poster_path : item.path;
    set({ image_path: cover, video_path: item.kind === 'video' ? item.path : null, ...(b.title ? {} : { title: item.title.slice(0, 80) }) });
    setPicking(false);
    const colour = await archiveColour(cover);
    setB((now) => ({ ...now, background: colour }));
    setMessage('Chosen. Save to use it.');
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMessage('Saving…');
    const r = await saveBanner(b).catch(() => ({ error: 'No connection. Nothing was saved.' }));
    setBusy(false); setMessage(r.error ?? 'Saved. It is on the homepage now.');
    if (!r.error) { router.refresh(); onDone?.(); }
  }
  async function remove() {
    if (!b.id) return onDone?.();
    if (!window.confirm(`Delete the slide “${b.title}”?`)) return;
    setBusy(true);
    const r = await deleteBanner(b.id).catch(() => ({ error: 'No connection. The slide was not deleted.' }));
    setBusy(false); setMessage(r.error ?? ''); router.refresh();
  }

  return (
    <form onSubmit={save} className="grid gap-6 lg:grid-cols-2">
      <div>
        <div className={`relative flex aspect-[2/1] items-center overflow-hidden ${isDark(b.background) ? 'text-white' : 'text-ink'}`} style={{ background: b.background }}>
          <div className="absolute inset-y-0 right-0 w-[62%]">
            {!b.image_path && b.video_path && <video src={mediaUrl(b.video_path)} muted playsInline preload="metadata" className="size-full object-cover" />}
            {b.image_path && <Image src={mediaUrl(b.image_path)} alt="" fill sizes="400px" className="object-cover" style={{ objectPosition: `50% ${{ top: 20, center: 50, bottom: 85 }[b.focus]}%` }} />}
            <div className="absolute inset-0" style={{ background: `linear-gradient(to right, ${b.background}, transparent 40%)` }} />
          </div>
          <div className="relative w-1/2 p-5"><p className="display text-2xl break-words">{b.title || 'Headline'}</p><p className="mt-2 text-xs">{b.body}</p></div>
        </div>
        {b.video_path && <p className="mt-2 text-sm text-smoke">This slide plays a video, without sound.</p>}
        <button type="button" onClick={() => setPicking(!picking)} aria-expanded={picking} disabled={busy} className="btn-line btn-sm mt-4">Choose from archives</button>
        {picking && (archives.length ? (
          <ul className="mt-3 grid max-h-80 grid-cols-4 gap-2 overflow-y-auto">
            {archives.map((item) => (
              <li key={item.id}><button type="button" onClick={() => pick(item)} className="block w-full text-left hover:opacity-80" aria-label={`Use ${item.kind === 'video' ? 'video' : 'photo'}: ${item.title}`}><ArchiveThumb item={item} /></button></li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm">Nothing in the archives yet.</p>)}
        <label className="mt-4 block"><span className="label">Or upload a new photo (wide photos, 1600 px or more, look best)</span>
          <input type="file" accept="image/*" disabled={busy} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} className="field file:mr-3 file:border-0 file:bg-mist file:px-3 file:py-1" /></label>
        <div className="mt-4 grid grid-cols-2 gap-4">
          <label><span className="label">Keep in view</span><select value={b.focus} onChange={(e) => set({ focus: e.target.value as Draft['focus'] })} className="field"><option value="top">Top of photo</option><option value="center">Middle</option><option value="bottom">Bottom</option></select></label>
          <label><span className="label">Background colour</span><input type="color" value={b.background} onChange={(e) => set({ background: e.target.value })} className="field p-1.5" /></label>
        </div>
      </div>
      <div className="space-y-4">
        <label className="block"><span className="label">Headline</span><input required maxLength={80} value={b.title} onChange={(e) => set({ title: e.target.value })} className="field" /></label>
        <label className="block"><span className="label">Short text (optional)</span><input maxLength={200} value={b.body} onChange={(e) => set({ body: e.target.value })} className="field" /></label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label><span className="label">Button text (empty for no button)</span><input maxLength={40} value={b.button_label} onChange={(e) => set({ button_label: e.target.value })} className="field" /></label>
          <label><span className="label">Button opens</span><select value={b.link} onChange={(e) => set({ link: e.target.value })} className="field">{links.map((p) => <option key={p.link} value={p.link}>{p.name}</option>)}</select></label>
        </div>
        <label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={b.is_active} onChange={(e) => set({ is_active: e.target.checked })} className="size-5 accent-ink" />Show on homepage</label>
        <p role="status" className="min-h-5 text-sm font-medium">{message}</p>
        <div className="flex gap-2"><button disabled={busy || !(b.image_path || b.video_path)} className="btn">Save slide</button><button type="button" disabled={busy} onClick={remove} className="btn-line">{b.id ? 'Delete' : 'Cancel'}</button></div>
      </div>
    </form>
  );
}
