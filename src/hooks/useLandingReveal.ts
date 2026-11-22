import { usePublicScrollMotion } from './usePublicScrollMotion';
import { useLandingTextReveal } from './useLandingTextReveal';

const targets = [
  '.public-catalog-heading', '.public-catalog-controls', '.landing-benefit',
  '.landing-section-intro h2', '.landing-section-intro .company-eyebrow', '.company-image-card', '.company-copy',
  '.why-us-preview h2', '.why-us-preview p', '.why-us-primary',
  '#footer-section .grid > div', '#footer-section .pt-6',
].join(',');

export function useLandingReveal() {
  usePublicScrollMotion('.landing-peak-page', targets);
  useLandingTextReveal();
}
