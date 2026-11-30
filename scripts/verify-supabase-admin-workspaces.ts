/** End-to-end administrator permissions in a disposable, socket-only database.
 * The Auth provider is stubbed locally. PineVela's routes, session checks, RLS,
 * keys and voting logic all run against real PostgreSQL. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { hashCredentialAsync } from '../accountSecurity.js';
import { PLATFORM_TERMS } from '../legalPolicy.js';
import { administratorOverviewCounts } from '../administratorWorkspace.js';
import { EMPTY_CONTACT_DETAILS } from '../platformSettings.js';
import { pendingManagerRegistration } from '../src/lib/registrationStatus.js';
import { withIsolatedBackup } from './lib/isolated-postgres.js';
import { SupabaseDatabase } from '../supabase/db.js';
import { createSupabaseApp } from '../supabase/app.js';
import { recordTermsAcceptance } from '../supabase/legal.js';
import { notify, readNotifications } from '../supabase/notifications.js';

const [checkpoint] = process.argv.slice(2);
assert(process.argv.length === 3 && /^[0-9a-f-]{36}$/.test(checkpoint), 'Pass a local database checkpoint UUID.');
const provider = 'https://pinevela-workspace-fixture.invalid';
const nativeFetch = globalThis.fetch;
let checks = 0;
let stage = 'restore';
function equal(actual: unknown, expected: unknown, label: string) {
  assert.deepEqual(actual, expected, label);
  checks++;
}

try {
  await withIsolatedBackup(checkpoint, async config => {
    const db = new SupabaseDatabase(config);
    let listener: ReturnType<ReturnType<typeof createSupabaseApp>['app']['listen']> | undefined;
    let app: ReturnType<typeof createSupabaseApp>['app'] | undefined;
    try {
      stage = 'migration';
      const ledger = new Map((await db.statement('select version,digest from private.schema_migrations')).rows.map(row => [row.version, row.digest]));
      for (const name of fs.readdirSync('supabase/migrations').filter(name => /^\d{14}_.+\.sql$/.test(name)).sort()) {
        const version = name.slice(0, 14);
        const sql = fs.readFileSync('supabase/migrations/' + name, 'utf8');
        const digest = crypto.createHash('sha256').update(sql).digest('hex');
        if (ledger.has(version)) { equal(ledger.get(version), digest, 'Applied migration digest'); continue; }
        await db.system(async c => {
          await c.query(sql);
          await c.query('insert into private.schema_migrations(version,digest) values($1,$2)', [version, digest]);
        });
      }

      stage = 'isolated accounts';
      const { people, housing } = await db.system(async c => {
        // Fixture setup is limited to the disposable clone. No system setting
        // or database trigger is disabled during any HTTP or policy check.
        await c.query('set local session_replication_role = replica');
        await c.query("update public.admin_memberships set status='removed' where status<>'removed'");
        await c.query("update private.platform_settings set value=value || '{\"maintenanceMode\":false}'::jsonb where key='platform'");
        await c.query("update public.admin_proposals set status='expired' where status in ('pending','approved')");
        const rows = [];
        const identities: { kind: string; slot?: number; ownerIndex?: number }[] = [
          ...[1, 2, 3, 4, 5].map(slot => ({ kind: 'admin', slot })),
          { kind: 'primary' }, { kind: 'primary' }, { kind: 'primary' },
          { kind: 'manager', ownerIndex: 5 }, { kind: 'manager', ownerIndex: 6 }, { kind: 'resident', ownerIndex: 7 },
          { kind: 'staff' }, { kind: 'staff' },
        ];
        for (const { kind, slot = 0, ownerIndex } of identities) {
          const authUserId = crypto.randomUUID(), contextId = crypto.randomUUID(), sessionId = crypto.randomUUID();
          const email = authUserId + '@pinevela.invalid', name = 'Workspace test account';
          const settingsKey = crypto.randomBytes(32).toString('base64url');
          const approvalKey = crypto.randomBytes(32).toString('base64url');
          const managerKey = kind === 'manager' ? String(crypto.randomInt(100000, 1000000)) : '';
          const primaryOwnerId = ownerIndex === undefined ? null : rows[ownerIndex].actor.authUserId;
          await c.query('insert into auth.users(id,email,email_confirmed_at,is_anonymous) values($1,$2,now(),false)', [authUserId, email]);
          await c.query('insert into public.profiles(id,email,display_name,primary_owner_id) values($1,$2,$3,$4)', [authUserId, email, name, primaryOwnerId]);
          await c.query("insert into public.account_contexts(id,auth_user_id,kind,primary_owner_id,status) values($1,$2,$3,$4,'active')", [contextId, authUserId, kind, primaryOwnerId]);
          await c.query('insert into auth.sessions(id,user_id,created_at,updated_at) values($1,$2,now(),now())', [sessionId, authUserId]);
          await c.query('insert into private.account_sessions(session_id,auth_user_id,active_context_id) values($1,$2,$3)', [sessionId, authUserId, contextId]);
          if (slot) {
            await c.query('insert into public.admin_memberships(context_id,slot) values($1,$2)', [contextId, slot]);
            await c.query('insert into private.admin_secrets(context_id,settings_key_hash,settings_enrolled_at,approval_key_hash,approval_enrolled_at) values($1,$2,now(),$3,now())',
              [contextId, await hashCredentialAsync('settings:' + contextId + ':' + settingsKey),
                await hashCredentialAsync('approval:' + contextId + ':' + approvalKey)]);
          }
          if (managerKey) await c.query('insert into private.manager_operation_keys(manager_context_id,key_hash,issued_at) values($1,$2,now())', [contextId, await hashCredentialAsync(managerKey)]);
          const actor = { authUserId, contextId, sessionId, kind };
          await recordTermsAcceptance(c, actor, { accepted: true, version: PLATFORM_TERMS.version }, 'account_gate');
          const claims = { sub: authUserId, session_id: sessionId, role: 'authenticated' };
          const token = 'fixture.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.test';
          rows.push({ actor, slot, email, claims, token, settingsKey, approvalKey, managerKey, primaryOwnerId });
        }
        const [manager, otherManager, resident, assignedStaff, otherStaff] = rows.slice(8);
        const { rows: [own, other] } = await c.query(`insert into public.residences(primary_owner_id,name,status)
          values($1,'Isolated repair residence','approved'),($2,'Isolated separate residence','approved') returning id`, [manager.primaryOwnerId, otherManager.primaryOwnerId]);
        await c.query('insert into public.manager_assignments(manager_context_id,residence_id) values($1,$2),($3,$4)',
          [manager.actor.contextId, own.id, otherManager.actor.contextId, other.id]);
        const block = (await c.query("insert into public.blocks(residence_id,name) values($1,'North') returning id", [own.id])).rows[0];
        const floor = (await c.query('insert into public.floors(block_id,floor_number) values($1,1) returning id', [block.id])).rows[0];
        const room = (await c.query("insert into public.rooms(floor_id,room_number) values($1,'1') returning id", [floor.id])).rows[0];
        const bed = (await c.query('insert into public.beds(room_id,bed_number) values($1,1) returning id', [room.id])).rows[0];
        const { rows: [allocation] } = await c.query(`insert into public.allocations(resident_context_id,room_id,bed_id,primary_owner_id)
          values($1,$2,$3,$4) returning id`, [resident.actor.contextId, room.id, bed.id, resident.primaryOwnerId]);
        const { rows: [assignment] } = await c.query(`insert into public.staff_assignments(staff_context_id,residence_id,created_by_manager_id)
          values($1,$2,$3),($4,$5,$6) returning id`, [assignedStaff.actor.contextId, own.id, manager.actor.contextId, otherStaff.actor.contextId, other.id, otherManager.actor.contextId]);
        const oldPhoto = crypto.randomUUID();
        await c.query(`insert into public.media_assets(id,owner_context_id,owner_auth_user_id,purpose,residence_id,object_path,byte_size,sha256,state)
          values($1::uuid,$2::uuid,$3,'maintenance',$4,'contexts/'||$2::uuid::text||'/'||$1::uuid::text||'.png',1,repeat('a',64),'ready')`, [oldPhoto, rows[0].actor.contextId, rows[0].actor.authUserId, own.id]);
        await c.query('set local session_replication_role = origin');
        // Recording the seeded identities through their real guards restores the
        // retained targets that the regular housing insert triggers capture.
        await c.query(`insert into private.residence_history_targets(residence_id,original_primary_owner_id,original_name,original_registered_at)
          select id,primary_owner_id,name,registered_at from public.residences where id=any($1::uuid[])`, [[own.id, other.id]]);
        await c.query("insert into private.housing_reference_targets(id,kind,residence_id) values($1,'room',$2)", [room.id, own.id]);
        await c.query("insert into private.housing_reference_targets(id,kind,residence_id,parent_id) values($1,'allocation',$2,$3)", [allocation.id, own.id, room.id]);
        return { people: rows, housing: { assignmentId: assignment.id, oldPhoto } };
      });

      stage = 'direct database roles';
      for (const person of people) {
        for (const role of ['authenticated', 'pinevela_backend']) {
          const result = await db.system(async c => {
            await c.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify(person.claims)]);
            await c.query(role === 'authenticated' ? 'set local role authenticated' : 'set local role pinevela_backend');
            return (await c.query(`select private.current_context_id() as context, (
              select count(*)::int from public.admin_memberships where status='active'
            ) as administrators`)).rows[0];
          });
          equal(result.context, person.slot && role === 'authenticated' ? null : person.actor.contextId, 'Database context for slot ' + person.slot + ' via ' + role);
          equal(result.administrators, person.slot && role === 'pinevela_backend' ? 5 : 0, 'Roster respects the database role and active context');
        }
      }

      process.env.PINEVELA_PUBLIC_ORIGIN = '';
      process.env.SUPABASE_URL = provider;
      process.env.SUPABASE_ANON_KEY = 'sb_publishable_workspace_test';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'workspace_test_only';
      delete process.env.RESEND_API_KEY;
      delete process.env.SUPPORT_MAILPIT_URL;
      const byToken = new Map(people.map(person => [person.token, person]));
      globalThis.fetch = async (input, init) => {
        const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
        if (url.origin === provider && url.pathname === '/auth/v1/user') {
          const token = new Headers(init?.headers).get('authorization')?.replace(/^Bearer /, '') ?? '';
          const person = byToken.get(token);
          return person ? Response.json({ id: person.actor.authUserId, email: person.email, email_confirmed_at: new Date().toISOString() })
            : Response.json({}, { status: 401 });
        }
        assert.fail('Unexpected provider request in the isolated test.');
      };
      ({ app } = createSupabaseApp(db));
      listener = app.listen(0, '127.0.0.1');
      await once(listener, 'listening');
      const origin = 'http://127.0.0.1:' + (listener.address() as AddressInfo).port;
      type Person = typeof people[number];
      async function request(path: string, person?: Person, body?: unknown, headers: Record<string, string> = {}, method = body === undefined ? 'GET' : 'POST') {
        const response = await nativeFetch(origin + path, {
          method,
          headers: { origin, ...(person ? { cookie: 'pv_sb_access=' + person.token } : {}), 'Content-Type': 'application/json', ...headers },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          signal: AbortSignal.timeout(12000),
        });
        return { status: response.status, data: await response.json(), cache: response.headers.get('cache-control') };
      }

      stage = 'HTTP workspace matrix';
      const [ceo, coo, market, cto, finance, primary, anotherUser, supportAgent, manager, otherManager, resident, assignedStaff, otherStaff] = people;
      const workspaceKeys: Record<number, string[]> = {
        1: ['workspace','residences','managerRestrictions','boardRequests','activities','digitalMarketApps','digitalMarketStores','paymentRecords','allUsersData'],
        2: ['workspace','residences','managerRestrictions','boardRequests'],
        3: ['workspace','digitalMarketApps','digitalMarketStores'],
        4: ['workspace'],
        5: ['workspace','paymentRecords'],
      };
      const reads = [
        ['/api/admin/dashboard-directories', []], ['/api/admin/all-users', []], ['/api/admin/messages/accounts', []],
        ['/api/admin/customer-service', []], ['/api/activities', []],
        ['/api/customer-service/tickets', [4]], ['/api/customer-service/reports', [4]], ['/api/customer-service/content-checks', []],
        ['/api/admin/hostels', [2]], ['/api/manager-verifications', [2]],
        ['/api/verification-teams', [2]], ['/api/board-requests', [2]],
        ['/api/admin/digital-market/stores', [3]], ['/api/admin/digital-market/applications', [3]], ['/api/admin/reports', [3]],
        ['/api/database/status', [4]], ['/api/admin/payments', [5]], ['/api/admin/payments/reversals', [5]],
        ['/api/admin/governance', [2,3,4,5]], ['/api/admin/settings/pricing', [2,3,4,5]], ['/api/notifications', [2,3,4,5]],
      ] as const;
      for (const person of people.filter(person => person.slot)) {
        equal((await request('/api/auth/me', person)).data.administratorSlot, person.slot, 'Profile uses the authenticated slot');
        const workspace = await request('/api/admin/workspace', person);
        equal(workspace.status, 200, 'Workspace is available for slot ' + person.slot);
        equal(Object.keys(workspace.data).sort(), workspaceKeys[person.slot].sort(), 'Exact data fields for slot ' + person.slot);
        for (const [path, permitted] of reads) {
          const allowed = person.slot === 1 || (permitted as readonly number[]).includes(person.slot);
          equal((await request(path, person)).status, allowed ? 200 : 403, path + ' for slot ' + person.slot);
        }
      }
      equal((await request('/api/admin/workspace')).status, 401, 'Workspace requires authentication');
      equal((await request('/api/admin/workspace', primary)).status, 403, 'Primary account cannot open any workspace');
      equal((await request('/api/admin/workspace?slot=1', coo)).status, 400, 'The browser cannot select an administrator slot');

      stage = 'hostel maintenance boundaries';
      const ticketsPath = '/api/issue-reports';
      const reported = await request(ticketsPath, resident, { title: 'Isolated leaky tap report', description: 'The kitchen tap needs repair.', category: 'Plumbing' });
      equal(reported.status, 201, 'The reporting resident can file a repair');
      const issueId = reported.data.id, ticketPath = ticketsPath + '/' + issueId;
      const staffChoice = { staffId: housing.assignmentId, timeframe: '24h' };
      const managerHeaders = { 'X-PineVela-Manager-Key': manager.managerKey };
      equal((await request(ticketsPath, primary)).status, 403, 'A primary user cannot view hostel tickets directly');
      const containsIssue = async (person: Person) => {
        const result = await request(ticketsPath, person);
        equal(result.status, 200, 'An eligible housing portal can open its ticket list');
        return result.data.some((issue: { id: string }) => issue.id === issueId);
      };
      equal(await containsIssue(resident), true, 'Resident sees their own report');
      equal(await containsIssue(manager), true, 'The property manager sees the report');
      equal(await containsIssue(otherManager), false, 'Managers cannot read tickets from another property');
      equal(await containsIssue(assignedStaff), false, 'Staff cannot read an unassigned report');
      equal((await request(ticketPath + '/assign', otherManager, staffChoice, { 'X-PineVela-Manager-Key': otherManager.managerKey })).status, 404, 'A foreign manager cannot assign the report');
      equal((await request(ticketPath + '/assign', manager, staffChoice, managerHeaders)).data.workflowState, 'assigned', 'The property manager can assign the repair');
      equal(await containsIssue(assignedStaff), true, 'Assigned staff can view the report');
      equal(await containsIssue(otherStaff), false, 'Staff from another property cannot view the report');

      const oldNotice = await db.system(c => notify(c, [ceo.actor.contextId, manager.actor.contextId], {
        category: 'issue_report', title: 'Retained repair notice', message: 'An older notice that refers to the repair.', link: '/manager/dashboard',
      }));
      equal((await request('/api/device-push/open/' + oldNotice, manager)).status, 200, 'Housing recipients retain their notification links');
      equal((await request('/api/device-push/open/' + oldNotice, ceo)).status, 404, 'Admins cannot reopen historical hostel notifications');
      equal((await request('/api/notifications', ceo)).data.some((n: { id: string }) => n.id === oldNotice), false, 'Admin inbox excludes historical repairs');
      equal((await request('/api/media/' + housing.oldPhoto, ceo)).status, 404, 'An admin cannot open even their legacy maintenance photograph');

      for (const admin of [ceo, coo, market, cto, finance]) {
        equal((await request(ticketsPath, admin)).status, 403, 'Every admin is denied ticket reads');
        equal((await request(ticketsPath, admin, { title: 'Attempted repair report' })).status, 403, 'Every admin is denied ticket creation');
        equal((await request(ticketPath, admin, { title: 'Attempted replacement' }, {}, 'PUT')).status, 403, 'Every admin is denied ticket editing');
        equal((await request(ticketPath + '/assign', admin, staffChoice)).status, 403, 'Every admin is denied assignment actions');
        equal((await request('/api/storage/upload-maintenance-image', admin, {})).status, 403, 'Every admin is denied maintenance uploads');
      }
      equal((await request(ticketPath + '/accept-assignment', assignedStaff, {})).data.workflowState, 'accepted', 'Assigned staff can accept');
      equal((await request(ticketPath + '/staff-complete', assignedStaff, { completionNotes: 'Tap replaced.' })).data.workflowState, 'staff_completed', 'Assigned staff can complete the repair');
      equal((await request(ticketPath + '/student-confirm', resident, { isResolved: true, rating: 5 })).data.workflowState, 'resident_confirmed', 'The reporting resident can confirm completion');
      equal((await request(ticketPath + '/manager-close', manager, {}, managerHeaders)).data.workflowState, 'closed', 'The property manager can close the ticket');
      for (const person of [coo, ceo, manager, resident, assignedStaff, otherManager, otherStaff]) {
        const result = await db.system(async c => {
          await c.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify(person.claims)]);
          await c.query('set local role pinevela_backend');
          return (await c.query(`select exists(select 1 from public.maintenance_issues where id=$1) as ticket,
            exists(select 1 from private.housing_issue_details where id=$1) as projection,
            exists(select 1 from public.maintenance_events where issue_id=$1) as events,
            exists(select 1 from public.repair_reviews where issue_id=$1) as review,
            exists(select 1 from public.media_assets where id=$2) as old_photo,
            exists(select 1 from private.account_activity_feed where resource_id=$1) as activity`, [issueId, housing.oldPhoto])).rows[0];
        });
        const allowed = [manager, resident, assignedStaff].includes(person);
        equal(result, { ticket: allowed, projection: allowed, events: allowed, review: allowed, old_photo: false, activity: allowed },
          'Database policy protects the report, activity, private photograph and related history');
      }

      stage = 'shared dashboard overview';
      await db.system(c => c.query(`insert into private.audit_events(actor_context_id,event_type,resource_type,resource_id,event_data,occurred_at)
        select $1, 'overview_test_event_' || n, 'verification_case', $2, '{"privateDetail":"Internal case notes"}', clock_timestamp() - n * interval '1 second'
        from generate_series(1, 6) as n`, [ceo.actor.contextId, crypto.randomUUID()]));
      const directories = (await request('/api/admin/dashboard-directories', ceo)).data;
      const managerRequests = (await request('/api/manager-verifications', ceo)).data;
      const activity = (await request('/api/activities', ceo)).data;
      const liveReceipts = directories.paymentRecords.filter((p: any) => p.mode === 'live' && p.paidAt);
      const accountCounts = directories.allUsersData.breakdown;
      const expectedOverview = {
        totalAccounts: directories.allUsersData.totalUsers, usersAndResidents: accountCounts.residents,
        managers: accountCounts.managers, staff: accountCounts.staff, officers: accountCounts.officers, merchants: accountCounts.merchants,
        residents: directories.allUsersData.users.filter((account: any) => account.role === 'student').length,
        totalResidences: directories.residences.length,
        hostels: directories.residences.filter((row: any) => /hostel/i.test(row.wing)).length,
        hotels: directories.residences.filter((row: any) => /hotel/i.test(row.wing)).length,
        lounges: directories.residences.filter((row: any) => /lounge/i.test(row.hostel_type)).length,
        pendingManagerRequests: managerRequests.filter(pendingManagerRegistration).length,
        activeStores: directories.digitalMarketStores.filter((store: any) => store.isActive).length,
        residenceFees: liveReceipts.filter((p: any) => p.purpose === 'housing').reduce((total: number, p: any) => total + p.netAmount, 0),
        marketplaceFees: liveReceipts.filter((p: any) => p.purpose !== 'housing').reduce((total: number, p: any) => total + p.netAmount, 0),
        activities: activity.slice(0, 5).map(({ text, time }: { text: string; time: string }) => ({ text, time })),
      };
      for (const person of [ceo, coo, market, cto, finance]) {
        const result = await request('/api/admin/overview', person);
        equal(result.status, 200, 'Shared Overview is available for slot ' + person.slot);
        equal(result.cache, 'private, no-store', 'Shared Overview is private');
        equal(Object.keys(result.data).sort(), [...administratorOverviewCounts, 'residenceFees', 'marketplaceFees', 'activities'].sort(), 'Only approved aggregate fields reach the browser');
        equal(result.data, expectedOverview, 'All administrative Overviews agree with the CEO sources');
        equal(result.data.activities.length, 5, 'Audit summary limits the activity count');
      }
      equal((await request('/api/admin/overview')).status, 401, 'Overview requires authentication');
      equal((await request('/api/admin/overview', primary)).status, 403, 'Primary account cannot see admin aggregates');
      equal((await request('/api/admin/overview?slot=1', coo)).status, 400, 'The overview does not accept account selectors');
      equal((await request('/api/admin/overview', coo, undefined, { 'X-PineVela-Profile-Context': ceo.actor.contextId })).status, 409, 'Overview rejects a mismatched portal context');
      equal((await request('/api/admin/overview', ceo, {})).status, 404, 'Overview is read-only');

      stage = 'CTO support inbox and participants';
      const inbox = '/api/customer-service/tickets';
      equal((await request(inbox)).status, 401, 'Support inbox requires authentication');
      equal((await request(inbox, primary)).status, 403, 'Ordinary user cannot read the support inbox');
      const invitePath = '/api/admin/customer-service/invitations';
      equal((await request(invitePath, cto, { email: supportAgent.email, fullName: 'Support workspace check', privateKey: cto.approvalKey })).status, 403, 'CTO cannot grant staff access to support');
      const invitation = await request(invitePath, ceo, { email: supportAgent.email, fullName: 'Support workspace check', privateKey: ceo.approvalKey });
      equal(invitation.status, 201, 'CEO can still invite support staff');
      equal((await request('/api/auth/support-invitation/accept', supportAgent, { invitationToken: invitation.data.invitationToken })).status, 200, 'A verified primary identity can accept its invitation');
      equal((await request(inbox, supportAgent)).status, 200, 'Invited support team retains case access');

      const ownerPath = '/api/support/tickets';
      const opened = await request(ownerPath, primary, {
        subject: 'Support workspace verification', body: 'Can we check my account settings together?',
        category: 'account', type: 'question', source: '/help', requestKey: crypto.randomUUID(),
      });
      equal(opened.status, 201, 'A user starts a support case through Help');
      const casePath = inbox + '/' + opened.data.id;
      const requesterPath = ownerPath + '/' + opened.data.id;
      const supportLink = '/customer-service?ticket=' + opened.data.id;
      equal((await request(casePath, cto)).status, 200, 'CTO can open user feedback');
      equal((await request(casePath, ceo)).status, 200, 'CEO retains access to feedback');
      equal((await request(casePath, market)).status, 403, 'Marketplace cannot open the general support case');
      equal((await request(requesterPath, anotherUser)).status, 404, 'A different user cannot open the case by ID');
      equal((await request(casePath, cto, undefined, { 'X-PineVela-Profile-Context': ceo.actor.contextId })).status, 409, 'CTO cannot impersonate another operator');
      const ctoFeed = (await request('/api/notifications', cto)).data;
      const ctoAlert = ctoFeed.find((n: any) => n.link === supportLink);
      equal(Boolean(ctoAlert), true, 'CTO receives the new case alert');
      equal((await request('/api/notifications', coo)).data.some((n: any) => n.link === supportLink), false, 'Case subjects are not sent to the COO');
      equal((await request('/api/device-push/open/' + ctoAlert.id, cto)).data.destination, supportLink, 'CTO alert opens the exact case in the support desk');

      const reply = { body: 'I can help you check those settings.', requestKey: crypto.randomUUID(), version: opened.data.version };
      equal((await request(casePath + '/replies', coo, reply)).status, 403, 'COO cannot write a support reply');
      const answered = await request(casePath + '/replies', cto, reply);
      equal(answered.status, 200, 'CTO can reply to a user');
      equal(answered.data.status, 'awaiting_user', 'Case waits for the user after the CTO reply');
      const note = await request(casePath + '/replies', cto, {
        body: 'This is an internal note.', requestKey: crypto.randomUUID(), version: answered.data.version, internal: true,
      });
      equal(note.status, 200, 'CTO can keep an internal case note');
      equal((await request(requesterPath, primary)).data.messages.map((m: any) => m.body), [opened.data.messages[0].body, reply.body], 'Requester sees the direct reply and cannot see the internal note');
      equal((await request(requesterPath + '/replies', primary, {
        body: 'Thank you. I found the setting.', requestKey: crypto.randomUUID(), version: note.data.version,
      })).status, 200, 'Requester can reply in the same conversation');
      for (const person of [ceo, coo, market, cto, finance, primary, anotherUser, supportAgent]) {
        const messages = await db.system(async c => {
          await c.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify(person.claims)]);
          await c.query('set local role pinevela_backend');
          return (await c.query('select internal from private.support_messages where ticket_id=$1', [opened.data.id])).rows;
        });
        equal(messages.length, [ceo, cto, supportAgent].includes(person) ? 4 : person === primary ? 3 : 0, 'Support conversation respects RLS for slot ' + person.slot);
      }

      stage = 'verified direct support outreach';
      const outreach = { email: primary.email.toUpperCase(), subject: 'Follow-up on account settings', body: 'Please reply here if you need anything else.', requestKey: crypto.randomUUID() };
      for (const person of [coo, market, finance, primary, supportAgent])
        equal((await request(inbox, person, outreach)).status, 403, 'Only authorized administrators can start support outreach');
      equal((await request(inbox, cto, { ...outreach, requesterId: anotherUser.actor.contextId })).status, 400, 'Outreach rejects client-supplied ownership');
      await db.statement('update auth.users set email_confirmed_at=null where id=$1', [anotherUser.actor.authUserId]);
      equal((await request(inbox, cto, { ...outreach, email: anotherUser.email })).status, 404, 'An unverified mailbox cannot receive a support case');
      const contacted = await request(inbox, cto, outreach);
      equal(contacted.status, 201, 'CTO can start a private conversation');
      equal(contacted.data.requesterId, primary.actor.contextId, 'The verified email resolves the exact primary recipient');
      equal(contacted.data.messages.map((m: any) => [m.authorRole, m.body]), [['admin', outreach.body]], 'The first message belongs to the operator');
      equal((await request(inbox, cto, outreach)).data.id, contacted.data.id, 'Exact retries open the same case');
      equal((await request(inbox, cto, { ...outreach, body: 'Different message using the existing key.' })).status, 409, 'An existing key cannot replace the sent message');
      equal((await request(ownerPath + '/' + contacted.data.id, primary)).status, 200, 'The recipient opens outreach through Help');
      const deliveries = (await db.statement(`select recipient_email from private.support_email_outbox where ticket_id=$1`, [contacted.data.id])).rows;
      equal(deliveries.map(row => row.recipient_email), [primary.email], 'Outreach enqueues one correctly addressed email');
      equal((await request('/api/notifications', primary)).data.filter((n: any) => n.link === '/help?ticket=' + contacted.data.id).length, 1, 'Outreach creates one in-app notification');

      const notice = await db.system(c => notify(c, [ceo.actor.contextId, coo.actor.contextId], {
        category: 'support', title: 'Review checked', message: 'Scoped test notice', link: supportLink,
      }));
      equal((await request('/api/device-push/open/' + notice, ceo)).data.destination, supportLink, 'CEO opens the support alert in its desk');
      equal((await request('/api/device-push/open/' + notice, coo)).data.destination, '/admin/dashboard', 'Other admins open shared alerts in their permitted dashboard');

      stage = 'HTTP write boundaries and shared approvals';
      for (const person of [coo, market, finance])
        equal((await request('/api/settings', person, { maintenanceMode: true, settingsKey: person.settingsKey })).status, 403, 'Platform maintenance is isolated');
      const announcement = 'We are applying a database update. PineVela will reopen after verification.';
      for (const person of [coo, market, finance, primary])
        equal((await request('/api/settings', person, { announcement, settingsKey: person.settingsKey })).status, 403, 'Announcement publishing requires the CTO or CEO role');
      equal((await request('/api/settings', cto, { announcement, contactDetails: EMPTY_CONTACT_DETAILS, settingsKey: cto.settingsKey })).status, 403, 'Mixed CEO-only fields deny the whole request');
      equal((await request('/api/settings', cto, { announcement, settingsKey: 'wrong-settings-key' })).status, 403, 'The CTO must supply the current settings key');
      equal((await request('/api/admin/payments/receiving-account', finance, { code: '', settingsKey: finance.settingsKey })).status, 403, 'Only the CEO changes the receiving account');
      equal((await request('/api/admin/governance/preview', finance, { scopes: ['total'] })).status, 403, 'Operational staff cannot enumerate an ad hoc system wipe');
      equal((await request('/api/admin/digital-market/approve-application', cto, {})).status, 403, 'CTO cannot decide merchant applications');
      equal((await request('/api/admin/dispatch-verification-team', market, {})).status, 403, 'Marketplace cannot dispatch housing inspectors');
      equal((await request('/api/settings', cto, { announcement, maintenanceMode: true, settingsKey: cto.settingsKey })).status, 200, 'CTO publishes the reason and starts maintenance with own key');
      equal((await request('/api/settings')).data.announcement, announcement, 'Public settings expose the maintenance explanation during the pause');
      equal((await request('/api/settings')).data.maintenanceMode, true, 'Publishing the reason does not bypass maintenance');
      equal((await request('/api/settings', cto, { announcement, settingsKey: cto.settingsKey })).status, 200, 'Identical announcement requests are safe to retry');
      equal((await request('/api/settings', cto, { maintenanceMode: false, maintenanceRecoveryMessage: 'Isolated verification complete.', settingsKey: cto.settingsKey })).status, 200, 'CTO restores service with own key');
      equal((await request('/api/auth/me', primary)).status, 200, 'Primary workflow still works after service is restored');
      const announcementsFor = (feed: Awaited<ReturnType<typeof readNotifications>>) => feed.filter(n => n.category === 'system_announcement' && n.message === announcement);
      equal(announcementsFor((await request('/api/notifications', primary)).data).length, 1, 'Returning users see the published announcement once');
      equal(announcementsFor(await db.readActor(primary.actor, c => readNotifications(c, primary.actor, true))).length, 1, 'Seller notification filtering keeps global announcements');
      equal(announcementsFor((await request('/api/notifications', coo)).data).length, 0, 'The broadcast targets non-admin accounts');

      const { registrationFee, semesterFee, subscriptionPrices, commission } = (await request('/api/settings')).data;
      const prices = { registrationFee: registrationFee < 1000000 ? registrationFee + 1 : registrationFee - 1, semesterFee, subscriptionPrices, commission };
      equal((await request('/api/admin/governance/pricing', coo, { prices, reason: 'Price review fixture', settingsKey: coo.settingsKey })).status, 403, 'Only Finance and CEO can open a pricing proposal');
      const proposed = await request('/api/admin/governance/pricing', finance, { prices, reason: 'Price review fixture', settingsKey: finance.settingsKey });
      equal(proposed.status, 200, 'Finance can propose pricing with own key');
      const pricePath = '/api/admin/governance/pricing/' + proposed.data.id;
      equal((await request(pricePath + '/apply', finance, { settingsKey: finance.settingsKey })).status, 403, 'Only CEO can apply reviewed pricing');
      equal((await request(pricePath + '/apply', ceo, { settingsKey: ceo.settingsKey })).status, 409, 'CEO still needs independent approvals');
      for (const reviewer of [coo, cto])
        equal((await request(pricePath + '/vote', reviewer, { decision: 'approved', settingsKey: reviewer.settingsKey })).status, 200, 'Cross-role keyed pricing vote');
      equal((await request(pricePath + '/apply', ceo, { settingsKey: ceo.settingsKey })).status, 200, 'CEO applies pricing after the required votes');
      equal((await request('/api/settings')).data.registrationFee, prices.registrationFee, 'Only the reviewed price is applied');

      stage = 'session expiry';
      await db.statement("update auth.sessions set not_after=now()-interval '1 second' where id=$1", [market.actor.sessionId]);
      equal((await request('/api/admin/workspace', market)).status, 401, 'Revoked native session cannot use the workspace');
      equal((await request('/api/admin/overview', market)).status, 401, 'Revoked native session cannot read shared statistics');
    } finally {
      if (app) { await app.locals.closeRealtime?.(); await app.locals.closeSupport?.(); }
      if (listener) await new Promise<void>(resolve => listener!.close(() => resolve()));
      globalThis.fetch = nativeFetch;
      await db.close();
    }
  });
  console.log(JSON.stringify({ passed: true, checks, isolated: true }));
} catch (error: any) {
  console.error(JSON.stringify({ passed: false, stage, checks, code: error?.code,
    ...Object.fromEntries(['table', 'column', 'constraint'].flatMap(key =>
      /^[a-z][a-z0-9_]*$/.test(error?.[key] || '') ? [[key, error[key]]] : [])),
    ...(error instanceof assert.AssertionError ? { verification: String(error.message).split('\n')[0] } : {}) }));
  process.exitCode = 1;
}
