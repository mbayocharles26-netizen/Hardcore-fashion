/** Makes a phone photo small enough to upload quickly. Also applies its rotation and drops location data. */
export async function shrinkImage(file: File, type: 'image/jpeg' | 'image/webp' = 'image/jpeg', max = 1600): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d')!;
  if (type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not read image'))), type, 0.85));
}

/** Average colour of a photo's left edge, so it blends into the text side of a banner. */
export async function edgeColour(photo: Blob) {
  const bitmap = await createImageBitmap(photo);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bitmap, 0, 0, Math.max(1, bitmap.width * 0.03), bitmap.height, 0, 0, 1, 1);
  bitmap.close();
  return `#${[...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

/** A still from early in the video, used as its cover. */
export async function videoCover(file: File): Promise<Blob> {
  const video = document.createElement('video');
  const url = URL.createObjectURL(file);
  try {
    video.muted = true; video.playsInline = true; video.preload = 'auto'; video.src = url;
    const wait = (event: string) => new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Video took too long')), 15_000);
      video.addEventListener(event, () => { clearTimeout(timer); resolve(); }, { once: true });
      video.addEventListener('error', () => { clearTimeout(timer); reject(new Error('Could not read video')); }, { once: true });
    });
    await wait('loadeddata');
    const seeked = wait('seeked');
    video.currentTime = Math.min(1, video.duration / 2);
    await seeked;
    const scale = Math.min(1, 1600 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not read video'))), 'image/webp', 0.82));
  } finally { URL.revokeObjectURL(url); }
}
