'use client';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { mediaUrl } from '@/lib/format';
import type { LookbookItem } from '@/lib/types';

const PHOTO_SECONDS = 5, VIDEO_SECONDS = 12;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Plays silently while it is the slide in the middle of the screen. */
function SlideVideo({ item, play }: { item: LookbookItem; play: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current!;
    v.muted = true;
    if (play) v.play().catch(() => {}); // Some phones block it in low-power mode; the cover stays.
    else v.pause();
  }, [play]);
  return <video ref={ref} src={mediaUrl(item.path)} poster={item.poster_path ? mediaUrl(item.poster_path) : undefined} muted loop playsInline
    preload={item.poster_path ? 'none' : 'metadata'} aria-label={item.title || 'Hardcore video'} className="absolute inset-0 size-full object-cover" />;
}

export function ArchiveSlideshow({ items }: { items: LookbookItem[] }) {
  const track = useRef<HTMLUListElement>(null);
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [held, setHeld] = useState(false);
  const [visible, setVisible] = useState(false);
  const many = items.length > 1;

  const go = (i: number) => {
    const el = track.current, slide = el?.children[(i + items.length) % items.length] as HTMLElement | undefined;
    if (el && slide) el.scrollTo({ left: slide.offsetLeft + slide.offsetWidth / 2 - el.clientWidth / 2, behavior: calm() ? 'instant' : 'smooth' });
  };
  function onScroll() {
    const el = track.current!, middle = el.scrollLeft + el.clientWidth / 2;
    const gaps = [...el.children].map((c) => Math.abs((c as HTMLElement).offsetLeft + (c as HTMLElement).offsetWidth / 2 - middle));
    setCurrent(gaps.indexOf(Math.min(...gaps)));
  }

  useEffect(() => {
    if (calm()) setPlaying(false);
    // Nothing moves or downloads until shoppers scroll down to it.
    const observer = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.35 });
    observer.observe(track.current!);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!many || !playing || held || !visible) return;
    const timer = setTimeout(() => { if (document.visibilityState === 'visible') go(current + 1); }, (items[current]?.kind === 'video' ? VIDEO_SECONDS : PHOTO_SECONDS) * 1000);
    return () => clearTimeout(timer);
  });

  const control = 'grid size-12 place-items-center transition-colors hover:bg-white/15';
  return (
    <div role="group" aria-roledescription="carousel" aria-label="Archives slideshow"
      onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <ul ref={track} onScroll={onScroll} style={{ '--w': 'min(86vw, 55svh, 44rem)' } as React.CSSProperties}
        className="relative flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-[calc(50%-var(--w)/2)] [scrollbar-width:none] sm:gap-5 [&::-webkit-scrollbar]:hidden">
        {items.map((item, i) => (
          <li key={item.id} aria-roledescription="slide" aria-label={`${i + 1} of ${items.length}${item.title && `: ${item.title}`}`}
            onClick={() => i !== current && go(i)} className={`relative aspect-[3/4] w-(--w) shrink-0 snap-center overflow-hidden bg-white/5 transition-opacity duration-500 ${i === current ? '' : 'cursor-pointer opacity-45'}`}>
            {item.kind === 'video' ? <SlideVideo item={item} play={playing && visible && i === current} />
              : <Image src={mediaUrl(item.path)} alt={item.title} fill sizes="(min-width:1024px) 44rem, 86vw" className="object-cover" />}
          </li>
        ))}
      </ul>
      <div className="wrap mt-4 flex min-h-14 items-center justify-between gap-4">
        <p className="min-w-0 leading-snug font-medium sm:text-lg">{items[current]?.title}</p>
        <div className="-mr-3 flex shrink-0 items-center">
          {many && <><button className={control} onClick={() => go(current - 1)} aria-label="Previous moment"><ChevronLeft size={24} /></button>
            <span className="min-w-14 text-center font-medium tabular-nums">{current + 1} of {items.length}</span>
            <button className={control} onClick={() => go(current + 1)} aria-label="Next moment"><ChevronRight size={24} /></button></>}
          <button className={control} onClick={() => setPlaying(!playing)} aria-label={playing ? 'Stop the slideshow' : 'Play the slideshow'}>{playing ? <Pause size={20} /> : <Play size={20} />}</button>
        </div>
      </div>
    </div>
  );
}
