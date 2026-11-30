import { useEffect, useRef, useState } from 'react';
import '../marketRailPagination.css';

function nearestPage(pages: number[], position: number) {
  return pages.reduce((nearest, start, index) =>
    Math.abs(position - start) < Math.abs(position - pages[nearest]) ? index : nearest, 0);
}

export function useMarketRailPagination<T extends HTMLElement>(itemCount: number, enabled = true) {
  const track = useRef<T>(null);
  const [pages, setPages] = useState([0]);
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    const row = track.current;
    if (!row || !enabled) return;
    const measure = () => {
      const limit = row.scrollWidth - row.clientWidth;
      const starts = [0];
      const first = row.firstElementChild?.getBoundingClientRect().left;
      if (row.clientWidth && limit > 2 && first !== undefined) {
        const positions = Array.from(row.children, child => child.getBoundingClientRect().left - first).reverse();
        while (starts[starts.length - 1] < limit - 2) {
          const last = starts[starts.length - 1];
          const end = last + row.clientWidth;
          const next = positions.find(position => position > last + 2 && position <= end + 2);
          starts.push(Math.min(limit, next ?? end));
        }
      }
      setPages(starts);
      setCurrent(nearestPage(starts, row.scrollLeft));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    measure();
    return () => observer.disconnect();
  }, [itemCount, enabled]);

  return {
    track, count: pages.length, current,
    onScroll: () => { if (track.current) setCurrent(nearestPage(pages, track.current.scrollLeft)); },
    goToPage: (index: number) => track.current?.scrollTo({ left: pages[index],
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }),
  };
}

export function MarketRailDots({ label, count, current, goToPage }: {
  label: string; count: number; current: number; goToPage: (index: number) => void;
}) {
  if (count <= 1) return null;
  return <div className="market-rail-dots" role="group" aria-label={`${label} pages`}>
    {Array.from({ length: count }, (_, index) => <button key={index} type="button"
      aria-current={index === current ? 'true' : undefined} aria-label={`${label} page ${index + 1} of ${count}`}
      onClick={() => goToPage(index)} />)}
  </div>;
}
