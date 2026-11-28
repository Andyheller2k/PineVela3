import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import type { LandingPartner } from '../../landingPartners';
import { useMotionActivity } from '../hooks/useMotionActivity';
import '../landingPartners.css';

export default function LandingPartners({ partners }: { partners: LandingPartner[] }) {
  const section = useRef<HTMLElement>(null);
  const track = useRef<HTMLUListElement>(null);
  const [overflow, setOverflow] = useState(false);
  const [paused, setPaused] = useState(false);
  useMotionActivity(section);

  useLayoutEffect(() => {
    const list = track.current;
    if (!list) return;
    const measure = () => setOverflow(list.scrollWidth > list.clientWidth + 2);
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    measure();
    return () => observer.disconnect();
  }, [partners.length]);

  const move = useCallback((direction: number) => {
    const list = track.current;
    const first = list?.firstElementChild;
    if (!list || !first) return;
    const max = Math.max(0, list.scrollWidth - list.clientWidth);
    const step = first.getBoundingClientRect().width + (parseFloat(getComputedStyle(list).columnGap) || 0);
    const atEnd = direction > 0 ? list.scrollLeft >= max - 2 : list.scrollLeft <= 2;
    const left = atEnd ? direction > 0 ? 0 : max : list.scrollLeft + direction * step;
    const instant = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)').matches;
    list.scrollTo({ left, behavior: instant ? 'instant' : 'smooth' });
  }, []);

  useEffect(() => {
    if (!overflow || paused) return;
    const timer = window.setInterval(() => {
      const frame = section.current;
      if (frame?.dataset.motionActive === 'true' && !frame.matches(':hover, :focus-within, :active')) move(1);
    }, 4800);
    return () => window.clearInterval(timer);
  }, [move, overflow, paused]);

  return <section id="partners-section" ref={section} aria-labelledby="partners-title" className="landing-partners" data-overflow={overflow}>
    <div className="landing-partners-heading">
      <h2 id="partners-title" tabIndex={-1}>In partnership with</h2>
      {overflow && <div className="landing-partners-controls">
        <button type="button" aria-label="Previous partners" onClick={() => move(-1)}><ChevronLeft size={17} aria-hidden="true" /></button>
        <button type="button" className="landing-partners-play" aria-label={paused ? 'Play partner carousel' : 'Pause partner carousel'} onClick={() => setPaused(value => !value)}>
          {paused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
        </button>
        <button type="button" aria-label="Next partners" onClick={() => move(1)}><ChevronRight size={17} aria-hidden="true" /></button>
      </div>}
    </div>
    <ul ref={track} className="landing-partners-track" aria-label="PineVela partners" tabIndex={overflow ? 0 : undefined}
      onKeyDown={event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        move(event.key === 'ArrowLeft' ? -1 : 1);
      }}>
      {partners.map(partner => <li key={partner.id} className="landing-partner">
        <img src={partner.logoUrl} alt="" width="84" height="84" loading="lazy" decoding="async" />
        <span>{partner.name}</span>
      </li>)}
    </ul>
  </section>;
}
