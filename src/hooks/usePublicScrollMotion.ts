import { useLayoutEffect } from 'react';
import { NATIVE_APP } from '../native/environment';
import '../publicScrollMotion.css';

type Scene = {
  x: number; y: number; alpha: number; art: boolean; story: boolean; benefit: boolean; side: number;
  anchor: Element;
};
type SceneUpdate = { element: HTMLElement; scene: Scene; x: number; y: number; alpha?: number };
type LayoutBox = Pick<DOMRect, 'top' | 'left' | 'width' | 'height'>;
const clamp = (n: number) => Math.max(0, Math.min(1, n));

function viewportReveal(top: number, boxHeight: number, height: number, fraction: number) {
  const span = Math.max(1, Math.min(boxHeight * fraction, height * .55));
  const progress = clamp(Math.min(height - top, top + boxHeight) / span);
  return progress * progress * (3 - 2 * progress);
}

/** Update nearby scenes at most once per scroll frame. */
export function usePublicScrollMotion(rootSelector: string, targets: string) {
  useLayoutEffect(() => {
    if (NATIVE_APP || !('IntersectionObserver' in window) || !('ResizeObserver' in window)) return;
    const root = document.querySelector<HTMLElement>(rootSelector);
    if (!root) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)'), forced = matchMedia('(forced-colors: active)');
    const compactStory = matchMedia('(max-width: 640px)');
    const landing = root.classList.contains('landing-peak-page');
    const header = landing ? root.querySelector('header') : null;
    const scenes = new Map<HTMLElement, Scene>(), nearby = new Set<HTMLElement>(), dirty = new Set<HTMLElement>();
    const anchors = new Map<Element, Set<HTMLElement>>();
    const layout = new Map<Element, LayoutBox>();
    let frame = 0, disposed = false;
    const schedule = () => {
      if (!disposed && !frame && !document.hidden && (nearby.size || dirty.size)) frame = requestAnimationFrame(update);
    };
    const update = () => {
      frame = 0;
      const disabled = reduced.matches || forced.matches;
      if (disabled && !dirty.size) return;
      const stackedStory = compactStory.matches;
      const { scrollX, scrollY } = window;
      // Save the landing page's flow positions until its layout changes.
      const measure = (element: Element): LayoutBox => {
        const cached = layout.get(element);
        if (cached) return cached;
        const rect = element.getBoundingClientRect();
        const scene = element instanceof HTMLElement ? scenes.get(element) : undefined;
        const box = { top: rect.top + scrollY - (scene?.y || 0), left: rect.left + scrollX - (scene?.x || 0),
          width: rect.width, height: rect.height };
        if (landing) layout.set(element, box);
        return box;
      };
      const inset = header && !disabled ? measure(header).height : 0;
      const height = Math.max(1, innerHeight - inset);
      const focused = document.activeElement;
      // Batch geometry reads before writing the new offsets.
      const updates = [...new Set([...nearby, ...dirty])].flatMap<SceneUpdate>(element => {
        const scene = scenes.get(element);
        if (!scene || !element.isConnected) return [];
        if (disabled || element.contains(focused)) return [{ element, scene, x: 0, y: 0 }];
        const rect = measure(element);
        if (!rect.width || !rect.height) return [{ element, scene, x: 0, y: 0 }];
        const top = rect.top - scrollY - inset;
        if (scene.benefit) return [{ element, scene, x: 0, y: 0, alpha: viewportReveal(top, rect.height, height, .7) }];
        const span = scene.story ? Math.min(rect.height, height * .78) : Math.min(scene.art ? 200 : 100, rect.height * .6 + 24);
        const enter = clamp((height - top - 16) / Math.max(1, span));
        const exit = clamp((top + rect.height - 16) / Math.max(1, span));
        const visible = Math.min(enter, exit);
        if (scene.story && scene.art) {
          const next = scene.anchor.nextElementSibling?.querySelector<HTMLElement>('.company-image-card, .company-copy');
          const nextRect = next ? measure(next) : undefined;
          const nextTop = nextRect ? nextRect.top - scrollY - inset : 0;
          const incoming = nextRect ? clamp((height - nextTop - 16) / Math.max(1, Math.min(nextRect.height, height * .78))) : 1 - exit;
          const originalLeft = rect.left - scrollX;
          const outTravel = scene.side < 0 ? originalLeft + rect.width + 40 : innerWidth - originalLeft + 40;
          return [{ element, scene,
            x: scene.side * (Math.min(180, rect.width * .45) * (1 - enter) + outTravel * incoming),
            y: stackedStory ? 0 : Math.max(0, 24 - top) }];
        }
        if (scene.story || scene.art) {
          const travel = scene.story ? (scene.art ? Math.min(180, rect.width * .45) : Math.min(100, rect.width * .25)) : 72;
          return [{ element, scene, x: scene.side * travel * (1 - visible), y: 0 }];
        }
        return [{ element, scene, x: 0, y: (exit - enter) * 20 }];
      });
      dirty.clear();
      for (const { element, scene, x, y, alpha = 1 } of updates) {
        const nextX = Math.round(x * 100) / 100, nextY = Math.round(y * 100) / 100;
        if (scene.x !== nextX) element.style.setProperty('--scroll-x', `${nextX}px`);
        if (scene.y !== nextY) element.style.setProperty('--scroll-y', `${nextY}px`);
        if (scene.alpha !== alpha) element.style.setProperty('--scroll-alpha', String(alpha));
        scene.x = nextX; scene.y = nextY;
        scene.alpha = alpha;
      }
    };
    const refresh = () => { scenes.forEach((_, element) => dirty.add(element)); schedule(); };
    // Recompute geometry for the current viewport. Offscreen scenes are measured
    // when their anchors enter range, so image loads do not remeasure the full page.
    const invalidate = () => { layout.clear(); schedule(); };
    const resetMotion = () => { layout.clear(); refresh(); };
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        for (const element of anchors.get(entry.target) || []) {
          const wasNearby = nearby.has(element);
          if (entry.isIntersecting) nearby.add(element); else nearby.delete(element);
          element.dataset.scrollNearby = String(entry.isIntersecting);
          if (entry.isIntersecting || wasNearby) dirty.add(element);
        }
      }
      schedule();
    }, { rootMargin: '180px 0px' });
    const resize = new ResizeObserver(invalidate);
    const register = (node: ParentNode) => {
      const found = [...(node instanceof HTMLElement && node.matches(targets) ? [node] : []), ...node.querySelectorAll<HTMLElement>(targets)];
      for (const element of found) {
        if (scenes.has(element)) continue;
        const art = element.matches('.landing-peak-artwork, .company-image-card, .login-feature-card, .mobile-login-photo');
        const story = element.matches('.company-image-card, .company-copy');
        const benefit = element.matches('.landing-benefit');
        const side = (element.closest('.company-chapter-reversed') ? 1 : -1) * (story && !art ? -1 : 1);
        const anchor = story ? element.closest('.company-chapter') || element : element;
        scenes.set(element, { art, story, benefit, side, anchor, x: 0, y: 0, alpha: 1 }); dirty.add(element);
        element.classList.add('public-scroll-item');
        element.style.setProperty('--scroll-x', '0px'); element.style.setProperty('--scroll-y', '0px');
        if (story) element.classList.add('public-scroll-story');
        if (!anchors.has(anchor)) {
          anchors.set(anchor, new Set());
          observer.observe(anchor);
        }
        anchors.get(anchor)!.add(element);
        resize.observe(element);
      }
    };
    const clear = (element: HTMLElement) => {
      const anchor = scenes.get(element)?.anchor;
      if (anchor) {
        anchors.get(anchor)?.delete(element);
        if (!anchors.get(anchor)?.size) {
          observer.unobserve(anchor);
          anchors.delete(anchor);
        }
      }
      resize.unobserve(element); nearby.delete(element); dirty.delete(element); scenes.delete(element);
      element.classList.remove('public-scroll-item', 'public-scroll-story'); delete element.dataset.scrollNearby;
      element.style.removeProperty('--scroll-x'); element.style.removeProperty('--scroll-y'); element.style.removeProperty('--scroll-alpha');
    };
    register(root); root.dataset.publicScroll = 'ready'; resize.observe(root);
    if (header) resize.observe(header);
    schedule();
    const mutations = new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) if (node instanceof HTMLElement) register(node);
      }
      for (const element of scenes.keys()) if (!root.contains(element)) clear(element);
      invalidate();
    });
    mutations.observe(root, { childList: true, subtree: true });
    window.addEventListener('scroll', schedule, { passive: true });
    document.addEventListener('visibilitychange', invalidate); root.addEventListener('load', invalidate, true);
    root.addEventListener('focusin', refresh); root.addEventListener('focusout', refresh);
    window.addEventListener('resize', invalidate, { passive: true }); reduced.addEventListener('change', resetMotion); forced.addEventListener('change', resetMotion);
    return () => {
      disposed = true; cancelAnimationFrame(frame); mutations.disconnect(); observer.disconnect(); resize.disconnect();
      window.removeEventListener('scroll', schedule); document.removeEventListener('visibilitychange', invalidate);
      root.removeEventListener('load', invalidate, true); root.removeEventListener('focusin', refresh); root.removeEventListener('focusout', refresh);
      window.removeEventListener('resize', invalidate); reduced.removeEventListener('change', resetMotion); forced.removeEventListener('change', resetMotion);
      for (const element of scenes.keys()) clear(element);
      delete root.dataset.publicScroll;
    };
  }, [rootSelector, targets]);
}
