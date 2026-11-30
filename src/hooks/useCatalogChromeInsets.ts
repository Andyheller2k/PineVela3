import { useLayoutEffect, useSyncExternalStore, type RefObject } from 'react';

const narrowLayout = '(max-width: 1023px)';

function subscribeToNarrowLayout(onChange: () => void) {
  const layout = window.matchMedia(narrowLayout);
  layout.addEventListener('change', onChange);
  return () => layout.removeEventListener('change', onChange);
}

export function usePinnedCatalogChrome() {
  return useSyncExternalStore(subscribeToNarrowLayout, () => window.matchMedia(narrowLayout).matches, () => false);
}

/** The toolbar stays outside the mobile scroller so a native overscroll cannot drag it. */
export function useCatalogChromeInsets(
  scroller: RefObject<HTMLElement | null>,
  chrome: RefObject<HTMLElement | null>,
  enabled: boolean,
  pinned: boolean,
) {
  useLayoutEffect(() => {
    const content = scroller.current;
    const controls = chrome.current;
    const shell = content?.parentElement;
    const header = shell?.querySelector<HTMLElement>(':scope > .user-dashboard-header');
    if (!enabled || !content || !controls || !shell || !header) return;

    const safeArea = shell.querySelector<HTMLElement>(':scope > .user-catalog-safe-area');
    const toolbar = controls.querySelector<HTMLElement>('.user-home-toolbar');
    const search = controls.querySelector<HTMLElement>('.user-catalog-search');
    let frame = 0, topInset = 0, introEnd = 0, collapseLimit = 0, headerHeight = 0, applied = -1;

    const updateChrome = () => {
      frame = 0;
      // iOS can report a negative scroll offset while the finger pulls at the top.
      const collapse = Math.min(Math.max(content.scrollTop, 0), collapseLimit);
      if (collapse === applied) return;
      applied = collapse;
      shell.style.setProperty('--user-catalog-collapse', `${collapse}px`);
      header.inert = headerHeight - collapse <= topInset;
      if (toolbar) toolbar.inert = collapseLimit > 0 && collapse >= collapseLimit;
    };

    const measure = () => {
      headerHeight = pinned ? header.offsetHeight : 0;
      topInset = safeArea?.offsetHeight ?? 0;
      introEnd = search
        ? search.getBoundingClientRect().top - controls.getBoundingClientRect().top
        : controls.offsetHeight;
      collapseLimit = pinned ? Math.max(0, headerHeight + introEnd - topInset - 6) : 0;
      shell.style.setProperty('--user-catalog-header-inset', `${headerHeight}px`);
      shell.style.setProperty('--user-market-scroll-inset', `${controls.offsetHeight + headerHeight + 8}px`);
      if (pinned) { applied = -1; updateChrome(); }
    };
    const scheduleChromeUpdate = () => {
      if (!frame) frame = requestAnimationFrame(updateChrome);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(controls, { box: 'border-box' });
    // The platform's safe-area height changes padding, not the content box.
    observer.observe(header, { box: 'border-box' });
    if (safeArea) observer.observe(safeArea);
    if (pinned) content.addEventListener('scroll', scheduleChromeUpdate, { passive: true });
    measure();

    return () => {
      observer.disconnect();
      content.removeEventListener('scroll', scheduleChromeUpdate);
      cancelAnimationFrame(frame);
      if (pinned) {
        header.inert = false;
        if (toolbar) toolbar.inert = false;
      }
      shell.style.removeProperty('--user-catalog-header-inset');
      shell.style.removeProperty('--user-market-scroll-inset');
      shell.style.removeProperty('--user-catalog-collapse');
    };
  }, [scroller, chrome, enabled, pinned]);
}
