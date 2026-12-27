'use client';
import Image from 'next/image';
import { Play } from 'lucide-react';
import { mediaUrl } from '@/lib/format';
import { edgeColour } from '@/lib/shrink-image';
import type { LookbookItem } from '@/lib/types';

export function ArchiveThumb({ item }: { item: LookbookItem }) {
  const cover = item.kind === 'video' ? item.poster_path : item.path;
  return (
    <span className="relative block aspect-[3/4] overflow-hidden bg-mist">
      {cover ? <Image src={mediaUrl(cover)} alt="" fill sizes="200px" className="object-cover" />
        : <video src={mediaUrl(item.path)} muted playsInline preload="metadata" className="size-full object-cover" />}
      {item.kind === 'video' && <span className="absolute bottom-0 left-0 flex items-center gap-1 bg-ink px-2 py-1 text-xs font-medium text-white"><Play size={11} fill="currentColor" />Video</span>}
    </span>
  );
}

/** Background colour that suits an archive photo or video cover. */
export async function archiveColour(cover: string | null) {
  try {
    if (!cover) return '#0c0d0e';
    return await edgeColour(await (await fetch(mediaUrl(cover))).blob());
  } catch { return '#0c0d0e'; }
}
