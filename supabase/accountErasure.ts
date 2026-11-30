import type { Express, RequestHandler, Response } from 'express';
import type { PoolClient } from 'pg';
import { ApiError, SupabaseDatabase, uuid, type VerifiedActor } from './db.js';
import { bodyFields, requireAdministrator } from './adminSettings.js';
import { checkApprovalKey, deniedApprovalKey, requireApprovalGrant } from './adminGovernance.js';
import { clearAuthCookies, verifiedClaims, type AuthRequest, type SupabaseAuth } from './auth.js';
import { checkAccountReviewContext, findPendingAccountReview, requireNoPendingAccountReview } from './accountReviews.js';
import { releaseResidentRoom } from './housing.js';
import { notify, notifyAdministrators } from './notifications.js';
import { queueAccountActionEmail, verifiedAccountActionRecipients } from './accountActionEmail.js';

const confirmation = 'ERASE APPROVED ACCOUNT';
const erasureAdmission = { accountPolicyChange: true, residenceFreezeChange: true };
type Scope = { subjects: string[]; contexts: string[]; kind: string };

export class DeletionScheduledError extends ApiError {
  constructor(readonly reactivationDeadline: Date, readonly canReactivate: boolean, windowOpen = canReactivate) {
    super(423, windowOpen
      ? 'Your account is scheduled for deletion. You can still reactivate it with your primary email and password.'
      : 'Your account is scheduled for deletion and the reactivation window has ended.',
      'account_deletion_scheduled');
  }
}

/** Called after provider password proof and before writing an app binding. */
export async function checkDeletionAtSignIn(c: PoolClient, subject: string, reactivate: boolean) {
  const pending = (await c.query<{ id: string; deadline: Date; available: boolean; can_restore: boolean }>(`
    select e.id,e.deadline,e.deadline>clock_timestamp() as available, x.auth_user_id=$1 as can_restore
    from private.account_erasures e join public.account_contexts x on x.id=e.target_context_id
    where e.state='scheduled' and e.subjects @> array[$1::uuid]`, [subject])).rows[0];
  if (!pending) {
    if (reactivate) throw new ApiError(409, 'There is no scheduled deletion to cancel. Sign in as usual.');
    return;
  }
  if (!pending.available || !pending.can_restore || !reactivate)
    throw new DeletionScheduledError(pending.deadline, pending.available && pending.can_restore, pending.available);
  const restored = await c.query(`update private.account_erasures set state='reactivated',decided_at=clock_timestamp()
    where id=$1 and state='scheduled' and deadline>clock_timestamp()`, [pending.id]);
  if (!restored.rowCount) throw new DeletionScheduledError(pending.deadline, false);
}

function reasonText(raw: unknown) {
  if (typeof raw !== 'string' || raw.trim().length < 3 || raw.length > 500 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(raw))
    throw new ApiError(400, 'Enter a reason of 3–500 characters.');
  return raw.trim();
}

async function preview(c: PoolClient, target: string, reviewed = false) {
  const scope = (await c.query<Scope>('select * from private.account_erasure_scope($1)', [target])).rows[0];
  if (!scope) throw new ApiError(404, 'Account not found.');
  const { rows: [data] } = await c.query<{ blockers: string[]; portals: { kind: string; status: string }[]; activeRooms: number }>(`
    select private.account_erasure_blockers($1,$2,$3) as blockers,
      (select count(*)::int from public.allocations a where a.resident_context_id=any($2::uuid[])
        and a.ended_at is null) as "activeRooms",
      (select jsonb_agg(jsonb_build_object('kind',x.kind,'status',x.status) order by x.kind)
       from public.account_contexts x where x.id=any($2::uuid[])) as portals`, [scope.subjects, scope.contexts, reviewed]);
  const pendingReview = reviewed ? await findPendingAccountReview(c, target, scope.contexts, scope.subjects) : null;
  return { scope, ...data, pendingReview };
}

async function checkAvailable(c: PoolClient, scope: Scope, blockers: string[], reviewed = false) {
  if (blockers.length) throw new ApiError(409, 'Deletion needs review. ' + blockers.join('. ') + '.', 'account_erasure_blocked');
  await c.query(`update private.account_erasures set state='expired',decided_at=clock_timestamp()
    where state='review' and subjects && $1::uuid[] and (deadline<=clock_timestamp()
      or roster_revision is distinct from (select roster_revision from private.admin_pricing_state where singleton))`, [scope.subjects]);
  if ((await c.query(`select 1 from private.account_erasures where subjects && $1::uuid[]
    and (state='review' or (not $2::boolean and state='scheduled'))`, [scope.subjects,reviewed])).rowCount)
    throw new ApiError(409, 'An account deletion request already covers this sign-in.');
}

export async function scheduleAccountErasure(c: PoolClient, a: VerifiedActor, proof: { authUserId: string; sessionId: string }, reason: string) {
  if (a.kind !== 'primary' || proof.authUserId !== a.authUserId || proof.sessionId === a.sessionId ||
      !(await c.query(`select 1 from auth.sessions where id=$1 and user_id=$2
        and created_at>clock_timestamp()-interval '5 minutes' and (not_after is null or not_after>clock_timestamp()) for share`,
        [proof.sessionId,a.authUserId])).rowCount)
    throw new ApiError(403, 'Confirm your own account with its current password.');
  const { scope, blockers } = await preview(c, a.contextId);
  await checkAvailable(c, scope, blockers);
  const result = (await c.query(`insert into private.account_erasures(mode,target_context_id,target_kind,subjects,contexts,reason,state,deadline)
    values('self',$1,$2,$3,$4,$5,'scheduled',clock_timestamp()+interval '720 hours')
    returning id,deadline as "reactivationDeadline"`, [a.contextId, scope.kind, scope.subjects, scope.contexts, reason])).rows[0];
  await c.query('delete from private.account_sessions where auth_user_id=any($1::uuid[])', [scope.subjects]);
  await c.query('delete from auth.sessions where user_id=any($1::uuid[])', [scope.subjects]);
  return result;
}

async function currentAdmin(c: PoolClient, a: VerifiedActor) {
  const { rows: [row] } = await c.query<{ roster: { id: string; slot: number }[]; revision: string }>(
    `select private.recovery_roster() as roster,roster_revision as revision
      from private.admin_pricing_state where singleton and private.approval_authorized_context()=$1`,[a.contextId]);
  if (!row) throw new ApiError(403, 'Confirm with your current private approval key.');
  const slot = row.roster.find(member => member.id === a.contextId)?.slot;
  if (!slot || row.roster.length < 2 || !row.roster.some(member => member.slot === 1))
    throw new ApiError(409, 'The founder and at least one other active administrator must enroll approval keys.');
  return { ...row, slot };
}

export async function proposeAccountErasure(c: PoolClient, a: VerifiedActor, target: string, reason: string) {
  const admin = await currentAdmin(c, a);
  const { scope, blockers, pendingReview } = await preview(c, target, true);
  requireNoPendingAccountReview(pendingReview);
  await checkAvailable(c, scope, blockers, true);
  const { rows: [{ id }] } = await c.query<{ id: string }>(`
    insert into private.account_erasures(mode,target_context_id,target_kind,subjects,contexts,reason,state,deadline,roster_revision)
    values('admin',$1,$2,$3,$4,$5,'review',clock_timestamp()+interval '24 hours',$6) returning id`,
    [target, scope.kind, scope.subjects, scope.contexts, reason, admin.revision]);
  await c.query("insert into private.account_erasure_votes(erasure_id,administrator_id,slot,decision) values($1,$2,$3,'approved')",
    [id, a.contextId, admin.slot]);
  await notify(c, admin.roster.map(member => member.id), { category: 'admin_governance',
    title: 'Account deletion proposed', message: 'A deletion request needs two independent approvals and founder confirmation.',
    sender: a.contextId, link: 'governance' });
  return { success:true, id, message: 'Deletion proposed. A second administrator must approve it.' };
}

async function executeAccountErasure(c: PoolClient, id: string) {
  const { rows: [request] } = await c.query<{subjects:string[];contexts:string[];reason:string}>(
    'select subjects,contexts,reason from private.account_erasures where id=$1 for update', [id]);
  if (!request) throw new ApiError(404, 'Account deletion request not found.');
  await c.query('select id from auth.users where id=any($1::uuid[]) order by id for update', [request.subjects]);
  const recipients = await verifiedAccountActionRecipients(c, request.contexts);
  const { rows: [{ state }] } = await c.query<{ state: string }>('select private.execute_account_erasure($1) as state', [id]);
  if (state === 'deleted' || state === 'cleaning')
    await queueAccountActionEmail(c, {reference:id, action:'delete', reason:request.reason}, recipients);
  return state;
}

async function eraseApprovedAccount(c: PoolClient, a: VerifiedActor, id: string) {
  // Keep both the digital room release and permanent erasure in one transaction.
  // Read the server-saved scope again under the account and housing admission locks.
  const keys = (await c.query<{ id: string }>(`
    with eligible as materialized (
      select e.contexts from private.account_erasures e
      cross join lateral private.account_erasure_scope(e.target_context_id) s
      where e.id=$1 and (e.subjects,e.contexts,e.target_kind)=(s.subjects,s.contexts,s.kind)
        and cardinality(private.account_erasure_blockers(s.subjects,s.contexts,true))=0
    )
    select k.id from eligible e join public.allocations a on a.resident_context_id=any(e.contexts)
      join private.room_activation_keys k on k.room_id=a.room_id and k.claimed_by=a.resident_context_id
      where a.ended_at is null and k.revoked_at is null order by k.id`, [id])).rows;
  if (keys.length) await c.query('savepoint approved_room_release');
  for (const key of keys) await releaseResidentRoom(c,a,key.id,true,true);
  const state = await executeAccountErasure(c, id);
  if (keys.length && state === 'blocked') {
    const issue = (await c.query('select last_issue from private.account_erasures where id=$1',[id])).rows[0].last_issue;
    await c.query('rollback to savepoint approved_room_release');
    await c.query("update private.account_erasures set state='expired',last_issue=$2 where id=$1", [id,issue]);
  }
  return state;
}

export async function decideAccountErasure(c: PoolClient, a: VerifiedActor, id: string, decision: 'approved' | 'rejected' | 'erase') {
  const admin = await currentAdmin(c, a);
  const review = (await c.query<{ state: string; roster_revision: string; open: boolean }>(`
    select state,roster_revision,deadline>clock_timestamp() as open from private.account_erasures
    where id=$1 and mode='admin' for update`, [id])).rows[0];
  if (!review) throw new ApiError(404, 'Deletion review not found.');
  if (review.state !== 'review' || !review.open || review.roster_revision !== admin.revision)
    throw new ApiError(409, 'This deletion review closed or expired. Refresh account approvals.');
  if (decision === 'erase') {
    if (admin.slot !== 1) throw new ApiError(403, 'Only the founder can confirm erasure.');
    if (Number((await c.query("select count(*) as count from private.account_erasure_votes where erasure_id=$1 and decision='approved'", [id])).rows[0].count) < 2)
      throw new ApiError(409, 'Two different administrators must approve first.');
    await c.query("select set_config('pinevela.account_erasure_confirmation',$1,true)", [confirmation]);
    const state = await eraseApprovedAccount(c,a,id);
    if (state === 'deleted' || state === 'cleaning') await notifyAdministrators(c, {
      category: 'admin_governance', title: 'Account deletion confirmed', sender: a.contextId, link: 'governance',
      message: state === 'deleted' ? 'The founder confirmed permanent account deletion.' : 'The founder confirmed account deletion. Photograph cleanup is pending.',
    });
    return { state, message: state === 'deleted' ? 'The account was deleted.' : state === 'cleaning'
      ? 'The sign-in was erased. Photograph cleanup is pending.' : 'The linked data changed. Review the issue in Account Deletion History.' };
  }
  const vote = await c.query(`insert into private.account_erasure_votes(erasure_id,administrator_id,slot,decision)
    values($1,$2,$3,$4) on conflict do nothing`, [id, a.contextId, admin.slot, decision]);
  if (!vote.rowCount) throw new ApiError(409, 'Each administrator can vote once.');
  if (decision === 'rejected') await c.query("update private.account_erasures set state='rejected',decided_at=clock_timestamp() where id=$1", [id]);
  await notifyAdministrators(c, {category:'admin_governance', sender:a.contextId, link:'governance',
    title:decision==='rejected'?'Account deletion rejected':'Account deletion approval recorded',
    message:decision==='rejected'?'An administrator declined the deletion request. The review is closed.'
      :'An administrator approved the deletion request. The founder must still confirm permanent deletion.',
  });
  return { state: decision === 'rejected' ? 'rejected' : 'review', message: decision === 'rejected' ? 'Deletion declined.' : 'Approval recorded.' };
}

function route(work: (req: AuthRequest, res: Response) => Promise<unknown>): RequestHandler {
  return (req,res,next) => { work(req as AuthRequest,res).catch(next); };
}

export function installAccountErasure(app: Express, auth: SupabaseAuth) {
  const admin = '/api/admin/account-erasure';
  app.get(admin, auth.require(['admin'], 'shared'), route(async (req,res) => {
    const after = req.query.after === undefined ? null : uuid(req.query.after);
    const reference = req.query.reference === undefined ? null : uuid(req.query.reference);
    if (reference && after) throw new ApiError(400, 'Search by case reference or use history pagination.');
    res.json(await auth.db.authorizedRead(req.actor,['admin'],async c => {
      await requireAdministrator(c,req.actor);
      const rows = (await c.query(`
        select e.id, e.mode, e.reason,e.target_kind as "targetKind",
          case when e.state='review' and (e.deadline<=clock_timestamp() or e.roster_revision<>s.roster_revision)
            then 'expired' else e.state end as state,
          case when e.state='review' then p.display_name else null end as "targetName",
          e.requested_at as "requestedAt",e.deadline,e.deleted_at as "deletedAt",e.decided_at as "decidedAt",
          e.last_issue as issue,(e.finalized_by is not null) as "founderConfirmed",
          coalesce((select jsonb_agg(jsonb_build_object('slot',v.slot,'own',v.administrator_id=$1,'decision',v.decision,
              'at',v.decided_at) order by v.decided_at) from private.account_erasure_votes v where v.erasure_id=e.id),'[]') as votes,
          (select array_agg(distinct x.kind order by x.kind) from public.account_contexts x where x.id=any(e.contexts)) as portals
        from private.account_erasures e cross join private.admin_pricing_state s
        left join public.account_contexts x on x.id=e.target_context_id
        left join public.profiles p on p.id=x.auth_user_id
        where s.singleton and ($3::uuid is null or e.id=$3) and ($2::uuid is null or (e.requested_at,e.id)<
          (select a.requested_at,a.id from private.account_erasures a where a.id=$2))
        order by e.requested_at desc,e.id desc limit 51`, [req.actor.contextId,after,reference])).rows;
      const current = (await c.query(`select private.recovery_roster() as roster`)).rows[0].roster as {id: string; slot: number}[];
      return { entries: rows.slice(0,50), next: rows.length>50 ? rows[49].id : null,
        founder: current.some(m=>m.id===req.actor.contextId && m.slot===1),
        ready: current.length>=2 && current.some(m=>m.slot===1) && current.some(m=>m.id===req.actor.contextId) };
    }));
  }));
  app.get(admin+'/preview/:id',auth.require(['admin']),route(async(req,res)=>{
    const target = uuid(req.params.id);
    res.json(await auth.db.authorizedRead(req.actor,['admin'],async c=>{
      await requireAdministrator(c,req.actor);
      const { portals,blockers,activeRooms,pendingReview }=await preview(c,target,true);
      return { portals, blockers, activeRooms, pendingReview };
    }));
  }));
  const withKey = async <T>(req: AuthRequest, work: (c: PoolClient) => Promise<T>, erase = false) => {
    checkAccountReviewContext(req.actor,req.get('X-PineVela-Account-Context'));
    // Commit failed key attempts even when a later lifecycle transaction denies.
    const grant = await auth.db.authorizedSystem(req.actor,['admin'],c=>checkApprovalKey(c,req.actor,req.body.privateKey));
    deniedApprovalKey(grant);
    return auth.db.authorizedSystem(req.actor,['admin'],async c=>{
      await requireApprovalGrant(c,req.actor,grant);
      return work(c);
    },false,true,erase);
  };
  app.post(admin,auth.require(['admin']),route(async(req,res)=>{
    bodyFields(req.body,['targetId','reason','privateKey']);
    const target=uuid(req.body.targetId), reason=reasonText(req.body.reason);
    res.status(201).json(await withKey(req,c=>proposeAccountErasure(c,req.actor,target,reason)));
  }));
  app.post(admin+'/:id/decision',auth.require(['admin'], 'shared'),route(async(req,res)=>{
    bodyFields(req.body,['decision','privateKey','confirmation']);
    const id=uuid(req.params.id), { decision }=req.body;
    if (decision!=='approved' && decision!=='rejected' && !(decision==='erase' && req.body.confirmation===confirmation))
      throw new ApiError(400,'Confirm the intended decision.');
    res.json(await withKey(req,c=>decideAccountErasure(c,req.actor,id,decision),decision==='erase'));
  }));
  const self = '/api/auth/account-erasure';
  app.get(self,auth.require(['primary']),route(async(req,res)=>{
    res.json(await auth.db.authorizedRead(req.actor,['primary'],async c=>{
      const { portals,blockers }=await preview(c,req.actor.contextId);
      return { portals,blockers };
    }));
  }));
  app.post(self,auth.require(['primary']),route(async(req,res)=>{
    checkAccountReviewContext(req.actor,req.get('X-PineVela-Account-Context'));
    try { bodyFields(req.body,['reason','password','confirmed']); }
    catch { throw new ApiError(400,'Invalid account deletion request.'); }
    const reason=reasonText(req.body.reason);
    const password=req.body.password;
    if (req.body.confirmed!==true || typeof password!=='string' || !password || password.length>256)
      throw new ApiError(400,'Confirm deletion and enter your current password.');
    const email = await auth.db.authorizedRead(req.actor,['primary'],async c=>
      (await c.query('select email from auth.users where id=$1',[req.actor.authUserId])).rows[0]?.email);
    if (!email) throw new ApiError(403,'A verified email sign-in is required.');
    let proofSession: { access_token: string } | undefined;
    try {
      try { proofSession=await auth.provider('/token?grant_type=password',{email,password}); }
      catch(error) {
        if (error instanceof ApiError && error.status===401)
          throw new ApiError(403,'The current PineVela password is incorrect. Use Forgot Password if you originally signed up with Google.','current_password_invalid');
        throw error;
      }
      const token=proofSession!.access_token;
      const proof=verifiedClaims(token,await auth.provider('/user',undefined,token));
      const result=await auth.db.authorizedSystem(req.actor,['primary'],c=>scheduleAccountErasure(c,req.actor,proof,reason),false,true,true);
      clearAuthCookies(res);
      res.status(202).json(result);
    } finally {
      if (proofSession) void auth.provider('/logout?scope=local',{},proofSession.access_token).catch(()=>undefined);
    }
  }));
}

export async function eraseDueAccount(db: SupabaseDatabase) {
  const due = (await db.statement(`select 1 from private.account_erasures
    where state='scheduled' and deadline<=clock_timestamp() and (retry_at is null or retry_at<=clock_timestamp()) limit 1`)).rowCount;
  if (!due) return false;
  return db.system(async c=>{
    const item=(await c.query(`select id from private.account_erasures where state='scheduled' and deadline<=clock_timestamp()
      and (retry_at is null or retry_at<=clock_timestamp()) order by deadline limit 1 for update skip locked`)).rows[0];
    if (!item) return false;
    await c.query('savepoint erase_due_account');
    try { await executeAccountErasure(c,item.id); }
    catch(error) {
      await c.query('rollback to savepoint erase_due_account');
      await c.query(`update private.account_erasures set retry_at=clock_timestamp()+interval '15 minutes',
        last_issue='Database cleanup will retry' where id=$1`,[item.id]);
      console.error('[Account deletion] Scheduled cleanup will retry.', { sqlstate: /^[0-9A-Z]{5}$/.test((error as any)?.code) ? (error as any).code : undefined });
    }
    return true;
  },erasureAdmission);
}
