import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import login from '../../assets/marketing-artwork/login-market.webp';
import { useMotionActivity } from '../hooks/useMotionActivity';
import '../artworkLayers.css';

type Variant = 'login';
type Piece = { name: string; path: string; duration: number; phase: number; dx: number; dy: number; turn: number };

// These paths select pixels from the supplied PNGs, including their original
// wording. The subject is never translated or scaled separately.
const pieces: Record<Variant, Piece[]> = {
  login: [
    { name: 'heart', path: 'M197 336 L233 328 Q254 328 260 348 L272 382 Q279 406 254 414 L243 427 L228 414 L205 419 Q185 421 178 398 L166 367 Q160 346 181 340 Z', duration: 5.9, phase: -1.3, dx: -1, dy: -7, turn: -1.5 },
    { name: 'coin', path: 'M136 557 C159 549 195 576 207 608 C219 638 205 662 179 657 C153 651 124 628 115 604 C105 580 112 563 136 557 Z', duration: 6.5, phase: -2.8, dx: 2, dy: -7, turn: 2 },
    { name: 'chat', path: 'M937 395 Q958 388 976 403 L1011 435 Q1030 453 1014 476 L999 497 Q985 513 966 503 L946 491 L919 499 L922 479 Q904 476 896 463 Q890 448 902 431 L921 407 Q927 398 937 395 Z', duration: 6.9, phase: -.8, dx: 2, dy: -6, turn: 1.5 },
  ],
};
const centers: Record<Variant, Record<string, [number, number]>> = {
  login: { heart: [220, 375], coin: [160, 607], chat: [960, 451] },
};

/** Progressive enhancement: the ordinary image remains the accessible fallback. */
export default function ArtworkLayers({ variant, sourceUrl }: { variant: Variant; sourceUrl?: string }) {
  const ref = useRef<SVGSVGElement>(null);
  const id = 'art-' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [ready, setReady] = useState(false);
  const [allowed, setAllowed] = useState(() => typeof window !== 'undefined' && !window.matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)').matches);
  const source = sourceUrl || login;
  const width = 1122;
  const height = 1402;
  useMotionActivity(ref);

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
    const sync = () => setAllowed(!preference.matches);
    preference.addEventListener('change', sync);
    sync();
    return () => preference.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    let active = true;
    setReady(false);
    if (!allowed) return;
    const images = [source].map(url => {
      const image = new Image();
      const promise = new Promise<void>((resolve, reject) => {
        image.onload = () => {
          if (typeof image.decode === 'function') void image.decode().then(() => resolve(), reject);
          else resolve();
        };
        image.onerror = () => reject();
      });
      image.src = url;
      return { image, promise };
    });
    void Promise.all(images.map(item => item.promise)).then(() => { if (active) setReady(true); }).catch(() => { /* Keep the complete original on failure. */ });
    return () => { active = false; images.forEach(({ image }) => { image.onload = image.onerror = null; }); };
  }, [allowed, source, variant]);

  useEffect(() => {
    const parent = ref.current?.parentElement;
    if (ready && allowed) parent?.setAttribute('data-artwork-layered', 'true');
    else parent?.removeAttribute('data-artwork-layered');
    return () => parent?.removeAttribute('data-artwork-layered');
  }, [ready, allowed]);

  return <svg ref={ref} className="artwork-layers" data-artwork-layers={variant} data-motion-ready={ready && allowed}
    viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
    <defs>
      <mask id={id + '-base'} maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={height}>
        <rect width={width} height={height} fill="white" />
        {pieces[variant].map(piece => <path key={piece.name} d={piece.path} fill="black" />)}
      </mask>
      {pieces[variant].map(piece => <clipPath key={piece.name} id={id + '-' + piece.name} clipPathUnits="userSpaceOnUse"><path d={piece.path} /></clipPath>)}
    </defs>
    <image data-artwork-base="true" href={allowed ? source : undefined} width={width} height={height} mask={`url(#${id}-base)`} />
    {pieces[variant].map(piece => <g key={piece.name} className="artwork-layer" data-artwork-layer={piece.name}
      style={{ '--art-dx': `${piece.dx * 2.5}px`, '--art-dy': `${piece.dy * 2.5}px`, '--art-turn': `${piece.turn * 1.5}deg`, transformOrigin: centers[variant][piece.name].map(value => `${value}px`).join(' '), animationDuration: `${piece.duration}s`, animationDelay: `${piece.phase}s` } as CSSProperties}>
      <image href={allowed ? source : undefined} width={width} height={height} clipPath={`url(#${id}-${piece.name})`} />
    </g>)}
  </svg>;
}
