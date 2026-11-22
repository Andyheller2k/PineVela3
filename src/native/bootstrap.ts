import { NativeTransport, createNativeFetch, NATIVE_AUTH_DESTINATIONS } from './transport';
import { flushSync } from 'react-dom';
import { isLocalNativeLink, nativeExternalLink } from './externalLinks';
import { Capacitor } from '@capacitor/core';

let installed = false;
export async function installNativeTransport() {
  if (installed) return;
  installed = true;
  const original = window.fetch.bind(window);
  window.fetch = createNativeFetch(original, `${window.location.protocol}//${window.location.host}`);
  await NativeTransport.addListener('authComplete', async result => {
    // A return link is never a session. AuthProvider must verify /api/auth/me.
    // Unmount the previous account before opening native's identity-change gate.
    flushSync(() => window.dispatchEvent(new Event('pinevela-native-auth-changing')));
    try {
      await NativeTransport.resumeAuth({ acknowledge: true });
      window.dispatchEvent(new Event('pinevela-native-auth-complete'));
      if (result.redirectTo && NATIVE_AUTH_DESTINATIONS.has(result.redirectTo)) location.hash = result.redirectTo;
    } catch {
      window.dispatchEvent(new Event('pinevela-native-auth-error'));
      // Re-run the bounded session check so recovery UI replaces the loader.
      window.dispatchEvent(new Event('pinevela-native-auth-complete'));
      location.hash = '/login';
    }
  });
  await NativeTransport.addListener('authError', () => {
    window.dispatchEvent(new Event('pinevela-native-auth-error'));
  });
  const appURL = new URL(location.href);
  const iosContactLinks = Capacitor.getPlatform() === 'ios';
  const openExternal = (url: URL) => {
    const destination = nativeExternalLink(url, iosContactLinks);
    if (destination) void NativeTransport.openExternal({ url: destination }).catch(() => {
      if (iosContactLinks) window.alert('Unable to open this link on your device. Check that an app for this link is installed.');
    });
  };
  document.addEventListener('click', event => {
    const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!anchor) return;
    let url: URL;
    try { url = new URL(anchor.getAttribute('href') || '', location.href); }
    catch { event.preventDefault(); return; }
    if (isLocalNativeLink(url, appURL)) return;
    event.preventDefault();
    openExternal(url);
  }, true);
  window.open = (url) => {
    if (url) {
      let destination: URL;
      try { destination = new URL(String(url), location.href); }
      catch { return null; }
      if (isLocalNativeLink(destination, appURL)) location.assign(destination.href);
      else openExternal(destination);
    }
    return null;
  };
  await NativeTransport.resumeAuth({ acknowledge: true });
}
