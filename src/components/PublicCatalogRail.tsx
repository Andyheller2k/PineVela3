import { Children, isValidElement, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMotionActivity } from '../hooks/useMotionActivity';
import { NATIVE_APP } from '../native/environment';
import '../publicCatalogOrbit.css';

export default function PublicCatalogRail({ label, children, orbit = false }: { label: string; children: ReactNode; orbit?: boolean }) {
  const root = useRef<HTMLDivElement>(null), track = useRef<HTMLDivElement>(null);
  const items = Children.toArray(children), looping = orbit && !NATIVE_APP && items.length > 1;
  const [keyboard, setKeyboard] = useState(false);
  const [edges, setEdges] = useState({ previous: false, next: false });
  useMotionActivity(root);
  useLayoutEffect(() => {
    const element = track.current;
    if (!element) return;
    const update = () => {
      if (looping) {
        const width = element.clientWidth;
        const cardWidth = Math.min(width, Math.max(208, (width - 28) / 3));
        const travel = Math.max(width + cardWidth + 28, items.length * (cardWidth + 14));
        root.current?.style.setProperty('--catalog-width', `${width}px`);
        root.current?.style.setProperty('--catalog-card-width', `${cardWidth}px`);
        root.current?.style.setProperty('--catalog-loop-end', `${width + 14 - travel}px`);
        root.current?.style.setProperty('--catalog-duration', `${Math.max(48000, Math.ceil(travel / 22 * 1000))}ms`);
      }
      const previous = looping || element.scrollLeft > 2;
      const next = looping || element.scrollLeft + element.clientWidth < element.scrollWidth - 2;
      setEdges(current => current.previous === previous && current.next === next ? current : { previous, next });
    };
    const resize = new ResizeObserver(update);
    resize.observe(element);
    for (const child of element.children) resize.observe(child);
    element.addEventListener('scroll', update, { passive: true }); update();
    return () => { resize.disconnect(); element.removeEventListener('scroll', update); };
  }, [children, looping, items.length]);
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
    element.scrollTo({ left: next ?? (direction > 0 ? max : 0), behavior: 'instant' });
  };
  return <div ref={root} className="public-catalog-rail" data-public-catalog-rail data-can-previous={edges.previous} data-can-next={edges.next}
    data-catalog-orbit={looping || undefined} data-orbit-direction={label === 'PineResidence' ? 'right' : 'left'} data-orbit-keyboard={keyboard}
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
    {(edges.previous || edges.next) && <div className="public-catalog-controls">
      <button type="button" aria-label={`Previous ${label} listings`} disabled={!edges.previous} onClick={() => move(-1)}><ChevronLeft size={18} aria-hidden="true" /></button>
      <button type="button" aria-label={`Next ${label} listings`} disabled={!edges.next} onClick={() => move(1)}><ChevronRight size={18} aria-hidden="true" /></button>
    </div>}
  </div>;
}
