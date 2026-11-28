export function scrollToPublicSection(id: string, behavior: ScrollBehavior = 'smooth', top?: number) {
  const section = document.getElementById(id);
  if (!section) return;
  const staticMotion = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)').matches;
  const scrollBehavior = staticMotion ? 'instant' : behavior;
  (section.querySelector<HTMLElement>('h1, h2') || section).focus({ preventScroll: true });
  if (top === undefined) section.scrollIntoView({ behavior: scrollBehavior, block: 'start' });
  else window.scrollTo({ top, behavior: scrollBehavior });
}
