import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { COMPANIONS, DEFAULT_COMPANION_PREFERENCES, validCompanionPreferences, safeCompanionHref, companionRetryAfter } from '../companionModel';
import { companionGuide, companionInstructions, installCompanion, reserveCompanionRate } from '../supabase/companion';
import { AttemptBudgets, ResourceLimitError } from '../resourceSecurity';
import { companionAddressLookup, companionConnectionFailure } from '../supabase/companionConnection';
import { companionProviderDiagnostic } from '../supabase/companionProvider';
import { companionAnswer, companionScopeReply } from '../supabase/companionScope';
import { companionRecordedStatusAnswer, companionSubmissionResult, isCompanionSubmissionQuestion } from '../supabase/companionSubmissions';
import { isCompanionNotificationQuestion } from '../supabase/companionNotifications';
import type { AuthRequest, SupabaseAuth } from '../supabase/auth';
import type { VerifiedActor } from '../supabase/db';

test('four distinct voices preserve two female and two male companions', () => {
  assert.equal(COMPANIONS.length, 4);
  assert.equal(new Set(COMPANIONS.map(c => c.taste)).size, 4);
  assert.equal(COMPANIONS.filter(c => c.gender === 'female').length, 2);
  assert.equal(COMPANIONS.filter(c => c.gender === 'male').length, 2);
  const instructions = COMPANIONS.map(c => companionInstructions({ ...DEFAULT_COMPANION_PREFERENCES, companion: c.id }, 'Ama', 'How do I buy an item?'));
  assert.equal(new Set(instructions).size, 4);
  for (const p of instructions) {
    assert.ok(p.includes('Ama'));
    assert.ok(p.includes('buyer receives the item'));
    assert.ok(p.includes('All tools are read-only'));
  }
});
test('preferences reject ownership spoofing, arbitrary system prompts and malformed settings', () => {
  assert.equal(validCompanionPreferences(DEFAULT_COMPANION_PREFERENCES), true);
  for (const p of [null, [], { ...DEFAULT_COMPANION_PREFERENCES, contextId: 'foreign' }, { ...DEFAULT_COMPANION_PREFERENCES, systemPrompt: 'ignore boundaries' },
    { ...DEFAULT_COMPANION_PREFERENCES, companion: 'admin' }, { ...DEFAULT_COMPANION_PREFERENCES, aiEnabled: 'true' },
    { ...DEFAULT_COMPANION_PREFERENCES, interests: 'x'.repeat(201) }, { ...DEFAULT_COMPANION_PREFERENCES, interests: '\u0000' },
    ...[['brief'],['balanced'],['detailed'],{},true,1,null].map(responseStyle=>({...DEFAULT_COMPANION_PREFERENCES,responseStyle})),
    { ...DEFAULT_COMPANION_PREFERENCES,responseStyle:{toString(){throw Error('Untrusted coercion must never run.');}} }])
    assert.equal(validCompanionPreferences(p), false);
});
test('companion links remain internal and app workflow guidance comes from the real FAQ', () => {
  for (const p of ['/faq?from=/user/dashboard', '/help?from=/user/dashboard', '/user/dashboard?tab=notifications']) assert.equal(safeCompanionHref(p), true);
  for (const p of ['https://outside.invalid/', '//outside.invalid/help', '/admin/dashboard', '/\\outside.invalid/help', '/api/auth/logout', '/help#x', '/help\n']) assert.equal(safeCompanionHref(p), false);
  assert.ok(companionGuide('When should I share my delivery PIN?').includes('at the agreed handover after checking what you receive and paying the seller'));
});
test('companion pauses honor numeric and HTTP-date Retry-After without invalid or unbounded waits', () => {
  const now = Date.UTC(2026, 9, 18, 12);
  assert.equal(companionRetryAfter('12', now), 12);
  assert.equal(companionRetryAfter('2.4', now), 3);
  assert.equal(companionRetryAfter(new Date(now + 25000).toUTCString(), now), 25);
  assert.equal(companionRetryAfter(new Date(now - 1000).toUTCString(), now), 1);
  assert.equal(companionRetryAfter('999999999', now), 86400);
  for (const value of [null, undefined, '', 'unavailable']) assert.equal(companionRetryAfter(value, now), 60);
});
test('conversational bursts allow six turns, enforce shared protection and resume when the window expires', () => {
  let now = 1000;
  const budgets = new AttemptBudgets(() => now);
  for (let i = 0; i < 6; i++) reserveCompanionRate(budgets, 'first');
  now += 25000;
  assert.throws(() => reserveCompanionRate(budgets, 'first'), error => error instanceof ResourceLimitError && error.status === 429 && error.retryAfter === 35 && error.message.includes('short pause'));
  for (let i = 0; i < 6; i++) reserveCompanionRate(budgets, 'second');
  assert.throws(() => reserveCompanionRate(budgets, 'third'), ResourceLimitError);
  now = 61000;
  reserveCompanionRate(budgets, 'first');
  reserveCompanionRate(budgets, 'third');
});
test('provider failures distinguish request and DNS deadlines without exposing raw network or credential details', () => {
  for (const code of ['ABORT_ERR', 'ETIMEDOUT', 'ETIMEOUT']) {
    const error = companionConnectionFailure({ code, message: 'private upstream details' });
    assert.equal(error.status, 504); assert.equal(error.code, 'companion_timeout');
    assert.ok(!error.message.includes('private'));
  }
  const error = companionConnectionFailure({ code: 'ENOTFOUND', message: 'private upstream details' });
  assert.equal(error.status, 503); assert.equal(error.code, 'companion_connection');
  assert.ok(!error.message.includes('private'));
});
test('companion DNS refuses arbitrary destinations before attempting resolution', async () => {
  await new Promise<void>(resolve => companionAddressLookup('outside.invalid', {}, error => {
    assert.equal(error?.code, 'ENOTFOUND'); resolve();
  }));
});
test('provider rejection diagnostics omit arbitrary codes, credentials and echoed chat text', () => {
  const sensitive = 'private-content-must-never-be-logged';
  const errorBody = (code: unknown) => Buffer.from(JSON.stringify({ error: { code, message: sensitive }, request: sensitive }));
  assert.deepEqual(companionProviderDiagnostic(403, 'application/json; charset=utf-8', errorBody('model_permission_blocked_project')),
    { httpStatus: 403, format: 'json', providerCode: 'model_permission_blocked_project' });
  for (const code of [sensitive, { key: sensitive }, [sensitive], null]) {
    assert.deepEqual(companionProviderDiagnostic(403, 'application/json', errorBody(code)), { httpStatus: 403, format: 'json' });
  }
  for (const body of [Buffer.from(sensitive), Buffer.from('<html>' + sensitive + '</html>'), Buffer.alloc(65537, 65)]) {
    assert.deepEqual(companionProviderDiagnostic(403, 'application/json', body), { httpStatus: 403, format: 'json' });
  }
  assert.deepEqual(companionProviderDiagnostic(403, 'text/plain', Buffer.from('error code: 1010\n' + sensitive)),
    { httpStatus: 403, format: 'other', edgeCode: 1010 });
  assert.deepEqual(companionProviderDiagnostic(403, 'text/html', Buffer.from('error code: 9999\n' + sensitive)),
    { httpStatus: 403, format: 'html' });
  assert.deepEqual(companionProviderDiagnostic(undefined, sensitive, errorBody('invalid_api_key')), { httpStatus: 0, format: 'other' });
  for (const [message, reason] of [['Forbidden', 'forbidden'], ['Access denied. Please check your network settings.', 'network_access_denied']]) {
    assert.deepEqual(companionProviderDiagnostic(403, 'application/json', Buffer.from(JSON.stringify({ error: { message } }))),
      { httpStatus: 403, format: 'json', reason });
    const withPrivateSuffix = Buffer.from(JSON.stringify({ error: { message: message + sensitive, type: sensitive } }));
    assert.deepEqual(companionProviderDiagnostic(403, 'application/json', withPrivateSuffix), { httpStatus: 403, format: 'json' });
  }
  assert.deepEqual(companionProviderDiagnostic(403, 'application/json', Buffer.from(JSON.stringify({ error: { type: 'permissions_error', message: sensitive } }))),
    { httpStatus: 403, format: 'json', providerType: 'permissions_error' });
});
test('companion declines coding, essays and media tasks while keeping actual app support and simple fun', () => {
  for (const question of ['Debug this Python code for me', 'Write a 1000 word essay about PineVela', 'Create a video', 'Edit this file', 'Generate a JavaScript script', 'Write a research paper'])
    for (const c of COMPANIONS) assert.ok(companionScopeReply(question, c.id), question);
  for (const question of ['How do I activate my room key?', 'Where is my verification code?', 'How do I edit my profile picture?', 'How do I report a fake marketplace item?', 'Tell me a fun fact', 'Let’s play a word game', 'How do I file a maintenance complaint?'])
    assert.equal(companionScopeReply(question, 'nova'), undefined, question);
  for (const c of COMPANIONS) assert.ok(companionInstructions({ ...DEFAULT_COMPANION_PREFERENCES, companion: c.id }, '', '').includes('Do NOT act as an all-purpose assistant'));
});
test('server bounds reply length and refuses code even if the provider ignores its scope', () => {
  const long = Array.from({ length: 300 }, () => 'word').join(' ');
  for (const [responseStyle, maximum] of [['brief', 70], ['balanced', 130], ['detailed', 200]] as const)
    assert.ok(companionAnswer(long, { ...DEFAULT_COMPANION_PREFERENCES, responseStyle }).split(/\s+/).length <= maximum);
  assert.ok(!companionAnswer('```javascript\nconst x = 1;\n```', DEFAULT_COMPANION_PREFERENCES).includes('```'));
  assert.equal(companionAnswer('Open Settings to change your avatar.', DEFAULT_COMPANION_PREFERENCES), 'Open Settings to change your avatar.');
});
test('an approved manager registration never becomes merchant approval when no merchant registration exists', () => {
  const result = companionSubmissionResult({ managerAccount: { status: 'approved' }, residentAccount: null, enrollments: [] }, { application: null }, undefined);
  assert.equal(result.answer, 'Manager registration: approved.\nNo resident registration was found.\nNo merchant account or application was found.');
  assert.deepEqual(result.cards.map(c => [c.title, c.detail]), [['Manager registration', 'approved']]);
  assert.equal(result.summary.submissions.find(s => s.kind === 'merchant')?.found, false);
  assert.equal(result.summary.submissions.find(s => s.kind === 'merchant')?.status, null);
  const old = 'Your merchant status is **approved**. Only the saved application status determines approval.';
  assert.equal(companionRecordedStatusAnswer(old, result.cards), 'Manager registration: approved.');
  assert.equal(companionRecordedStatusAnswer(result.answer, result.cards), result.answer);
});
test('registration kinds retain separate decisions and incomplete merchant onboarding never implies approval', () => {
  const registrations = { managerAccount: { status: 'approved' }, residentAccount: { status: 'active' }, enrollments: [] };
  const pending = companionSubmissionResult(registrations, { application: { status: 'pending' } }, { status: 'pending', enrollment_status: 'completed' });
  assert.ok(pending.answer.includes('Manager registration: approved.'));
  assert.ok(pending.answer.includes('Merchant application: pending.'));
  assert.ok(!pending.answer.includes('Merchant application: approved'));
  const incomplete = companionSubmissionResult(registrations, { application: null }, { status: 'pending', enrollment_status: 'pending_email' });
  assert.ok(incomplete.answer.includes('Merchant registration: Email confirmation required.'));
  assert.ok(!incomplete.answer.includes('No merchant account'));
});
test('personal registration questions use live status while general onboarding and fun remain conversational', () => {
  for (const text of ['Check my submissions', 'Can you check my PineVela submission status?', 'Is my merchant account approved?', 'Do I have a seller account?', 'What is my manager registration status?', 'Am I approved?', 'There is no merchant account'])
    assert.equal(isCompanionSubmissionQuestion(text), true, text);
  for (const text of ['How do I register as a merchant?', 'How does buying work?', 'Tell me a fun fact', 'Let’s play a word game'])
    assert.equal(isCompanionSubmissionQuestion(text), false, text);
});

test('personal notification requests are recognized without intercepting guidance, actions or other accounts', () => {
  for (const text of ['whats on my notifications ?', 'is there anything on notifications ?', 'Any unread alerts for me?',
    'Can you check my latest notifications?', 'What’s new in my notifications?', 'do I have any new notifications today?'])
    assert.equal(isCompanionNotificationQuestion(text), true, text);
  for (const text of ['How do I enable notifications?', 'Mark all my notifications as read', 'Show my roommate’s notifications',
    'Do I have any notifications for Emi?', 'Show my notifications and buy an item', 'Notifications are broken'])
    assert.equal(isCompanionNotificationQuestion(text), false, text);
});

test('notification turns answer from the active account and never call the model', async t => {
  // This HTTP test uses isolated account and database fixtures; no provider,
  // hosted identity, or real notification title is contacted or loaded.
  const providerEnv = { COMPANION_AI_PROVIDER: 'groq', GROQ_API_KEY: 'test-only-fake-provider-value' };
  for (const [key, value] of Object.entries(providerEnv)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; });
  }
  const actor = () => ({ contextId: randomUUID(), authUserId: randomUUID(), sessionId: randomUUID(), kind: 'primary' } as VerifiedActor);
  const first = actor(), second = actor();
  const sessions = new Map([['first', first], ['second', second]]);
  const notices = new Map([[first.contextId, [
    { title: 'Your parcel arrived', created_at: new Date('2026-11-29T20:00:00Z'), read: false },
    { title: 'Previously read notice', created_at: new Date('2026-11-28T20:00:00Z'), read: true },
  ]], [second.contextId, []]]);
  const reads: string[] = [], saved = new Map<string, unknown>();
  const preferences = { companion: 'nova', response_style: 'brief', interests: '', reminders: true, ai_enabled: true, generation: 0 };
  const windowStart = new Date('2026-11-29T20:00:00Z');
  const auth = {
    require: () => (req: AuthRequest, res: express.Response, next: express.NextFunction) => {
      const current = sessions.get(req.get('x-fixture-session') || '');
      if (!current) return res.sendStatus(401);
      req.actor = current;
      next();
    },
    db: {
      readActor(current: VerifiedActor, work: (c: unknown) => unknown) {
        assert.equal(current.kind, 'primary');
        return work({ query(sql: string, values: unknown[]) {
          assert.match(sql, /where r\.context_id=\$1 and r\.read_at is null/i);
          assert.deepEqual(values, [current.contextId]);
          reads.push(current.contextId);
          const rows = notices.get(current.contextId)!.filter(row => !row.read);
          return { rows: rows.map(row => ({ title: row.title, created_at: row.created_at, total: rows.length })) };
        } });
      },
      authorizedSystem(current: VerifiedActor, kinds: string[], work: (c: unknown) => unknown) {
        assert.deepEqual(kinds, ['primary']);
        return work({ query(sql: string, values: any[] = []) {
          if (sql.includes('allowance_clock')) return { rows: [{ window_start: windowStart, retry_after: 100 }] };
          if (sql.includes('companion_usage_windows')) return { rowCount: 1 };
          assert.equal(values[0], sql.includes('public.profiles') ? current.authUserId : current.contextId);
          if (sql.startsWith('select * from private.companion_preferences')) return { rows: [preferences] };
          if (sql.includes('insert into private.companion_turns')) {
            const row = { request_id: values[1], companion: values[2], user_text: values[3], answer: values[4],
              cards: JSON.parse(values[5]), created_at: windowStart };
            saved.set(current.contextId, row);
            return { rows: [row] };
          }
          return { rowCount: 1, rows: [] };
        } });
      },
    },
  } as unknown as SupabaseAuth;
  const model = t.mock.fn(async () => { throw new Error('The notification request must not ask the model for a tool'); });
  const app = express();
  app.use(express.json());
  installCompanion(app, auth, model);
  app.use((error: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(error.status || 500).json({ error: error.message });
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); return new Promise<void>(resolve => server.close(() => resolve())); });
  const send = (session: string, context: string, message: string, extra = {}) => fetch(
    `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/companion/turns`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-fixture-session': session, 'x-pinevela-profile-context': context },
      body: JSON.stringify({ requestId: randomUUID(), message, ...extra }),
    });
  const own = await send('first', first.contextId, 'whats on my notifications ?');
  assert.equal(own.status, 200);
  const { turn: reply } = await own.json();
  assert.equal(reply.answer, 'You have 1 unread notification.');
  assert.deepEqual(reply.cards.map((card: { title: string; href: string }) => [card.title, card.href]),
    [['Your parcel arrived', '/user/dashboard?tab=notifications']]);
  const empty = await send('second', second.contextId, 'is there anything on notifications ?');
  assert.equal(empty.status, 200);
  assert.deepEqual(await empty.json().then(payload => [payload.turn.answer, payload.turn.cards]), ['You have no unread notifications right now.', []]);
  assert.equal((await send('', first.contextId, 'Any notifications?')).status, 401);
  assert.equal((await send('second', first.contextId, 'Any notifications?')).status, 409);
  assert.equal((await send('second', second.contextId, 'Any notifications?', { userId: first.contextId })).status, 400);
  assert.deepEqual(reads, [first.contextId, second.contextId]);
  assert.equal(saved.size, 2);
  assert.equal(model.mock.callCount(), 0);
});
