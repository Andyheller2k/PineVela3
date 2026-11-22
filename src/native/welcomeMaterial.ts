export interface WelcomeMaterialGeometry {
  visible: boolean;
  viewportWidth?: number;
  viewportHeight?: number;
  panel?: { x: number; y: number; width: number; height: number };
  artwork?: { x: number; y: number; width: number; height: number };
}
interface WelcomeMaterialPlugin {
  setWelcomeMaterial(options: WelcomeMaterialGeometry): Promise<{ mode: 'web' | 'liquid-glass' | 'blur' | 'solid' }>;
}

/** Geometry only. UIKit supplies the material and loads a fixed bundled image;
 * React continues to own every label, field, button, route and theme choice. */
export function installWelcomeMaterial(plugin: WelcomeMaterialPlugin) {
  const root = document.documentElement;
  let last = '', revision = 0, scheduled = false;
  let observed: Element[] = [];
  const resize = new ResizeObserver(() => schedule());
  const rect = (element: Element) => {
    const bounds = element.getBoundingClientRect();
    const round = (value: number) => Math.round(value * 2) / 2;
    return { x: round(bounds.x), y: round(bounds.y), width: round(bounds.width), height: round(bounds.height) };
  };
  const sync = () => {
    scheduled = false;
    const card = document.querySelector('.native-welcome-card');
    const artwork = document.querySelector('.native-welcome-artwork');
    const elements = card && artwork ? [card, artwork] : [];
    if (elements.some((element, i) => element !== observed[i]) || elements.length !== observed.length) {
      resize.disconnect(); elements.forEach(element => resize.observe(element)); observed = elements;
    }
    const geometry: WelcomeMaterialGeometry = card && artwork ? {
      visible: true, viewportWidth: innerWidth, viewportHeight: innerHeight, panel: rect(card), artwork: rect(artwork),
    } : { visible: false };
    if (!geometry.visible) delete root.dataset.nativeWelcomeMaterial;
    const signature = JSON.stringify([geometry, root.dataset.theme, root.dataset.nativeTransparency, root.dataset.nativeContrast]);
    if (signature === last) return;
    last = signature;
    const current = ++revision;
    void plugin.setWelcomeMaterial(geometry).then(reply => {
      if (current !== revision) return;
      if (geometry.visible && ['liquid-glass', 'blur', 'solid'].includes(reply.mode)) root.dataset.nativeWelcomeMaterial = reply.mode;
      else delete root.dataset.nativeWelcomeMaterial;
    }).catch(() => { if (current === revision) delete root.dataset.nativeWelcomeMaterial; });
  };
  const schedule = () => { if (!scheduled) { scheduled = true; requestAnimationFrame(sync); } };
  new MutationObserver(schedule).observe(root, { childList: true, subtree: true, attributes: true,
    attributeFilter: ['data-theme', 'data-native-transparency', 'data-native-contrast'] });
  addEventListener('resize', schedule, { passive: true });
  addEventListener('scroll', schedule, { passive: true, capture: true });
  schedule();
}
