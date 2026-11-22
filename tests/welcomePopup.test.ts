import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { build } from 'esbuild';

const account = crypto.randomUUID(), other = crypto.randomUUID();
let bundled: Promise<string> | undefined;
function code() {
  return bundled ??= build({ entryPoints: ['src/lib/welcomePopup.ts'], bundle: true, write: false, format: 'cjs', platform: 'browser', plugins: [{
    name: 'owned-welcome-fixture', setup(plugin) {
      plugin.onResolve({ filter: /^@capacitor\/core$/ }, () => ({ path: 'core', namespace: 'fixture' }));
      plugin.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: 'export const Capacitor=globalThis.fixture.capacitor;export const registerPlugin=()=>globalThis.fixture.preferences;' }));
    },
  }] }).then(result => result.outputFiles[0].text);
}
async function client({ platform = 'ios', durable = new Set<string>(), local = new Map<string, string>(), blocked = false, unavailable = false,
  read }: { platform?: string; durable?: Set<string>; local?: Map<string, string>; blocked?: boolean; unavailable?: boolean; read?: (id: string) => Promise<{ seen: boolean }> } = {}) {
  const calls: string[] = [], module = { exports: {} };
  const fixture = { capacitor: { isNativePlatform: () => platform !== 'web', getPlatform: () => platform }, preferences: {
    getWelcomeSeen: async ({ accountId }: { accountId: string }) => { calls.push('read'); if (unavailable) throw Error('Unavailable UI preference'); return read ? read(accountId) : { seen: durable.has(accountId) }; },
    setWelcomeSeen: async ({ accountId }: { accountId: string }) => { calls.push('mark'); if (unavailable) throw Error('Unavailable UI preference'); durable.add(accountId); },
  } };
  const localStorage = { getItem: (key: string) => { if (blocked) throw Error('Storage blocked'); return local.get(key) ?? null; },
    setItem: (key: string, value: string) => { if (blocked) throw Error('Storage blocked'); local.set(key, value); } };
  vm.runInNewContext(await code(), { module, exports: module.exports, fixture, localStorage });
  return { watch: (module.exports as any).watchWelcomePopup as (id: string, show: (visible: boolean) => void) => () => void, calls, durable, local };
}
const settled = () => new Promise<void>(resolve => setImmediate(resolve));

test('iPhone welcome stays seen across a fresh ephemeral document while another account still receives its welcome', async () => {
  const durable = new Set<string>(), first = await client({ durable }), shown: boolean[] = [];
  first.watch(account, value => shown.push(value)); await settled(); assert.deepEqual(shown, [true]);
  assert(durable.has(account));
  const reopened = await client({ durable }); reopened.watch(account, value => shown.push(value)); await settled();
  assert.deepEqual(shown, [true, false]);
  reopened.watch(other, value => shown.push(value)); await settled(); assert.deepEqual(shown, [true, false, true]);
  reopened.watch(account, value => shown.push(value)); await settled(); assert.equal(shown.at(-1), false);
});
test('web and Android keep their existing per-account local marker without invoking native storage', async () => {
  for (const platform of ['web', 'android']) {
    const local = new Map<string, string>(), first = await client({ platform, local }), shown: boolean[] = [];
    first.watch(account, value => shown.push(value));
    const reopened = await client({ platform, local }); reopened.watch(account, value => shown.push(value));
    assert.deepEqual(shown, [true, false]); assert.deepEqual(first.calls, []); assert.deepEqual(reopened.calls, []);
    assert.equal(local.get('pinevela_welcome_shown_' + account), 'true');
  }
});
test('an existing ephemeral welcome marker migrates to iPhone preferences without reopening the popup', async () => {
  const durable = new Set<string>(), local = new Map([['pinevela_welcome_shown_' + account, 'true']]);
  const first = await client({ durable, local }), shown: boolean[] = [];
  first.watch(account, value => shown.push(value)); await settled(); assert.deepEqual(shown, [false]); assert(durable.has(account));
  const reopened = await client({ durable }); reopened.watch(account, value => shown.push(value)); await settled(); assert.deepEqual(shown, [false, false]);
});
test('cancelled and superseded account checks cannot show or persist a late welcome', async () => {
  let reply!: (result: { seen: boolean }) => void;
  const c = await client({ read: id => id === account ? new Promise(resolve => { reply = resolve; }) : Promise.resolve({ seen: false }) });
  const old: boolean[] = [], current: boolean[] = [];
  const detach = c.watch(account, value => old.push(value)); detach();
  c.watch(other, value => current.push(value)); await settled(); reply({ seen: false }); await settled();
  assert.deepEqual(old, []); assert.deepEqual(current, [true]); assert(!c.durable.has(account)); assert(c.durable.has(other));
});
test('blocked WebView storage and unavailable preference APIs do not interrupt the account UI', async () => {
  const durable = new Set<string>(), c = await client({ durable, blocked: true }), shown: boolean[] = [];
  c.watch(account, value => shown.push(value)); await settled(); assert.deepEqual(shown, [true]); assert(durable.has(account));
  const reopened = await client({ durable, blocked: true }); reopened.watch(account, value => shown.push(value)); await settled(); assert.deepEqual(shown, [true, false]);
  const unavailable = await client({ blocked: true, unavailable: true }), fallback: boolean[] = [];
  unavailable.watch(account, value => fallback.push(value)); await settled(); unavailable.watch(account, value => fallback.push(value)); await settled();
  assert.deepEqual(fallback, [true, false]);
});
