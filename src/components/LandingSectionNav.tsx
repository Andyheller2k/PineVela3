import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { scrollToPublicSection } from '../lib/scrollToPublicSection';
import { companySections } from './companyStoryContent';
import '../landingSectionNav.css';

const sectionsWithPartners = [
  { id: 'welcome-section', label: 'Welcome' },
  { id: 'features-section', label: 'Explore PineVela' },
  { id: 'catalogs-section', label: 'Market & Residences' },
  { id: 'benefits', label: 'Everything feels closer' },
  { id: 'partners-section', label: 'Partners' },
  ...companySections.map(({ id, title }) => ({ id: `story-${id}`, label: title })),
  { id: 'why-us-section', label: 'Why choose PineVela?' },
  { id: 'footer-section', label: 'Footer' },
];

function measureScrollStops(sections: HTMLElement[]) {
  const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  if (maxScroll === 0) return [];

  const stops = sections.map(section => {
    const margin = parseFloat(getComputedStyle(section).scrollMarginTop) || 0;
    return Math.max(0, section.getBoundingClientRect().top + window.scrollY - margin);
  });
  stops[0] = 0;
  const footer = stops[stops.length - 1];
  if (footer <= maxScroll) return stops;

  // Fit the last stops into the final viewport so each remains reachable.
  const tail = Math.max(0, maxScroll - window.innerHeight);
  const scale = (maxScroll - tail) / (footer - tail);
  return stops.map(stop => stop > tail ? tail + (stop - tail) * scale : stop);
}

export default function LandingSectionNav({ showPartners }: { showPartners: boolean }) {
  const links = useMemo(() => sectionsWithPartners.filter(section => showPartners || section.id !== 'partners-section'), [showPartners]);
  const [active, setActive] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const fill = useRef<HTMLSpanElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const scrollStops = useRef<number[]>([]);

  useEffect(() => {
    const desktop = matchMedia('(min-width: 1024px)');
    let stopTracking: (() => void) | undefined;

    const syncDesktop = () => {
      stopTracking?.();
      const bar = fill.current;
      if (!desktop.matches || !bar) return;
      const sections = links.map(({ id }) => document.getElementById(id)).filter(section => section !== null);
      if (sections.length !== links.length) return;

      let measure = true;
      let selected = -1;
      let lastFill = -1;
      let frame = 0;
      const update = () => {
        frame = 0;
        if (measure) {
          scrollStops.current = measureScrollStops(sections);
          measure = false;
        }
        const stops = scrollStops.current;
        const y = Math.max(0, window.scrollY);
        const next = stops.findIndex(stop => stop > y + 1);
        const index = next < 0 ? Math.max(0, stops.length - 1) : Math.max(0, next - 1);
        const fraction = next > index ? Math.max(0, (y - stops[index]) / (stops[next] - stops[index])) : 0;
        const progress = Math.round((index + fraction) / (links.length - 1) * 1000) / 1000;
        if (progress !== lastFill) {
          bar.style.transform = `scaleY(${progress})`;
          lastFill = progress;
        }
        if (index !== selected) {
          setActive(index);
          selected = index;
        }
      };
      const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
      const invalidate = () => { measure = true; schedule(); };
      const resize = new ResizeObserver(invalidate);
      sections.forEach(section => resize.observe(section));
      const header = document.getElementById('public-header');
      if (header) resize.observe(header);
      window.addEventListener('scroll', schedule, { passive: true });
      window.addEventListener('resize', invalidate, { passive: true });
      schedule();

      stopTracking = () => {
        resize.disconnect();
        cancelAnimationFrame(frame);
        window.removeEventListener('scroll', schedule);
        window.removeEventListener('resize', invalidate);
        scrollStops.current = [];
        bar.style.removeProperty('transform');
        stopTracking = undefined;
      };
    };

    syncDesktop();
    desktop.addEventListener('change', syncDesktop);
    return () => {
      desktop.removeEventListener('change', syncDesktop);
      stopTracking?.();
    };
  }, [links]);

  return (
    <nav className="landing-section-nav" aria-label="Landing page sections" data-expanded={expanded}
      onKeyDown={event => {
        if (event.key === 'Escape' && expanded) {
          setExpanded(false);
          toggle.current?.focus();
        }
      }}>
      <button ref={toggle} type="button" className="landing-section-nav-toggle"
        aria-label={expanded ? 'Hide section names' : 'Show section names'}
        aria-expanded={expanded} aria-controls="landing-section-links"
        onClick={() => setExpanded(value => !value)}>
        {expanded ? <ChevronRight size={16} aria-hidden="true" /> : <ChevronLeft size={16} aria-hidden="true" />}
      </button>
      <div className="landing-section-nav-track">
        <span ref={fill} className="landing-section-nav-fill" aria-hidden="true" />
        <ol id="landing-section-links">
          {links.map(({ id, label }, index) => (
            <li key={id}>
              <button type="button" className="landing-section-nav-point" aria-label={label}
                aria-current={active === index ? 'location' : undefined}
                title={expanded ? undefined : label}
                onClick={() => scrollToPublicSection(id, 'smooth', scrollStops.current[index])}>
                <span className="landing-section-nav-label" aria-hidden="true">{label}</span>
                <span className="landing-section-nav-dot" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ol>
      </div>
    </nav>
  );
}
