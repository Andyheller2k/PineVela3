/** Public GETs only. This does not authenticate or validate a Cloudflare proof. */
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const origin = 'https://pinevela.app';
const parents = ['https://localhost', 'capacitor://localhost'];
const sameParents = values => Array.isArray(values) && values.length === parents.length
  && parents.every(value => values.includes(value));

export function inspectNativeCaptchaDocument({ status, headers, body }) {
  const policy = headers.get('content-security-policy') || '';
  const directives = policy.split(';').map(value => value.trim());
  const ancestors = directives.filter(value => /^frame-ancestors(?:\s|$)/.test(value));
  const nonce = policy.match(/(?:^|;\s*)script-src 'nonce-([A-Za-z0-9+/=]+)' https:\/\/challenges\.cloudflare\.com(?:;|$)/)?.[1];
  let documentParents;
  try { documentParents = JSON.parse(body.match(/const parentOrigins=(\[[^;\n]+?\]),siteKey=/)?.[1] || 'null'); } catch {}
  return [
    { name: 'document is HTML with HTTP 200', passed: status === 200 && /^text\/html(?:;|$)/i.test(headers.get('content-type') || '') },
    { name: 'framing allows exactly the Android and iOS app origins', passed: !policy.includes(',') && ancestors.length === 1 && sameParents(ancestors[0].split(/\s+/).slice(1)) },
    { name: 'message protocol includes both exact app origins', passed: sameParents(documentParents) },
    { name: 'proxy does not add blocking X-Frame-Options', passed: !headers.has('x-frame-options') },
    { name: 'document is uncached and creates no session cookie', passed: /(?:^|,)\s*(?:private,\s*)?no-store(?:\s*,|$)/i.test(headers.get('cache-control') || '') && !headers.has('set-cookie') },
    { name: 'script has a matching CSP nonce', passed: Boolean(nonce && body.includes('<script nonce="' + nonce + '">')) },
    { name: 'referrer and content-type protections are present', passed: headers.get('referrer-policy') === 'no-referrer' && headers.get('x-content-type-options') === 'nosniff' },
  ];
}

async function publicGet(pathname) {
  const response = await fetch(origin + pathname, {
    method: 'GET', redirect: 'error', credentials: 'omit', cache: 'no-store',
    headers: { Accept: 'text/html, application/json' }, signal: AbortSignal.timeout(15000),
  });
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body || []) {
    length += chunk.byteLength;
    if (length > 128 * 1024) throw new Error('Public response exceeded the 128 KiB limit');
    chunks.push(chunk);
  }
  return { status: response.status, headers: response.headers, body: Buffer.concat(chunks).toString('utf8') };
}

async function main() {
  if (process.argv.length !== 2) throw new Error('Usage: node scripts/check-ios-backend.mjs');
  const document = await publicGet('/api/auth/mobile/captcha');
  const configuration = await publicGet('/api/auth/captcha');
  let config;
  try { config = JSON.parse(configuration.body); } catch {}
  const checks = inspectNativeCaptchaDocument(document);
  checks.push({ name: 'public configuration enables Turnstile', passed: configuration.status === 200
    && config?.enabled === true && config?.provider === 'turnstile'
    && typeof config.siteKey === 'string' && /^[A-Za-z0-9_-]{3,256}$/.test(config.siteKey)
    && !configuration.headers.has('set-cookie') });
  const ready = checks.every(check => check.passed);
  console.log(JSON.stringify({ checkedAt: new Date().toISOString(), origin, checks,
    readyForIosCaptchaDocument: ready,
    limits: 'Public document/configuration check only. No CAPTCHA solve, credentials, account mutation or Supabase provider-setting check.' }, null, 2));
  if (!ready) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(() => { console.error('Public iOS CAPTCHA readiness check could not complete. Check network/TLS and endpoint availability; no account request was sent.'); process.exitCode = 1; });
}
