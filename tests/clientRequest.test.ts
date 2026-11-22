import assert from 'node:assert/strict';
import { test } from 'node:test';
import { once } from 'node:events';
import express from 'express';
import { anySignal, timeoutSignal } from '../src/lib/abortSignals.js';
import { apiFetch, ApiRequestError } from '../src/lib/api.js';
import { queryClient } from '../src/lib/queryClient.js';

test('cancellation works when the browser has no AbortSignal.any/timeout', async t => {
  const any = Object.getOwnPropertyDescriptor(AbortSignal, 'any');
  const timeout = Object.getOwnPropertyDescriptor(AbortSignal, 'timeout');
  Object.defineProperty(AbortSignal, 'any', { configurable: true, value: undefined });
  Object.defineProperty(AbortSignal, 'timeout', { configurable: true, value: undefined });
  t.after(() => {
    if (any) Object.defineProperty(AbortSignal, 'any', any); else delete (AbortSignal as any).any;
    if (timeout) Object.defineProperty(AbortSignal, 'timeout', timeout); else delete (AbortSignal as any).timeout;
  });
  const first = new AbortController(), second = new AbortController();
  const added: EventListenerOrEventListenerObject[] = [], removed: EventListenerOrEventListenerObject[] = [];
  const originalAdd = first.signal.addEventListener.bind(first.signal);
  const originalRemove = first.signal.removeEventListener.bind(first.signal);
  first.signal.addEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options: any) => {
    added.push(listener); originalAdd(type, listener, options);
  }) as typeof first.signal.addEventListener;
  first.signal.removeEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options: any) => {
    removed.push(listener); originalRemove(type, listener, options);
  }) as typeof first.signal.removeEventListener;
  const combined = anySignal([first.signal, first.signal, second.signal]);
  assert.equal(combined.aborted, false);
  const reason = new DOMException('Leaving this account', 'AbortError');
  second.abort(reason);
  assert.equal(combined.aborted, true); assert.equal(combined.reason, reason);
  assert.equal(added.length, 1); assert.deepEqual(removed, added);
  first.abort(new Error('Later source'));
  assert.equal(combined.reason, reason);
  assert.equal(anySignal([second.signal, first.signal]).reason, reason);
  assert.equal(anySignal([]).aborted, false);
  const deadline = timeoutSignal(5);
  await once(deadline, 'abort');
  assert.equal(deadline.reason.name, 'TimeoutError');
  assert.throws(() => timeoutSignal(-1), RangeError);
});

test('actual HTTP preserves Headers inputs, rejects invalid success replies and avoids upload refresh storms', async t => {
  const app = express(); app.use(express.json());
  app.all('/api/request-test', (req, res) => res.json({ selectedContext: req.get('x-pinevela-profile-context'), value: req.body?.value }));
  app.post('/api/storage/upload-maintenance-image', (_req, res) => res.status(201).json({ imageUrl: '/api/media/test-only' }));
  app.post('/api/issue-reports', (_req, res) => res.status(201).json({ id: 'test-only-issue' }));
  app.post('/api/bad-reply', (_req, res) => res.type('html').send('<p>Upstream page, not an API result</p>'));
  app.get('/api/cancelled', (_req, _res) => {});
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + (server.address() as any).port;
  const previousLocation = Object.getOwnPropertyDescriptor(globalThis, 'location');
  Object.defineProperty(globalThis, 'location', { configurable: true, value: new URL(origin) });
  let invalidations = 0;
  const invalidate = queryClient.invalidateQueries;
  queryClient.invalidateQueries = (async () => { invalidations++; }) as typeof invalidate;
  t.after(async () => {
    queryClient.invalidateQueries = invalidate; queryClient.clear();
    if (previousLocation) Object.defineProperty(globalThis, 'location', previousLocation); else delete (globalThis as any).location;
    server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve()));
  });
  const headers = new Headers({ 'X-PineVela-Profile-Context': 'owned-fixture-context' });
  assert.deepEqual(await apiFetch(origin + '/api/request-test', { method: 'POST', headers, body: JSON.stringify({ value: 'saved' }) }),
    { selectedContext: 'owned-fixture-context', value: 'saved' });
  assert.equal(headers.has('content-type'), false, 'Caller-owned Headers are not mutated');
  const baseline = invalidations;
  for (let i = 0; i < 3; i++) await apiFetch(origin + '/api/storage/upload-maintenance-image', { method: 'POST', body: '{}' });
  assert.equal(invalidations, baseline, 'Three immutable photo uploads do not refetch every account panel');
  await apiFetch(origin + '/api/issue-reports', { method: 'POST', body: '{}' });
  assert.equal(invalidations, baseline + 1, 'Publishing the actual report still refreshes account data');
  await assert.rejects(apiFetch(origin + '/api/bad-reply', { method: 'POST', body: '{}' }),
    error => error instanceof ApiRequestError && error.code === 'invalid_api_response');
  assert.equal(invalidations, baseline + 1, 'Malformed success responses never report a saved mutation');
  const controller = new AbortController(); controller.abort();
  await assert.rejects(apiFetch(origin + '/api/cancelled', { signal: controller.signal }), error => (error as Error).name === 'AbortError');
});
