import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { saveNavigationLayout, usesCompactSidebar } from './navigationLayout';

/** Animate replacement rails in the real flex layout and preserve toggle focus. */
export function useSidebarLayout(sidebarId: string) {
  const [compact, setCompact] = useState(usesCompactSidebar);
  const restoreFocus = useRef(false);
  const previousWidth = useRef<number | null>(null);
  const transition = useRef<Animation | null>(null);
  const change = useCallback((next: boolean) => {
    if (next === compact) return;
    const sidebar = document.getElementById(sidebarId);
    // Capture the displayed width before cancelling an interrupted transition.
    previousWidth.current = sidebar?.getClientRects().length ? sidebar.getBoundingClientRect().width : null;
    transition.current?.cancel();
    restoreFocus.current = true;
    setCompact(next);
  }, [compact, sidebarId]);
  useEffect(() => { saveNavigationLayout(compact); }, [compact]);
  useEffect(() => {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const desktop = matchMedia('(min-width: 1024px)');
    const settle = () => {
      const animation = transition.current;
      if ((reduced.matches || !desktop.matches) && animation && animation.playState !== 'idle') animation.finish();
    };
    reduced.addEventListener('change', settle);
    desktop.addEventListener('change', settle);
    return () => {
      reduced.removeEventListener('change', settle);
      desktop.removeEventListener('change', settle);
      transition.current?.cancel();
    };
  }, [sidebarId]);
  useLayoutEffect(() => {
    if (!restoreFocus.current) return;
    restoreFocus.current = false;
    const sidebar = document.getElementById(sidebarId);
    sidebar?.querySelector<HTMLElement>('[data-sidebar-toggle]')?.focus({ preventScroll: true });
    const from = previousWidth.current;
    previousWidth.current = null;
    if (!sidebar?.getClientRects().length || from === null || !matchMedia('(min-width: 1024px)').matches
      || matchMedia('(prefers-reduced-motion: reduce)').matches || typeof sidebar.animate !== 'function') return;
    const to = sidebar.getBoundingClientRect().width;
    if (Math.abs(from - to) < 1) return;
    const style = getComputedStyle(sidebar);
    const contentWidth = sidebar.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
    sidebar.style.setProperty('--pv-sidebar-motion-content-width', `${Math.max(0, contentWidth)}px`);
    sidebar.dataset.sidebarTransitioning = 'true';
    const animation = sidebar.animate([
      { width: `${from}px`, flexBasis: `${from}px` },
      { width: `${to}px`, flexBasis: `${to}px` },
    ], { duration: 280, easing: 'cubic-bezier(.2,.7,.2,1)' });
    animation.id = 'pinevela-sidebar-resize';
    transition.current = animation;
    const clear = () => {
      if (transition.current === animation) {
        transition.current = null;
        delete sidebar.dataset.sidebarTransitioning;
        sidebar.style.removeProperty('--pv-sidebar-motion-content-width');
      }
    };
    void animation.finished.then(clear, clear);
  }, [compact, sidebarId]);
  return [compact, change] as const;
}
