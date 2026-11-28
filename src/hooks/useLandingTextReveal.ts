import { useLayoutEffect } from 'react';

const textTargets = [
  '.landing-peak-copy > nav',
  '.public-catalog-heading :is(h2, p)',
  '.company-copy > :is(h2, p)', '.company-paragraphs > p', '.why-us-preview > div',
].join(',');
const welcomeAttribute = 'data-landing-welcome';
const welcomeSessionKey = 'pinevela:landing-welcome-seen';
const carouselAttribute = 'data-landing-carousel';
const typewriterAttribute = 'data-landing-typewriter';
const carouselVisibility = .22;
let hasPlayedWelcome = false;

export function useLandingTextReveal() {
  useLayoutEffect(() => {
    const page = document.querySelector('.landing-peak-page');
    if (!page || !('IntersectionObserver' in window)) return;
    const welcome = page.querySelector('.landing-peak-copy');
    const carousel = page.querySelector('.landing-feature-stage');
    const motion = matchMedia('(prefers-reduced-motion: no-preference) and (forced-colors: none)');
    const scenes = new Map<Element, string>();
    for (const element of page.querySelectorAll(textTargets)) scenes.set(element, 'data-landing-text');
    for (const element of page.querySelectorAll('.company-image-card')) scenes.set(element, 'data-landing-photo');
    if (motion.matches) {
      for (const element of page.querySelectorAll('.landing-typewriter')) scenes.set(element, typewriterAttribute);
    }
    try { hasPlayedWelcome ||= sessionStorage.getItem(welcomeSessionKey) === '1'; } catch { /* Use the in-memory flag. */ }
    if (welcome && motion.matches && !hasPlayedWelcome) scenes.set(welcome, welcomeAttribute);
    if (carousel && motion.matches) scenes.set(carousel, carouselAttribute);

    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const element = entry.target;
        const attribute = scenes.get(element);
        if (attribute === carouselAttribute) {
          if (element.getAttribute(attribute) === 'visible') {
            if (!entry.isIntersecting) finishCarousel();
          } else if (entry.intersectionRatio >= carouselVisibility) {
            element.setAttribute(attribute, 'visible');
          }
          continue;
        }
        if (!entry.isIntersecting || !attribute || (attribute === typewriterAttribute && entry.intersectionRatio < .12)) continue;
        if (attribute === welcomeAttribute) {
          hasPlayedWelcome = true;
          try { sessionStorage.setItem(welcomeSessionKey, '1'); } catch { /* Keep the in-memory flag. */ }
        }
        element.setAttribute(attribute, 'visible');
        observer.unobserve(element);
      }
    }, { threshold: [.12, carouselVisibility] });
    const clearEntrance = (element: Element | null, attribute: string) => {
      if (!element || !scenes.delete(element)) return;
      observer.unobserve(element);
      element.removeAttribute(attribute);
    };
    const finishCarousel = () => clearEntrance(carousel, carouselAttribute);
    const carouselAnimationEnd = (event: AnimationEvent) => {
      if (event.animationName === 'landing-feature-assemble') finishCarousel();
    };
    const carouselFocus = (event: FocusEvent) => {
      if (event.target instanceof HTMLElement && event.target.matches(':focus-visible')) finishCarousel();
    };
    const revealFocusedLabel = (event: FocusEvent) => {
      if (event.target instanceof HTMLElement && event.target.matches('a:focus-visible, button:focus-visible')) {
        clearEntrance(event.target.querySelector('.landing-typewriter'), typewriterAttribute);
      }
    };
    const stopEntrances = () => {
      if (motion.matches) return;
      clearEntrance(welcome, welcomeAttribute);
      finishCarousel();
      for (const [element, attribute] of scenes) {
        if (attribute === typewriterAttribute) clearEntrance(element, attribute);
      }
    };
    for (const [element, attribute] of scenes) {
      element.setAttribute(attribute, 'waiting');
      observer.observe(element);
    }
    carousel?.addEventListener('click', finishCarousel, true);
    carousel?.addEventListener('focusin', carouselFocus);
    carousel?.addEventListener('animationend', carouselAnimationEnd);
    page.addEventListener('focusin', revealFocusedLabel);
    motion.addEventListener('change', stopEntrances);
    return () => {
      observer.disconnect();
      carousel?.removeEventListener('click', finishCarousel, true);
      carousel?.removeEventListener('focusin', carouselFocus);
      carousel?.removeEventListener('animationend', carouselAnimationEnd);
      page.removeEventListener('focusin', revealFocusedLabel);
      motion.removeEventListener('change', stopEntrances);
      for (const [element, attribute] of scenes) element.removeAttribute(attribute);
    };
  }, []);
}
