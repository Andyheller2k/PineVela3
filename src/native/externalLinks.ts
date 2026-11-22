/** Custom-scheme URLs have an opaque ("null") origin. Compare their actual
 * components so phone/email links are never mistaken for bundled documents. */
export function isLocalNativeLink(destination: URL, app: URL): boolean {
  return destination.protocol === app.protocol && destination.hostname === app.hostname
    && destination.port === app.port && !destination.username && !destination.password;
}

/** Native code independently validates and normalizes the final destination. */
export function nativeExternalLink(destination: URL, contactLinks: boolean): string | null {
  if (destination.href.length > 8192 || destination.username || destination.password || destination.port) return null;
  if (destination.protocol === 'https:' && destination.hostname) return destination.href;
  if (contactLinks && ['tel:', 'mailto:'].includes(destination.protocol) && !destination.hostname
    && !destination.search && !destination.hash) return destination.href;
  return null;
}
