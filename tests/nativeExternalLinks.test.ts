import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { isLocalNativeLink, nativeExternalLink } from '../src/native/externalLinks';

const app = new URL('capacitor://localhost/#/help');

test('opaque origins do not make contact or untrusted scheme links local app documents', () => {
  for (const value of ['mailto:support@pinevela.invalid', 'tel:+233241234567', 'javascript:alert(1)', 'file:///tmp/test', 'capacitor://foreign.invalid/', 'another://localhost/']) {
    const destination = new URL(value);
    assert.equal(destination.origin, app.origin);
    assert.equal(isLocalNativeLink(destination, app), false, value);
  }
  assert.equal(isLocalNativeLink(new URL('#/login', app), app), true);
  assert.equal(isLocalNativeLink(new URL('capacitor://user@localhost/'), app), false);
  assert.equal(isLocalNativeLink(new URL('capacitor://localhost:443/'), app), false);
});

test('native contact and HTTPS links reach the native destination validator', () => {
  for (const value of ['mailto:pinevela@pinevela.app', 'tel:+233241234567', 'tel:024-123-4567', 'https://pinevela.app/privacy.html']) {
    assert.equal(nativeExternalLink(new URL(value), true), value);
  }
});

test('unsupported schemes, credentials and contact query commands are not dispatched', () => {
  for (const value of ['http://pinevela.app/', 'https://user:password@pinevela.app/', 'https://pinevela.app:444/', 'javascript:alert(1)', 'data:text/html,test', 'file:///tmp/test', 'tel:123456?command=1', 'mailto:a@pinevela.invalid?bcc=b@pinevela.invalid', 'mailto:a@pinevela.invalid#fragment', 'capacitor://foreign.invalid/']) {
    assert.equal(nativeExternalLink(new URL(value), true), null, value);
  }
});

test('Android retains its existing HTTPS-only handoff', () => {
  assert.equal(nativeExternalLink(new URL('https://pinevela.app/privacy.html'), false), 'https://pinevela.app/privacy.html');
  assert.equal(nativeExternalLink(new URL('tel:+233241234567'), false), null);
  assert.equal(nativeExternalLink(new URL('mailto:pinevela@pinevela.app'), false), null);
});

function copiedPolicy(preview: boolean) {
  let click: (event: any) => void = () => {};
  let notice: any;
  const navigations: string[] = [];
  class Anchor {
    target = '_blank';
    constructor(public href: string) {}
    closest() { return this; }
    getAttribute() { return this.href; }
  }
  const location = Object.assign(new URL('capacitor://localhost/terms.html'), { assign: (url: string) => navigations.push(url) });
  const document = {
    documentElement: { dataset: { nativePreview: String(preview) } },
    addEventListener: (_: string, listener: typeof click) => { click = listener; },
    querySelector: () => notice,
    createElement: () => ({ setAttribute() {}, textContent: '' }),
    body: { appendChild: (element: any) => { notice = element; } },
  };
  vm.runInNewContext(readFileSync(new URL('../src/native/policy.js', import.meta.url), 'utf8'), { document, location, URL, Element: Anchor });
  return { navigations, activate(href: string) {
    const target = new Anchor(href), event = { target, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    click(event); return event;
  } };
}

test('copied disconnected documents reject foreign opaque origins and malformed links', () => {
  const policy = copiedPolicy(true);
  for (const href of ['mailto:fixture@pinevela.invalid', 'tel:+233241234567', 'javascript:alert(1)', 'capacitor://foreign.invalid/', 'https://[invalid']) {
    assert.equal(policy.activate(href).defaultPrevented, true, href);
  }
  assert.deepEqual(policy.navigations, []);
  policy.activate('/privacy.html');
  assert.deepEqual(policy.navigations, ['capacitor://localhost/privacy.html']);
});

test('connected document policy forces one WebView without parsing malformed destinations', () => {
  const result = copiedPolicy(false).activate('https://[invalid');
  assert.equal(result.target.target, '_self');
});
