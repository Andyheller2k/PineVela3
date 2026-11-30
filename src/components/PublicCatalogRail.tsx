import { Children, isValidElement, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMotionActivity } from '../hooks/useMotionActivity';
import { NATIVE_APP } from '../native/environment';
import '../publicCatalogOrbit.css';

export default function PublicCatalogRail({ label, children, orbit = false, compact = false }: { label: string; children: ReactNode; orbit?: boolean; compact?: boolean }) {
  const root = useRef<HTMLDivElement>(null), track = useRef<HTMLDivElement>(null);
  const items = Children.toArray(children), orbitEnabled = orbit && !NATIVE_APP && items.length > 1;
  const [canFillLoop, setCanFillLoop] = useState(false);
  const looping = orbitEnabled && (!compact || canFillLoop);
  const [keyboard, setKeyboard] = useState(false);
  const [edges, setEdges] = useState({ previous: false, next: false });
  const canGoPrevious = looping || edges.previous, canGoNext = looping || edges.next;
  useMotionActivity(root);
  useEffect(() => {
    const element = track.current;
    if (!element) return;
    let measuredWidth = -1;
    const updateEdges = (width: number) => {
      const previous = element.scrollLeft > 2;
      const next = element.scrollLeft + width < element.scrollWidth - 2;
      setEdges(current => current.previous === previous && current.next === next ? current : { previous, next });
    };
    // Read the track width from the observer's completed layout instead of
    // forcing document layout when React mounts the cards mid-scroll.
    const resize = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      if (!looping) updateEdges(width);
      if (!orbitEnabled) return;
      if (!width || width === measuredWidth) return;
      measuredWidth = width;
      const gap = compact ? 8 : 14;
      const suggestedWidth = (width - 2 * gap) / 3;
      const cardWidth = compact
        ? Math.min(width, Math.max(152, Math.min(236, suggestedWidth)))
        : Math.min(width, Math.max(208, suggestedWidth));
      const span = items.length * (cardWidth + gap);
      // With too few real cards, a loop would expose a large empty gap. Keep
      // those cards side by side, with manual scrolling if they overflow.
      if (compact) setCanFillLoop(span >= width + cardWidth);
      const travel = compact ? span : Math.max(width + cardWidth + 28, span);
      root.current?.style.setProperty('--catalog-width', `${width}px`);
      root.current?.style.setProperty('--catalog-card-width', `${cardWidth}px`);
      if (compact) root.current?.style.setProperty('--catalog-loop-start', `${travel - cardWidth}px`);
      root.current?.style.setProperty('--catalog-loop-end', `${compact ? -cardWidth : width + 14 - travel}px`);
      root.current?.style.setProperty('--catalog-duration', `${Math.max(48000, Math.ceil(travel / 22 * 1000))}ms`);
    });
    resize.observe(element);
    const onScroll = () => updateEdges(element.clientWidth);
    if (!looping) element.addEventListener('scroll', onScroll, { passive: true });
    return () => { resize.disconnect(); element.removeEventListener('scroll', onScroll); };
  }, [compact, looping, orbitEnabled, items.length]);
  const move = (direction: number) => {
    const element = track.current;
    if (!element) return;
    if (looping && !keyboard && !matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)').matches) {
      const duration = parseFloat(root.current?.style.getPropertyValue('--catalog-duration') || '48000');
      const delta = duration / items.length * direction * (label === 'PineResidence' ? -1 : 1);
      for (const card of element.children) for (const animation of card.getAnimations()) {
        if ((animation as CSSAnimation).animationName !== 'public-catalog-orbit') continue;
        animation.currentTime = ((Number(animation.currentTime || 0) + delta) % duration + duration) % duration;
      }
      return;
    }
    const max = Math.max(0, element.scrollWidth - element.clientWidth);
    const first = element.firstElementChild as HTMLElement | null;
    const step = (first?.offsetWidth || element.clientWidth) + (parseFloat(getComputedStyle(element).columnGap) || 0);
    const positions = [0, ...Array.from(element.children, child => Math.min(max, (child as HTMLElement).offsetLeft - (first?.offsetLeft || 0))), max];
    const next = direction > 0 ? positions.find(left => left >= element.scrollLeft + step - 2)
      : positions.reverse().find(left => left <= element.scrollLeft - step + 2);
    const staticMotion = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)').matches;
    element.scrollTo({ left: next ?? (direction > 0 ? max : 0), behavior: staticMotion ? 'instant' : 'smooth' });
  };
  return <div ref={root} className="public-catalog-rail" data-public-catalog-rail data-can-previous={canGoPrevious} data-can-next={canGoNext}
    data-catalog-orbit={looping || undefined} data-compact-catalog-rail={compact || undefined}
    data-orbit-direction={label === 'PineResidence' ? 'right' : 'left'} data-orbit-keyboard={keyboard}
    style={{ '--catalog-count': items.length } as CSSProperties}
    onFocusCapture={event => { if (looping && event.target instanceof HTMLElement && event.target.matches(':focus-visible')) setKeyboard(true); }}
    onBlurCapture={event => { if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) { setKeyboard(false); if (looping && track.current) track.current.scrollLeft = 0; } }}>
    <div ref={track} className={`public-catalog-track${looping ? ' public-catalog-orbit-track' : ''}`} role="region" aria-label={`${label} listings`} tabIndex={0}
      onKeyDown={event => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); move(event.key === 'ArrowLeft' ? -1 : 1); }
        else if (event.key === 'Home' || event.key === 'End') {
          event.preventDefault(); track.current?.scrollTo({ left: event.key === 'Home' ? 0 : track.current.scrollWidth, behavior: 'instant' });
        }
      }}>
      {looping ? items.map((child, index) => <div key={isValidElement(child) ? child.key ?? index : index} data-catalog-orbit-card
        style={{ '--catalog-index': index } as CSSProperties}>{child}</div>) : children}
    </div>
    {(canGoPrevious || canGoNext) && <div className="public-catalog-controls">
      <button type="button" aria-label={`Previous ${label} listings`} disabled={!canGoPrevious} onClick={() => move(-1)}><ChevronLeft size={18} aria-hidden="true" /></button>
      <button type="button" aria-label={`Next ${label} listings`} disabled={!canGoNext} onClick={() => move(1)}><ChevronRight size={18} aria-hidden="true" /></button>
    </div>}
  </div>;
}
