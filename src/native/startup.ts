import { Capacitor, registerPlugin, SystemBars, SystemBarsStyle, type PluginListenerHandle } from '@capacitor/core';
import { installWelcomeMaterial, type WelcomeMaterialGeometry } from './welcomeMaterial';
import { applyBrowserChrome } from '../lib/browserChrome';
import { DEVICE_THEME_KEY, isThemePreference, readSystemTheme, resolveTheme, type Theme, type ThemePreference } from '../lib/themePreference';

interface NativeAccessibility {
  reducedTransparency: boolean;
  reducedMotion: boolean;
  increasedContrast: boolean;
}
interface NativeAppearancePlugin {
  setWelcomeMaterial(options: WelcomeMaterialGeometry): Promise<{ mode: 'web' | 'liquid-glass' | 'blur' | 'solid' }>;
  setAppearance(options: { theme: Theme; preference: ThemePreference; bottomNavigation: boolean }): Promise<NativeAccessibility | void>;
  addListener(event: 'accessibilityChanged', callback: (state: NativeAccessibility) => void): Promise<PluginListenerHandle>;
}
const NativeAppearance = registerPlugin<NativeAppearancePlugin>('PineVelaAppearance');

/** Start before awaiting secure transport: the HTML loader already exists. */
export function installNativeStartup() {
  const root = document.documentElement;
  const platform = Capacitor.isNativePlatform() ? Capacitor.getPlatform() : 'web';
  if (platform !== 'web') root.dataset.nativePlatform = platform;
  const applyAccessibility = (state: NativeAccessibility | void) => {
    if (platform !== 'ios' || !state) return;
    if (typeof state.reducedTransparency === 'boolean') root.dataset.nativeTransparency = state.reducedTransparency ? 'reduced' : 'standard';
    if (typeof state.reducedMotion === 'boolean') root.dataset.nativeMotion = state.reducedMotion ? 'reduced' : 'standard';
    if (typeof state.increasedContrast === 'boolean') root.dataset.nativeContrast = state.increasedContrast ? 'increased' : 'standard';
  };
  if (platform === 'ios') {
    // Keep surfaces opaque until UIKit reports the user's accessibility choice.
    root.dataset.nativeTransparency = 'reduced';
    installWelcomeMaterial(NativeAppearance);
    void NativeAppearance.addListener('accessibilityChanged', applyAccessibility).catch(() => {});
  }
  let preference: ThemePreference = 'system';
  const nativeChoice = platform === 'ios'
    ? (window as Window & { __pinevelaAppearancePreference?: unknown }).__pinevelaAppearancePreference
    : undefined;
  if (isThemePreference(nativeChoice)) {
    preference = nativeChoice;
    // Mirror only the appearance choice into this document's temporary cache.
    try { localStorage.setItem(DEVICE_THEME_KEY, preference); } catch { /* The root preference still restores the native theme. */ }
  } else {
    try {
      const saved = localStorage.getItem(DEVICE_THEME_KEY);
      if (isThemePreference(saved)) preference = saved;
    } catch { /* A storage restriction must not prevent launch. */ }
  }
  root.dataset.themePreference = preference;
  root.dataset.theme = resolveTheme(preference, readSystemTheme());
  root.style.colorScheme = root.dataset.theme;
  applyBrowserChrome(root.dataset.theme as Theme, false);

  let last = '';
  let pending = Promise.resolve();
  const sync = () => {
    const theme = root.dataset.theme === 'dark' ? 'dark' : 'light';
    const choice = isThemePreference(root.dataset.themePreference) ? root.dataset.themePreference : 'system';
    const bottomNavigation = root.dataset.mobileNavigation === 'true';
    const next = `${choice}:${theme}:${bottomNavigation}`;
    if (next === last) return;
    last = next;
    // Paint windowBackground first: Capacitor reads that attribute when setting
    // icons, including later configuration changes. No second safe-area padding.
    pending = pending.catch(() => {}).then(async () => {
      applyAccessibility(await NativeAppearance.setAppearance({ theme, preference: choice, bottomNavigation }));
      await SystemBars.setStyle({ style: theme === 'dark' ? SystemBarsStyle.Dark : SystemBarsStyle.Light });
    }).catch(() => {});
  };
  sync();
  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-theme-preference', 'data-mobile-navigation'] });

  const loader = document.getElementById('pv-app-launch');
  const timer = window.setTimeout(() => {
    const recovery = loader?.querySelector<HTMLElement>('.pv-app-launch-recovery');
    if (recovery) recovery.hidden = false;
  }, 20_000);
  loader?.querySelector('button')?.addEventListener('click', () => location.reload());
  window.addEventListener('pinevela:app-ready', () => {
    clearTimeout(timer);
    loader?.remove();
  }, { once: true });
}
