'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { addLookbook, deleteBanner, removeLookbook, saveBanner } from '@/app/admin/actions';
import { shrinkImage, videoCover } from '@/lib/shrink-image';
import { createClient } from '@/lib/supabase/client';
import type { LookbookItem } from '@/lib/types';
import { ArchiveThumb, archiveColour } from './archive-media';

export function LookbookManager({ items, slides }: { items: LookbookItem[]; slides: { id: number; image_path: string | null; video_path: string | null; is_active: boolean }[] }) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget, data = new FormData(form), file = data.get('file') as File;
    const video = file.type === 'video/mp4';
    if (!video && !file.type.startsWith('image/')) return setMessage('Use a photo or an MP4 video.');
    if (video && file.size > 50 * 1024 * 1024) return setMessage('Videos must be under 50 MB.');
    setBusy(true); setMessage('Uploading…');
    try {
      const body = video ? file : await shrinkImage(file, 'image/webp');
      const path = `lookbook/${crypto.randomUUID()}.${video ? 'mp4' : body.type === 'image/webp' ? 'webp' : 'png'}`;
      const { error } = await createClient().storage.from('media').upload(path, body, { contentType: body.type, cacheControl: '31536000' });
      if (error) throw error;
      let poster_path: string | null = null;
      if (video) {
        // Without a cover the video still works, so a failure here is not fatal.
        const cover = await videoCover(file).catch(() => null);
        const coverPath = `lookbook/${crypto.randomUUID()}.${cover?.type === 'image/png' ? 'png' : 'webp'}`;
        if (cover && !(await createClient().storage.from('media').upload(coverPath, cover, { contentType: cover.type, cacheControl: '31536000' })).error) poster_path = coverPath;
      }
      const r = await addLookbook({ title: String(data.get('title')), kind: video ? 'video' : 'image', path, poster_path });
      if (r.error) throw new Error(r.error);
      form.reset(); setMessage('Added.'); router.refresh();
    } catch { setMessage('The upload failed. Please try again.'); }
    setBusy(false);
  }
  async function remove(item: LookbookItem) {
    if (!window.confirm(`Remove “${item.title || 'this item'}” from the archives? If it is on the homepage slides, it stays there.`)) return;
    const r = await removeLookbook(item.id);
    setMessage(r.error ?? 'Removed.'); router.refresh();
  }
  const slideOf = (item: LookbookItem) => slides.find((s) => (item.kind === 'video' ? s.video_path === item.path : !s.video_path && s.image_path === item.path));
  async function toggleSlide(item: LookbookItem) {
    const slide = slideOf(item);
    if (slide && !window.confirm('Take this off the homepage slides? It stays in the archives.')) return;
    setBusy(true); setMessage('Saving…');
    try {
      const cover = item.kind === 'video' ? item.poster_path : item.path;
      const r = slide ? await deleteBanner(slide.id) : await saveBanner({
        id: null, title: item.title.slice(0, 80) || 'Hardcore archives', body: '', button_label: 'Open the archives', link: '/archives',
        image_path: cover, video_path: item.kind === 'video' ? item.path : null, background: await archiveColour(cover), focus: 'center', is_active: true,
      });
      setMessage(r.error ?? (slide ? 'Taken off the homepage slides.' : 'Added as the last homepage slide. Change its wording or order under Banner.'));
    } catch { setMessage('No connection. Nothing was changed.'); }
    setBusy(false); router.refresh();
  }
  return (
    <>
      <form onSubmit={add} className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <label><span className="label">Photo or MP4 video</span><input name="file" type="file" required accept="image/*,video/mp4" className="field" /></label>
        <label><span className="label">Title</span><input name="title" required maxLength={200} className="field" /></label>
        <button disabled={busy} className="btn">Add</button>
      </form>
      <p role="status" className="mt-3 min-h-6 text-sm">{message}</p>
      <ul className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
        {items.map((l) => {
          const slide = slideOf(l);
          return (
            <li key={l.id}>
              <ArchiveThumb item={l} />
              <p className="mt-1 text-sm font-medium">{l.title}</p>
              {slide && <p className="text-sm text-smoke"><Link href="/admin/banners" className="link">On homepage{!slide.is_active && ' (hidden)'}</Link></p>}
              <button disabled={busy} onClick={() => toggleSlide(l)} className="btn-line btn-sm mt-2 w-full px-2">{slide ? 'Take off homepage' : 'Add to homepage slides'}</button>
              <button disabled={busy} onClick={() => remove(l)} className="link mt-1 py-1 text-sm">Delete from archives</button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
