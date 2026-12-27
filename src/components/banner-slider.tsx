'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { isDark, mediaUrl } from '@/lib/format';
import type { Banner } from '@/lib/types';

const PHOTO_SECONDS = 6, VIDEO_SECONDS = 12;
const position = (focus: Banner['focus']) => `50% ${{ top: 20, center: 50, bottom: 85 }[focus]}%`;

/** Plays silently while its slide is showing; the cover photo shows until then. */
function SlideVideo({ banner: b, play }: { banner: Banner; play: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current!;
    v.muted = true;
    if (play) v.play().catch(() => {}); // Some phones block it in low-power mode; the cover stays.
    else v.pause();
  }, [play]);
  return <video ref={ref} src={mediaUrl(b.video_path!)} poster={b.image_path ? mediaUrl(b.image_path) : undefined} muted loop playsInline preload="none" aria-hidden tabIndex={-1} className="absolute inset-0 size-full object-cover" style={{ objectPosition: position(b.focus) }} />;
}

export function BannerSlider({ banners }: { banners: Banner[] }) {
  const track = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [held, setHeld] = useState(false);
  const many = banners.length > 1;

  const go = (i: number) => {
    const el = track.current;
    if (el) el.scrollTo({ left: ((i + banners.length) % banners.length) * el.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) setPlaying(false);
  }, []);
  useEffect(() => {
    if (!many || !playing || held) return;
    const timer = setTimeout(() => { if (document.visibilityState === 'visible') go(current + 1); }, (banners[current]?.video_path ? VIDEO_SECONDS : PHOTO_SECONDS) * 1000);
    return () => clearTimeout(timer);
  });

  const dark = isDark(banners[current]?.background ?? '#000000');
  const control = 'grid size-11 place-items-center transition-colors hover:bg-current/15';

  return (
    <section aria-roledescription="carousel" aria-label="Highlights" className="relative"
      onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <div ref={track} onScroll={(e) => setCurrent(Math.min(banners.length - 1, Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth)))}
        className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {banners.map((b, i) => {
          const light = isDark(b.background);
          const Title = i === 0 ? 'h1' : 'h2';
          return (
            <div key={b.id} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${banners.length}`} inert={i !== current}
              className={`relative isolate flex w-full shrink-0 snap-start flex-col overflow-hidden lg:block ${light ? 'on-dark text-white' : 'text-ink'}`} style={{ background: b.background }}>
              <div className="relative aspect-[1080/914] w-full shrink-0 lg:absolute lg:inset-y-0 lg:right-0 lg:aspect-auto lg:w-[62%]">
                {b.video_path ? <SlideVideo banner={b} play={playing && i === current} />
                  : b.image_path && <Image src={mediaUrl(b.image_path)} alt="" fill priority={i === 0} sizes="(min-width:1024px) 62vw, 100vw" className="object-cover" style={{ objectPosition: position(b.focus) }} />}
                <div className="absolute inset-0 bg-gradient-to-t from-(--bg) to-transparent to-35% lg:bg-gradient-to-r lg:to-40%" style={{ '--bg': b.background } as React.CSSProperties} />
              </div>
              <div className="wrap relative -mt-16 pb-20 lg:mt-0 lg:flex lg:h-[min(44rem,82vh)] lg:min-h-[34rem] lg:flex-col lg:justify-center lg:py-16">
                <Title className="display text-[clamp(2.4rem,5.8vw,5.25rem)] break-words lg:max-w-[10ch]">{b.title}</Title>
                {b.body && <p className="mt-5 max-w-sm text-lg">{b.body}</p>}
                {b.button_label && <p className="mt-8"><Link href={b.link} className={`btn ${light ? 'bg-white text-ink hover:bg-steel' : ''}`}>{b.button_label}</Link></p>}
              </div>
            </div>
          );
        })}
      </div>
      {(many || banners[0]?.video_path) && (
        <div className={`pointer-events-none absolute inset-x-0 bottom-3 ${dark ? 'on-dark text-white' : 'text-ink'}`}>
          <div className="wrap"><div className="pointer-events-auto -ml-3 flex w-fit items-center">
            {many && <><button className={control} onClick={() => go(current - 1)} aria-label="Previous slide"><ChevronLeft size={22} /></button>
            <span className="min-w-12 text-center font-medium tabular-nums">{current + 1} / {banners.length}</span>
            <button className={control} onClick={() => go(current + 1)} aria-label="Next slide"><ChevronRight size={22} /></button></>}
            <button className={control} onClick={() => setPlaying(!playing)} aria-label={playing ? 'Stop automatic sliding' : 'Start automatic sliding'}>{playing ? <Pause size={18} /> : <Play size={18} />}</button>
          </div></div>
        </div>
      )}
    </section>
  );
}
