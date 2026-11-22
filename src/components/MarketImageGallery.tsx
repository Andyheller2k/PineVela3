import { useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import DashboardOverlay from './DashboardOverlay';
import { optimizeImageDisplayUrl } from '../lib/imageOptimizer';

export default function MarketImageGallery({ imageUrl, additionalImages = [], title, optionImageUrl, optionKey }: {
  imageUrl: string;
  additionalImages?: string[];
  title: string;
  optionImageUrl?: string;
  optionKey?: string | number;
}) {
  const images = [...new Set([imageUrl, ...additionalImages, optionImageUrl || ''].map(url => url?.trim()).filter(Boolean))];
  const preferredPhoto = optionImageUrl?.trim() || images[0];
  const [previewedPhoto, setPreviewedPhoto] = useState<string>();
  const [viewerOpen, setViewerOpen] = useState(false);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const activePhoto = previewedPhoto && images.includes(previewedPhoto) ? previewedPhoto : preferredPhoto;
  const index = images.indexOf(activePhoto);
  const closeViewer = () => setViewerOpen(false);
  const step = (delta: number) => setPreviewedPhoto(images[(index + delta + images.length) % images.length]);

  useLayoutEffect(() => {
    setPreviewedPhoto(undefined);
    setViewerOpen(false);
  }, [optionKey, preferredPhoto]);

  return <div data-market-gallery className="space-y-2">
    <button data-market-gallery-cover type="button" aria-label={`Enlarge ${title}`} disabled={index < 0} onClick={() => setViewerOpen(true)} className="block h-44 sm:h-60 w-full overflow-hidden rounded-2xl border border-blue-100 bg-slate-50">
      <img src={activePhoto || optimizeImageDisplayUrl(null)} alt={title} className="h-full w-full object-contain" decoding="async" />
    </button>
    {images.length > 1 && <div data-market-gallery-thumbnails className="flex flex-wrap gap-2" role="group" aria-label="Listing photographs">
      {images.map((src, i) => <button key={src} type="button"
        aria-label={`Show photograph ${i + 1} of ${title}`} aria-pressed={index === i}
        onClick={() => setPreviewedPhoto(src)}
        className="h-16 w-16 overflow-hidden rounded-lg border border-blue-200 aria-pressed:ring-2 aria-pressed:ring-[var(--pv-link)]">
        <img src={optimizeImageDisplayUrl(src, 192)} alt="" className="h-full w-full object-cover" loading="lazy" />
      </button>)}
    </div>}
    {viewerOpen && index >= 0 && <DashboardOverlay data-image-viewer layer={300} onClose={closeViewer} onKeyDown={event => { if (event.key === 'ArrowLeft') { event.preventDefault(); step(-1); } if (event.key === 'ArrowRight') { event.preventDefault(); step(1); } }} aria-label={`${title} photographs`} className="fixed inset-0 flex flex-col bg-slate-950/95 backdrop-blur-xl text-white">
      <div className="flex items-center justify-between gap-4 p-4"><p className="truncate text-sm">{title} · {index + 1} / {images.length}</p><button type="button" aria-label="Close photographs" onClick={closeViewer} className="rounded-full bg-white/10 p-3"><X className="h-6 w-6" /></button></div>
      <div data-horizontal-gesture="gallery" className="relative flex min-h-0 flex-1 items-center justify-center p-2 sm:p-8" style={{ touchAction: 'pan-y' }} onTouchStart={e => { touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }} onTouchEnd={e => {
        if (!touchStart.current) return;
        const dx = e.changedTouches[0].clientX - touchStart.current.x, dy = e.changedTouches[0].clientY - touchStart.current.y;
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
        touchStart.current = null;
      }}>
        <img src={images[index]} alt={`${title}, photograph ${index + 1}`} className="h-full w-full object-contain" />
        {images.length > 1 && <><button type="button" aria-label="Previous photograph" onClick={() => step(-1)} className="absolute left-3 rounded-full bg-black/50 p-3"><ChevronLeft /></button><button type="button" aria-label="Next photograph" onClick={() => step(1)} className="absolute right-3 rounded-full bg-black/50 p-3"><ChevronRight /></button></>}
      </div>
    </DashboardOverlay>}
  </div>;
}
