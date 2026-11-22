import { useLayoutEffect } from 'react';
import { NATIVE_APP } from '../native/environment';
import '../publicScrollMotion.css';

type Scene = { x: number; y: number; art: boolean; story: boolean; side: number; anchor: Element };
const clamp = (n: number) => Math.max(0, Math.min(1, n));

/** One update per scroll frame, for nearby pieces only. No timed settling,
 * opacity animation or filters. Native screens keep their own presentation. */
export function usePublicScrollMotion(rootSelector: string, targets: string, artworkScrollSelector?: string) {
  useLayoutEffect(() => {
    if (NATIVE_APP || !('IntersectionObserver' in window) || !('ResizeObserver' in window)) return;
    const root = document.querySelector<HTMLElement>(rootSelector);
    if (!root) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)'), forced = matchMedia('(forced-colors: active)');
    const compactStory = matchMedia('(max-width: 640px)');
    const scenes = new Map<HTMLElement, Scene>(), nearby = new Set<HTMLElement>(), dirty = new Set<HTMLElement>();
    const anchors = new Map<Element, Set<HTMLElement>>();
    let frame = 0, disposed = false;
    const schedule = () => { if (!disposed && !frame && !document.hidden) frame = requestAnimationFrame(update); };
    const update = () => {
      frame = 0;
      const disabled = reduced.matches || forced.matches;
      const stackedStory = compactStory.matches;
      const inset = root.matches('.landing-peak-page') ? (root.querySelector('header')?.getBoundingClientRect().height || 0) : 0;
      const height = Math.max(1, innerHeight - inset);
      const scroller = artworkScrollSelector ? root.querySelector<HTMLElement>(artworkScrollSelector) : null;
      const drift = scroller ? clamp(scroller.scrollTop / Math.max(1, scroller.scrollHeight - scroller.clientHeight)) * 18 : 0;
      // Batch geometry reads before writes and remove our previous translation
      // from the measurement. Each story column is a single compositor layer.
      const updates = [...new Set([...nearby, ...dirty])].flatMap(element => {
        const scene = scenes.get(element);
        if (!scene || !element.isConnected) return [];
        if (disabled || element.contains(document.activeElement)) return [{ element, scene, x: 0, y: 0 }];
        const rect = element.getBoundingClientRect();
        if (!rect.width || !rect.height) return [{ element, scene, x: 0, y: 0 }];
        const top = rect.top - scene.y - inset;
        const span = scene.story ? Math.min(rect.height, height * .78) : Math.min(scene.art ? 200 : 100, rect.height * .6 + 24);
        const enter = clamp((height - top - 16) / Math.max(1, span));
        const exit = clamp((top + rect.height - 16) / Math.max(1, span));
        const visible = Math.min(enter, exit);
        if (scene.story && scene.art) {
          const next = scene.anchor.nextElementSibling?.querySelector<HTMLElement>('.company-image-card, .company-copy');
          const nextRect = next?.getBoundingClientRect();
          const nextTop = next && nextRect ? nextRect.top - (scenes.get(next)?.y || 0) - inset : 0;
          const incoming = nextRect ? clamp((height - nextTop - 16) / Math.max(1, Math.min(nextRect.height, height * .78))) : 1 - exit;
          const originalLeft = rect.left - scene.x;
          const outTravel = scene.side < 0 ? originalLeft + rect.width + 40 : innerWidth - originalLeft + 40;
          return [{ element, scene,
            x: scene.side * (Math.min(180, rect.width * .45) * (1 - enter) + outTravel * incoming),
            y: stackedStory ? 0 : Math.max(0, 24 - top) }];
        }
        if (scene.story || scene.art) {
          const travel = scene.story ? (scene.art ? Math.min(180, rect.width * .45) : Math.min(100, rect.width * .25)) : 72;
          return [{ element, scene, x: scene.side * travel * (1 - visible), y: scene.story ? 0 : -drift }];
        }
        return [{ element, scene, x: 0, y: (exit - enter) * 20 }];
      });
      dirty.clear();
      for (const { element, scene, x, y } of updates) {
        const nextX = Math.round(x * 100) / 100, nextY = Math.round(y * 100) / 100;
        if (scene.x !== nextX) element.style.setProperty('--scroll-x', `${nextX}px`);
        if (scene.y !== nextY) element.style.setProperty('--scroll-y', `${nextY}px`);
        scene.x = nextX; scene.y = nextY;
      }
    };
    const refresh = () => { scenes.forEach((_, element) => dirty.add(element)); schedule(); };
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        for (const element of anchors.get(entry.target) || []) {
          if (entry.isIntersecting) nearby.add(element); else nearby.delete(element);
          element.dataset.scrollNearby = String(entry.isIntersecting);
          dirty.add(element);
        }
      }
      schedule();
    }, { rootMargin: '180px 0px' });
    const resize = new ResizeObserver(refresh);
    const register = (node: ParentNode) => {
      const found = [...(node instanceof HTMLElement && node.matches(targets) ? [node] : []), ...node.querySelectorAll<HTMLElement>(targets)];
      for (const element of found) {
        if (scenes.has(element)) continue;
        const art = element.matches('.landing-peak-artwork, .company-image-card, .login-feature-card, .mobile-login-photo');
        const story = element.matches('.company-image-card, .company-copy');
        const side = (element.closest('.company-chapter-reversed') ? 1 : -1) * (story && !art ? -1 : 1);
        const anchor = story ? element.closest('.company-chapter') || element : element;
        scenes.set(element, { art, story, side, anchor, x: 0, y: 0 }); dirty.add(element);
        element.classList.add('public-scroll-item');
        element.style.setProperty('--scroll-x', '0px'); element.style.setProperty('--scroll-y', '0px');
        if (story) element.classList.add('public-scroll-story');
        if (!anchors.has(anchor)) { anchors.set(anchor, new Set()); observer.observe(anchor); }
        anchors.get(anchor)!.add(element); resize.observe(element);
      }
    };
    const clear = (element: HTMLElement) => {
      const anchor = scenes.get(element)?.anchor;
      if (anchor) {
        anchors.get(anchor)?.delete(element);
        if (!anchors.get(anchor)?.size) { observer.unobserve(anchor); anchors.delete(anchor); }
      }
      resize.unobserve(element); nearby.delete(element); dirty.delete(element); scenes.delete(element);
      element.classList.remove('public-scroll-item', 'public-scroll-story'); delete element.dataset.scrollNearby;
      element.style.removeProperty('--scroll-x'); element.style.removeProperty('--scroll-y');
    };
    register(root); root.dataset.publicScroll = 'ready'; resize.observe(root); schedule();
    const mutations = new MutationObserver(records => {
      for (const record of records) for (const node of record.addedNodes) if (node instanceof HTMLElement) register(node);
      for (const element of scenes.keys()) if (!root.contains(element)) clear(element);
      refresh();
    });
    mutations.observe(root, { childList: true, subtree: true });
    document.addEventListener('scroll', schedule, { passive: true, capture: true });
    document.addEventListener('visibilitychange', refresh); root.addEventListener('load', refresh, true);
    root.addEventListener('focusin', refresh); root.addEventListener('focusout', refresh);
    window.addEventListener('resize', refresh, { passive: true }); reduced.addEventListener('change', refresh); forced.addEventListener('change', refresh);
    return () => {
      disposed = true; cancelAnimationFrame(frame); mutations.disconnect(); observer.disconnect(); resize.disconnect();
      document.removeEventListener('scroll', schedule, true); document.removeEventListener('visibilitychange', refresh);
      root.removeEventListener('load', refresh, true); root.removeEventListener('focusin', refresh); root.removeEventListener('focusout', refresh);
      window.removeEventListener('resize', refresh); reduced.removeEventListener('change', refresh); forced.removeEventListener('change', refresh);
      for (const element of scenes.keys()) clear(element);
      delete root.dataset.publicScroll;
    };
  }, [rootSelector, targets, artworkScrollSelector]);
}
