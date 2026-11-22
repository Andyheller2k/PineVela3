import { useLayoutEffect } from 'react';

const textTargets = [
  '.landing-peak-copy > :is(h1, p)', '.landing-features > h2',
  '.public-catalog-heading :is(h2, p)', '.landing-section-intro', '.landing-benefit > :is(h3, p)',
  '.company-copy > :is(h2, p)', '.company-paragraphs > p', '.why-us-preview > div',
  '#footer-section :is(h5, p)',
].join(',');

export function useLandingTextReveal() {
  useLayoutEffect(() => {
    const page = document.querySelector('.landing-peak-page');
    if (!page || !('IntersectionObserver' in window)) return;
    const copy = page.querySelectorAll(textTargets);
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.setAttribute('data-landing-text', 'visible');
        observer.unobserve(entry.target);
      }
    }, { threshold: .12 });
    for (const element of copy) {
      element.setAttribute('data-landing-text', 'waiting');
      observer.observe(element);
    }
    return () => {
      observer.disconnect();
      for (const element of copy) element.removeAttribute('data-landing-text');
    };
  }, []);
}
