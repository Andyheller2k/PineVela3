/** Exercise erasure only on generated identities in a disposable PostgreSQL restore. */
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import express, { type ErrorRequestHandler } from 'express';
import type { PoolClient } from 'pg';
import { hashCredentialAsync } from '../accountSecurity.js';
import { termsAcceptance } from '../legalPolicy.js';
import { checkDeletionAtSignIn, DeletionScheduledError, eraseDueAccount, installAccountErasure } from '../supabase/accountErasure.js';
import { cleanErasedAccountMedia } from '../supabase/accountErasureWorker.js';
import { deliverAccountActionEmails } from '../supabase/accountActionEmail.js';
import { installAccountReviews } from '../supabase/accountReviews.js';
import { previewMessage, sendMessage } from '../supabase/adminMessages.js';
import { csrfBoundary, installSupabaseAuth, SupabaseAuth } from '../supabase/auth.js';
import { authProtectionContext } from '../supabase/authProtection.js';
import { ApiError, SupabaseDatabase, type VerifiedActor } from '../supabase/db.js';
import { recordTermsAcceptance } from '../supabase/legal.js';
import { installManagerRegistration } from '../supabase/managerRegistration.js';
import { installHousing } from '../supabase/housing.js';
import { decideManager, dispatchInspection, submitInspection } from '../supabase/inspections.js';
import { issueManagerKey } from '../supabase/managerKeys.js';
import { notify, readNotifications } from '../supabase/notifications.js';
import { withIsolatedBackup } from './lib/isolated-postgres.js';

const [backup, checkpoint] = process.argv.slice(2);
if (!backup || !checkpoint) throw new Error('Pass the Auth and migration-27 checkpoint IDs.');

async function authRecord(c: PoolClient, enrollment?: { email: string; nonce?: string }) {
  const authUserId = randomUUID(), email = enrollment?.email ?? `fixture-${authUserId}@example.test`;
  await c.query(`insert into auth.users(id,email,role,aud,email_confirmed_at,is_anonymous,raw_user_meta_data,created_at,updated_at)
    values($1,$2,'authenticated','authenticated',now(),false,$3,now(),now())`,[authUserId,email,
    JSON.stringify({name:'Verification fixture',pinevela_enrollment_token:enrollment?.nonce})]);
  await c.query("insert into auth.identities(user_id,provider_id,provider,identity_data) values($1::uuid,$1::text,'email',$2)",
    [authUserId,JSON.stringify({sub:authUserId,email,email_verified:true})]);
  return {authUserId,email};
}

async function verifiedPortal(c: PoolClient, owner: VerifiedActor, kind: 'manager' | 'resident', room?: { id: string; residence: string }) {
  const email = `fixture-${randomUUID()}@example.test`, nonce = randomBytes(32).toString('hex');
  const enrollment = (await c.query(`insert into private.account_enrollments(initiator_context_id,primary_owner_id,kind,invited_email,token_digest,
    room_id,residence_id,enrollment_fields,expires_at)
    values($1,$2,$3,$4,$5,$6,$7,'{"displayName":"Linked verification fixture"}',now()+interval '1 hour') returning id`,
    [owner.contextId,owner.authUserId,kind,email,createHash('sha256').update(nonce).digest('hex'),room?.id ?? null,room?.residence ?? null])).rows[0].id;
  const person = await authRecord(c,{email,nonce});
  const contextId = (await c.query(`update public.account_contexts set status='active' where auth_user_id=$1 and kind=$2 returning id`,
    [person.authUserId,kind])).rows[0].id;
  await c.query("update private.account_enrollments set verified_at=clock_timestamp(),status='completed' where id=$1",[enrollment]);
  const actor = {...person,contextId,sessionId:await newSession(c,person.authUserId),kind};
  await bind(c,actor);
  return actor;
}

async function newSession(c: PoolClient, authUserId: string) {
  const sessionId=randomUUID();
  await c.query('insert into auth.sessions(id,user_id,created_at,updated_at) values($1,$2,now(),now())',[sessionId,authUserId]);
  return sessionId;
}

const scopeId = async (c: PoolClient, id: string) => (await c.query("select id from public.account_contexts where auth_user_id=$1 and kind='primary'",[id])).rows[0]?.id;
const bind = (c: PoolClient, a: VerifiedActor) => c.query('insert into private.account_sessions(session_id,auth_user_id,active_context_id) values($1,$2,$3)',[a.sessionId,a.authUserId,a.contextId]);

await withIsolatedBackup(backup,async config=>{
  const db=new SupabaseDatabase(config);
  const originalFetch=globalThis.fetch;
  const provider='https://erasure-fixture.supabase.co';
  const password='Portable-Fixture!27';
  const people=new Map<string,{authUserId:string;email:string}>();
  const sessions=new Map<string,{authUserId:string;email:string}>();
  const mail: { to:string[];subject:string;text:string;html:string;key:string|null }[] = [];
  let failDeliveryOnce = false;
  const token=(a:{authUserId:string;email:string},sessionId:string)=>{
    const value='fixture.'+Buffer.from(JSON.stringify({sub:a.authUserId,session_id:sessionId,role:'authenticated',exp:Date.now()/1000+3600})).toString('base64url')+'.local';
    sessions.set(value,a);
    return value;
  };
  const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
  let server:ReturnType<express.Express['listen']>|undefined, stage='restore migrations';
  try {
    Object.assign(process.env,{NODE_ENV:'development',SUPABASE_URL:provider,SUPABASE_ANON_KEY:'sb_publishable_local_erasure_fixture',
      RESEND_API_KEY:'fixture-only',RESEND_FROM_EMAIL:'pinevela@example.test'});
    delete process.env.SUPPORT_MAILPIT_URL;
    delete process.env.AUTH_CAPTCHA_SITE_KEY;
    const {admins,officer}=await db.system(async c=>{
      const applied=new Map((await c.query<{ version:string; digest:string }>('select version,digest from private.schema_migrations')).rows.map(row=>[row.version,row.digest]));
      assert.equal(applied.size,27);
      const actors=[];
      for(const slot of [1,2,3,4,5]){
        const person=await authRecord(c), sessionId=await newSession(c,person.authUserId);
        const {rows:[{id:contextId}]}=await c.query("insert into public.account_contexts(auth_user_id,primary_owner_id,kind,status) values($1,$1,'admin','active') returning id",[person.authUserId]);
        await c.query('insert into public.admin_memberships(context_id,slot) values($1,$2)',[contextId,slot]);
        const key=randomBytes(32).toString('base64url');
        await c.query('insert into private.admin_secrets(context_id,approval_key_hash,approval_enrolled_at) values($1,$2,clock_timestamp())',
          [contextId,await hashCredentialAsync(`approval:${contextId}:${key}`)]);
        const actor={...person,sessionId,contextId,kind:'admin'};
        await bind(c,actor);actors.push({actor,key,cookie:'pv_sb_access='+token(person,sessionId)});
      }
      const officerSubject=await authRecord(c);
      const officer:VerifiedActor={...officerSubject,kind:'officer',sessionId:await newSession(c,officerSubject.authUserId),
        contextId:(await c.query("insert into public.account_contexts(auth_user_id,kind,status) values($1,'officer','active') returning id",
          [officerSubject.authUserId])).rows[0].id};
      await bind(c,officer);
      for(const file of fs.readdirSync('supabase/migrations').filter(f=>/^\d{14}.*\.sql$/.test(f)).sort()){
        const version=file.slice(0,14), sql=fs.readFileSync('supabase/migrations/'+file,'utf8'), digest=createHash('sha256').update(sql).digest('hex');
        if(applied.has(version)){assert.equal(applied.get(version),digest);continue;}
        await c.query(sql);
        await c.query('insert into private.schema_migrations(version,digest) values($1,$2)',[version,digest]);
      }
      return {admins:actors,officer};
    });

    const primary=()=>db.system(async c=>{
      const person=await authRecord(c), sessionId=await newSession(c,person.authUserId);
      const actor={...person,sessionId,contextId:await scopeId(c,person.authUserId),kind:'primary'};
      assert(actor.contextId);
      await bind(c,actor);
      people.set(person.email,person);
      return {actor,cookie:'pv_sb_access='+token(person,sessionId)};
    });
    globalThis.fetch=(async(input:URL | RequestInfo, options:RequestInit={})=>{
      const url=new URL(String(input));
      if(url.hostname==='127.0.0.1')return originalFetch(input,options);
      if(url.href==='https://api.resend.com/emails'){
        mail.push({...JSON.parse(String(options.body)),key:new Headers(options.headers).get('Idempotency-Key')});
        if(failDeliveryOnce){failDeliveryOnce=false;return json({},503);}
        return json({id:randomUUID()});
      }
      assert.equal(url.origin,provider,'Fixture never contacts a live provider');
      const bearer=new Headers(options.headers).get('authorization')?.replace(/^Bearer /,'');
      if(url.pathname==='/auth/v1/user'){
        const person=sessions.get(bearer||'');
        return person?json({id:person.authUserId,email:person.email,email_confirmed_at:new Date().toISOString(),is_anonymous:false}):json({},401);
      }
      if(url.pathname==='/auth/v1/logout')return json({});
      assert.equal(url.pathname,'/auth/v1/token');
      const body=JSON.parse(String(options.body||'{}'));
      const person=people.get(body.email);
      if(!person||body.password!==password||!(await db.statement('select 1 from auth.users where id=$1',[person.authUserId])).rowCount)
        return json({code:'invalid_credentials'},400);
      return json({access_token:token(person,await db.system(c=>newSession(c,person.authUserId))),refresh_token:'local-fixture'});
    }) as typeof fetch;
    const auth=new SupabaseAuth(db),app=express();
    app.use(express.json(),csrfBoundary,authProtectionContext(db));
    installSupabaseAuth(app,auth);
    installAccountErasure(app,auth);
    installAccountReviews(app,auth);
    installManagerRegistration(app,auth);
    installHousing(app,auth);
    const errors:ErrorRequestHandler=(error,_req,res,_next)=>{
      if(!(error instanceof ApiError))console.error('Unexpected fixture SQLSTATE',error?.code,error?.message);
      res.status(error instanceof ApiError?error.status:500).json({code:error.code,error:error.message,
        ...(error instanceof DeletionScheduledError?{canReactivate:error.canReactivate,deadline:error.reactivationDeadline}:{})});
    };
    app.use(errors);
    server=app.listen(0,'127.0.0.1');await once(server,'listening');
    const origin='http://127.0.0.1:'+(server.address() as AddressInfo).port;
    const accept=(a:VerifiedActor)=>db.authorizedSystem(a,[a.kind],c=>recordTermsAcceptance(c,a,termsAcceptance(true),'account_gate'));
    const request=async(path:string,status:number|number[], who?:{actor:VerifiedActor;cookie:string}, body?:unknown, headers:Record<string,string>={})=>{
      const response=await originalFetch(origin+'/api'+path,{
        method:body===undefined?'GET':'POST',
        headers:{'Content-Type':'application/json',...(who?{Cookie:who.cookie,'X-PineVela-Account-Context':who.actor.contextId}:{}),...headers},
        ...(body===undefined?{}:{body:JSON.stringify(body)}),
      });
      const data=await response.json();
      assert([status].flat().includes(response.status),`${stage} · ${path} · ${response.status} · ${data.code || ''}`);
      return data;
    };
    const self='/auth/account-erasure', review='/admin/account-erasure', moderation='/admin/governance/accounts';
    const schedule=(a:Awaited<ReturnType<typeof primary>>,status=202,secret=password)=>request(self,status,a,{password:secret,reason:'Privacy concerns',confirmed:true});
    const [founder,second,third]=admins;
    for(const admin of admins)await accept(admin.actor);
    const directoryAccount=async(id:string)=>(await request('/admin/all-users',200,founder)).users.find((a:any)=>a.id===id);
    const vote=async(id:string,who:typeof founder,decision='approved')=>request(`${moderation}/${id}/vote`,200,who,{decision,privateKey:who.key});
    const applyPolicy=(id:string,who=founder,status=200)=>request(`${moderation}/${id}/apply`,status,who,{confirmation:'APPLY ACCOUNT POLICY',privateKey:who.key});
    const policyDraft=(targetId:string,action:string,who=founder)=>({targetId,targetRole:'user',action,
      privateKey:who.key,reason:'Synthetic policy <verification>',features:[],duration:action==='ban'?{amount:1,unit:'days'}:null});
    const assertConflict=(result:any,label:string)=>assert.deepEqual(result,{code:'account_already_under_review',error:`This account is already under a ${label}.`});
    const user=await primary(), other=await primary();await accept(user.actor);await accept(other.actor);

    stage='password and 30-day scheduling';
    await request(self,401,undefined,{password,reason:'Privacy concerns',confirmed:true});
    await request(self,403,user,{password,reason:'Privacy concerns',confirmed:true},{'Sec-Fetch-Site':'cross-site'});
    await request(self,400,user,{targetId:other.actor.contextId,password,reason:'Privacy concerns',confirmed:true});
    await request(self,409,user,{password,reason:'Privacy concerns',confirmed:true},{'X-PineVela-Account-Context':other.actor.contextId});
    await schedule(user,403,'wrong fixture password');
    await request(review,403,user);
    assert.deepEqual((await request(self,200,user)).blockers,[]);
    const deletion=await schedule(user);
    const pending=await db.statement('select extract(epoch from (deadline-requested_at))::float8 as seconds from private.account_erasures where id=$1',[deletion.id]);
    assert(Math.abs(pending.rows[0].seconds-2592000)<1);
    assert.equal((await db.statement('select 1 from auth.sessions where user_id=$1',[user.actor.authUserId])).rowCount,0);
    assert.equal((await db.statement('select 1 from private.account_sessions where auth_user_id=$1',[user.actor.authUserId])).rowCount,0);
    await request(self,401,user);
    await request(self,200,other);
    assert.equal(await eraseDueAccount(db),false);
    await assert.rejects(db.system(c=>bind(c,user.actor)),{code:'42501'});

    stage='authenticated reactivation';
    const login={email:user.actor.email,password};
    assert.equal((await request('/auth/login',423,undefined,login)).canReactivate,true);
    await request('/auth/login',401,undefined,{...login,password:'wrong fixture password',reactivateDeletion:true});
    await request('/auth/login',200,undefined,{...login,reactivateDeletion:true});
    assert.equal((await db.statement('select state from private.account_erasures where id=$1',[deletion.id])).rows[0].state,'reactivated');

    stage='expired requests erase identity and retain a minimal receipt';
    const due=await schedule(other);
    await db.statement("update private.account_erasures set deadline=clock_timestamp()-interval '1 second' where id=$1",[due.id]);
    assert.equal((await request('/auth/login',423,undefined,{email:other.actor.email,password,reactivateDeletion:true})).canReactivate,false);
    assert.equal(await eraseDueAccount(db),true);
    const erased=await db.statement(`select e.state,e.target_context_id,e.subjects,e.contexts,
      exists(select 1 from auth.users where id=$2) as auth,
      exists(select 1 from auth.identities where user_id=$2) as identity,
      exists(select 1 from public.profiles where id=$2) as profile,
      exists(select 1 from public.account_contexts where id=$3) as portal
      from private.account_erasures e where e.id=$1`,[due.id,other.actor.authUserId,other.actor.contextId]);
    assert.deepEqual(erased.rows[0],{state:'deleted',target_context_id:null,subjects:[],contexts:[],auth:false,identity:false,profile:false,portal:false});
    assert.equal(await eraseDueAccount(db),false);
    await assert.rejects(db.system(c=>c.query('delete from public.account_contexts where id=$1',[user.actor.contextId])),{code:'42501'});

    stage='independent keyed approvals and founder execution';
    const target=await primary(), protectedId=await db.system(c=>scopeId(c,founder.actor.authUserId));
    const alertViewer=await primary();
    await accept(target.actor);
    await accept(alertViewer.actor);
    const targetSchedule=await schedule(target);
    const scheduledDeadline=(await db.statement('select deadline from private.account_erasures where id=$1', [targetSchedule.id])).rows[0].deadline;
    assert(scheduledDeadline.getTime()>Date.now()+29*24*60*60*1000);
    const addTargetNotice=(recipients:string[])=>db.system(c=>notify(c,recipients,{
      category:'issue_report',title:'Fixture repair request',message:'Fixture contact '+target.actor.email,
      link:'/fixture/'+target.actor.contextId,sender:target.actor.contextId,
    }));
    const sharedNotice=await addTargetNotice([target.actor.contextId,alertViewer.actor.contextId]);
    const personalNotice=await addTargetNotice([target.actor.contextId]);
    const inboxState=(await db.statement(`update public.notification_recipients set read_at=now(),popup_acknowledged_at=now()
      where notification_id=$1 and context_id=$2 returning read_at,popup_acknowledged_at`,[sharedNotice,alertViewer.actor.contextId])).rows[0];
    const announcement=await db.authorizedSystem(founder.actor,['admin'],async c=>{
      const audience={groups:[],accounts:[{role:'user',id:target.actor.contextId}]};
      const selection=await previewMessage(c,founder.actor,audience);
      return sendMessage(c,founder.actor,{...audience,fingerprint:selection.fingerprint,title:'Fixture announcement',message:'Retained governance update.'});
    });
    const draft={targetId:target.actor.contextId,reason:'Synthetic policy verification',privateKey:founder.key};
    assert.deepEqual((await request(`${review}/preview/${target.actor.contextId}`,200,founder)).blockers,[]);
    await request(review,403,alertViewer,draft);
    await request(review,403,founder,{...draft,privateKey:second.key});
    await request(review,409,founder,{...draft,targetId:protectedId});
    const proposal=await request(review,201,founder,draft);
    assert.equal((await directoryAccount(target.actor.contextId)).pendingReview,'delete');
    assert.equal((await directoryAccount(target.actor.contextId)).status,'active');
    assert.equal((await request(`${review}/preview/${target.actor.contextId}`,200,second)).pendingReview,'delete');
    assertConflict(await request(review,409,second,{...draft,privateKey:second.key}),'deletion review');
    assertConflict(await request(moderation,409,second,policyDraft(target.actor.contextId,'ban',second)),'deletion review');
    assert.equal((await db.statement('select 1 from private.account_action_email_outbox where reference=$1',[proposal.id])).rowCount,0);
    const decide=(who:typeof founder,decision:string,status:number)=>request(`${review}/${proposal.id}/decision`,status,who,
      {decision,privateKey:who.key,...(decision==='erase'?{confirmation:'ERASE APPROVED ACCOUNT'}:{})});
    await decide(founder,'erase',409);
    await decide(founder,'approved',409);
    await decide(second,'approved',200);
    await decide(third,'erase',403);
    const lateNotice=await addTargetNotice([alertViewer.actor.contextId]);
    assert.equal((await decide(founder,'erase',200)).state,'deleted');
    await decide(founder,'erase',409);
    const history=(await request(review,200,founder)).entries;
    const receipt=history.find((entry:any)=>entry.id===proposal.id);
    assert.equal(receipt.state,'deleted');assert.equal(receipt.votes.length,2);assert(receipt.founderConfirmed);
    assert(!JSON.stringify(history).includes(target.actor.authUserId));
    assert.equal((await db.statement('select 1 from auth.users where id=$1',[target.actor.authUserId])).rowCount,0);
    assert.equal(history.find((entry:any)=>entry.id===targetSchedule.id).state,'superseded');
    assert.equal(await directoryAccount(target.actor.contextId),undefined);
    await request(`${review}?reference=${proposal.id}`,403,alertViewer);
    assert.deepEqual((await request(`${review}?reference=${proposal.id}`,200,second)).entries.map((entry:any)=>entry.id),[proposal.id]);
    const replacement = await db.system(c=>authRecord(c,{email:target.actor.email}));
    assert.notEqual(replacement.authUserId,target.actor.authUserId);
    assert(await db.system(c=>scopeId(c,replacement.authUserId)));
    const outgoing=(await db.statement(`select id,sender_context_id,link from public.notifications
      where id=any($1::uuid[])`,[[sharedNotice,personalNotice,lateNotice]])).rows;
    assert.equal(outgoing.length,2);
    assert(outgoing.every(n=>n.id!==personalNotice&&n.sender_context_id===null&&n.link===null));
    assert.deepEqual((await db.statement(`select context_id,read_at,popup_acknowledged_at from public.notification_recipients where notification_id=$1`,
      [sharedNotice])).rows,[{context_id:alertViewer.actor.contextId,...inboxState}]);
    const delivered=await db.readActor(alertViewer.actor,c=>readNotifications(c,alertViewer.actor));
    const retainedAlerts=delivered.filter(n=>n.id===sharedNotice||n.id===lateNotice);
    assert.equal(retainedAlerts.length,2);
    assert(retainedAlerts.every(n=>!n.message.includes(target.actor.email)));
    assert.deepEqual((await db.statement(`select n.title,r.context_id from private.admin_message_deliveries d
      join public.notifications n on n.id=d.notification_id
      left join public.notification_recipients r on r.notification_id=n.id where d.id=$1`,[announcement.batchId])).rows,
    [{title:'Fixture announcement',context_id:null}]);

    stage='overlapping proposals and timed ban notice';
    const reviewedAccount=await primary();await accept(reviewedAccount.actor);
    const banned=await request(moderation,200,founder,policyDraft(reviewedAccount.actor.contextId,'ban'));
    const pendingBan=await directoryAccount(reviewedAccount.actor.contextId);
    assert.equal(pendingBan.pendingReview,'ban');assert.equal(pendingBan.accountAccess.banned,false);
    assert.equal((await request(`${review}/preview/${reviewedAccount.actor.contextId}`,200,founder)).pendingReview,'ban');
    assertConflict(await request(review,409,founder,{...draft,targetId:reviewedAccount.actor.contextId}),'ban review');
    for(const member of admins.slice(1))await vote(banned.id,member);
    assert.equal((await directoryAccount(reviewedAccount.actor.contextId)).pendingReview,'ban');
    await applyPolicy(banned.id);
    assert.equal((await directoryAccount(reviewedAccount.actor.contextId)).pendingReview,null);
    assert.equal((await directoryAccount(reviewedAccount.actor.contextId)).accountAccess.banned,true);

    stage='concurrent cross-review proposals';
    const concurrent=await primary();await accept(concurrent.actor);
    const [deletionReview, banReview]=await Promise.all([
      request(review,[201,409],founder,{...draft,targetId:concurrent.actor.contextId}),
      request(moderation,[200,409],second,policyDraft(concurrent.actor.contextId,'ban',second)),
    ]);
    assert.equal(Number(!!deletionReview.success)+Number(!!banReview.success),1);
    if (deletionReview.success) {
      assertConflict(banReview,'deletion review');
      await request(`${review}/${deletionReview.id}/decision`,200,second,{decision:'rejected',privateKey:second.key});
    } else {
      assertConflict(deletionReview,'ban review');
      await vote(banReview.id,founder,'rejected');
    }
    assert.equal((await directoryAccount(concurrent.actor.contextId)).pendingReview,null);

    stage='verified email registration block and reviewed lifting';
    const subject=await primary();await accept(subject.actor);
    const registrationBlocked=async(email:string)=>(await db.statement('select private.email_registration_blocked($1) as blocked',[email])).rows[0].blocked;
    const emailBlock=await request(moderation,200,founder,policyDraft(subject.actor.contextId,'block-email'));
    assert.equal(await registrationBlocked(subject.actor.email),false);
    await applyPolicy(emailBlock.id,founder,409);
    for(const member of admins.slice(1))await vote(emailBlock.id,member);
    await applyPolicy(emailBlock.id,second,403);
    assert.equal(await registrationBlocked(subject.actor.email),false);
    await applyPolicy(emailBlock.id);
    assert.equal(await registrationBlocked(subject.actor.email.toUpperCase()),true);
    assert.equal(await registrationBlocked(alertViewer.actor.email),false);
    assert.equal((await directoryAccount(subject.actor.contextId)).accountAccess.banned,false);
    assert.equal((await request('/auth/register-unified',403,undefined,{email:subject.actor.email.toUpperCase(),name:'Fixture',password,
      termsAcceptance:termsAcceptance(true)})).code,'email_registration_blocked');
    const blockedEmail=(error:unknown)=>error instanceof ApiError && error.code==='email_registration_blocked';
    await assert.rejects(db.system(c=>authRecord(c,{email:subject.actor.email})),blockedEmail);
    await assert.rejects(db.system(c=>c.query("insert into public.account_contexts(auth_user_id,primary_owner_id,kind,status) values($1,$1,'seller','pending')",
      [subject.actor.authUserId])),blockedEmail);
    await assert.rejects(db.system(c=>c.query('delete from private.email_registration_blocks')),{code:'42501'});
    const emailLift=await request(moderation,200,founder,policyDraft(subject.actor.contextId,'allow-email'));
    for(const member of admins.slice(1))await vote(emailLift.id,member);
    await applyPolicy(emailLift.id);
    assert.equal(await registrationBlocked(subject.actor.email),false);

    stage='branched outcome email delivery and recipient cleanup';
    failDeliveryOnce=true;
    await deliverAccountActionEmails(db,20);
    const failed=mail[0];assert(failed.key?.startsWith('account-action/'));
    await db.statement('update private.account_action_email_outbox set available_at=clock_timestamp() where attempts=1');
    assert.equal((await deliverAccountActionEmails(db)).sent,1);
    assert.equal(mail.at(-1)?.key,failed.key);
    const deletionMail=mail.find(delivery=>delivery.to[0]===target.actor.email&&delivery.subject.includes('Account deleted'));
    assert(deletionMail?.text.includes(proposal.id)&&deletionMail?.text.includes('Account type: user')&&deletionMail?.text.includes('pinevela@pinevela.app'));
    const banMail=mail.find(delivery=>delivery.to[0]===reviewedAccount.actor.email);
    assert(banMail?.text.includes('Ban ends')&&banMail?.html.includes('&lt;verification&gt;'));
    assert(mail.some(delivery=>delivery.to[0]===subject.actor.email&&delivery.subject.includes('New account registrations blocked')));
    assert.equal((await db.statement('select 1 from private.account_action_email_outbox')).rowCount,0);

    stage='relationship blockers, role boundaries, and Storage verification';
    await db.system(async c=>{
      await c.query('create table private.erasure_fixture_shared(context_id uuid references public.account_contexts(id) on delete cascade)');
      await c.query('insert into private.erasure_fixture_shared values($1)',[user.actor.contextId]);
    });
    assert((await request(`${review}/preview/${user.actor.contextId}`,200,founder)).blockers.length);
    await request(review,409,founder,{...draft,targetId:user.actor.contextId});
    for(const role of ['anon','authenticated','pinevela_backend','pinevela_catalog']){
      const privileges=(await db.statement(`select has_table_privilege($1,'private.account_erasures','select,insert,update,delete') as table_access,
        has_function_privilege($1,'private.execute_account_erasure(uuid)','execute') as execute_access`,[role])).rows[0];
      assert.deepEqual(privileges,{table_access:false,execute_access:false});
    }
    const mediaOwner=await primary();
    const mediaId=randomUUID(),objectId=randomUUID(),path=`contexts/${mediaOwner.actor.contextId}/${mediaId}.png`;
    await accept(mediaOwner.actor);
    await db.authorizedSystem(mediaOwner.actor,['primary'],async c=>{
      await c.query(`insert into private.content_safety_checks(id,owner_context_id,owner_auth_user_id,purpose,input_sha256,
        policy,verdict,model,provider_request_id,sexual_score,categories,byte_size)
        values($1,$2,$3,'avatar',$4,'pinevela-nsfw-v1','approved','fixture','',0,'{}',102)`,
        [randomUUID(),mediaOwner.actor.contextId,mediaOwner.actor.authUserId,'a'.repeat(64)]);
      await c.query(`insert into public.media_assets(id,owner_context_id,owner_auth_user_id,purpose,object_path,byte_size,sha256,state)
        values($1,$2,$3,'avatar',$4,102,'${'a'.repeat(64)}','ready')`,[mediaId,mediaOwner.actor.contextId,mediaOwner.actor.authUserId,path]);
      await c.query('update public.profiles set avatar_asset_id=$1,avatar_path=$2 where id=$3',[mediaId,'/api/media/'+mediaId,mediaOwner.actor.authUserId]);
      await c.query("insert into storage.objects(id,bucket_id,name) values($1,'pinevela-media',$2)",[objectId,path]);
    });
    const mediaDeletion=await schedule(mediaOwner);
    await db.statement("update private.account_erasures set deadline=clock_timestamp()-interval '1 second' where id=$1",[mediaDeletion.id]);
    await eraseDueAccount(db);
    const state=async()=>(await db.statement('select state from private.account_erasures where id=$1',[mediaDeletion.id])).rows[0].state;
    assert.equal(await state(),'cleaning');
    let removed=0;
    const wrong={objectInfo:async()=>({id:randomUUID()}),remove:async()=>{removed++;}};
    await cleanErasedAccountMedia(db,wrong);assert.equal(removed,0);assert.equal(await state(),'cleaning');
    await db.statement('update private.account_erasure_media set retry_at=clock_timestamp() where erasure_id=$1',[mediaDeletion.id]);
    const matching={objectInfo:async()=>removed?null:{id:objectId},remove:async(value:string)=>{assert.equal(value,path);removed++;}};
    await cleanErasedAccountMedia(db,matching);assert.equal(removed,1);assert.equal(await state(),'deleted');

    stage='reviewed erasure of a resident with a room and maintenance upload';
    const residentOwner=await primary();
    const housing=await db.system(async c=>{
      const id=async(sql:string,values:unknown[])=>(await c.query(sql,values)).rows[0].id;
      const residence=await id("insert into public.residences(primary_owner_id,name,status) values($1,'Independent fixture residence','approved') returning id",[user.actor.authUserId]);
      const block=await id("insert into public.blocks(residence_id,name,room_prefix) values($1,'Fixture block','FB') returning id",[residence]);
      const floor=await id("insert into public.floors(block_id,floor_number) values($1,0) returning id",[block]);
      const room=await id("insert into public.rooms(floor_id,room_number) values($1,'1') returning id",[floor]);
      const bed=await id("insert into public.beds(room_id,bed_number) values($1,1) returning id",[room]);
      const resident=await verifiedPortal(c,residentOwner.actor,'resident',{ id:room,residence });
      const allocation=await id("insert into public.allocations(resident_context_id,room_id,bed_id) values($1,$2,$3) returning id",
        [resident.contextId,room,bed]);
      const key=await id("insert into private.room_activation_keys(room_id,code,claimed_by,claimed_at) values($1,$2,$3,now()) returning id",
        [room,'FB-'+randomBytes(6).toString('hex').toUpperCase(),resident.contextId]);
      const photoId=randomUUID(),photoObject=randomUUID(),photoPath=`contexts/${resident.contextId}/${photoId}.png`;
      await c.query(`insert into public.media_assets(id,owner_context_id,owner_auth_user_id,purpose,object_path,byte_size,sha256,state,residence_id,allocation_id)
        values($1,$2,$3,'maintenance',$4,102,$5,'ready',$6,$7)`,[photoId,resident.contextId,resident.authUserId,photoPath,'a'.repeat(64),residence,allocation]);
      await c.query("insert into storage.objects(id,bucket_id,name) values($1,'pinevela-media',$2)",[photoObject,photoPath]);
      const issue=await id(`insert into public.maintenance_issues(residence_id,room_id,reporter_context_id,allocation_id,title,photo_paths)
        values($1,$2,$3,$4,'Resident request with personal photograph',$5) returning id`,[residence,room,resident.contextId,allocation,['/api/media/'+photoId]]);
      await c.query(`insert into public.maintenance_events(issue_id,actor_context_id,event_type,photo_paths)
        values($1,$2,'maintenance_reported',$3)`,[issue,resident.contextId,['/api/media/'+photoId]]);
      await c.query(`insert into private.audit_events(actor_context_id,event_type,resource_type,resource_id)
        values($1,'resident_pin_activated','account_context',$2),($2,'maintenance_reported','maintenance_issue',$3)`,
        [residentOwner.actor.contextId,resident.contextId,issue]);
      return {resident,room,allocation,key,photoId,photoObject,photoPath,issue};
    });
    const residentNotice=await db.system(c=>notify(c,[alertViewer.actor.contextId],{
      category:'issue_report',title:'Fixture maintenance reported',message:'Fixture resident repair request.',
      sender:housing.resident.contextId,
    }));
    const residentDraft={...draft,targetId:residentOwner.actor.contextId};
    const residentPreview=await request(`${review}/preview/${residentOwner.actor.contextId}`,200,founder);
    assert.deepEqual(residentPreview.blockers,[]);
    assert.equal(residentPreview.activeRooms,1);
    const apply=(id:string,who:typeof founder,decision:string,status:number)=>request(`${review}/${id}/decision`,status,who,
      {decision,privateKey:who.key,...(decision==='erase'?{confirmation:'ERASE APPROVED ACCOUNT'}:{})});
    const firstReview=await request(review,201,founder,residentDraft);
    await apply(firstReview.id,founder,'erase',409);
    await apply(firstReview.id,second,'approved',200);
    await apply(firstReview.id,third,'erase',403);
    const staffEvidence=(await db.statement(`insert into public.maintenance_events(issue_id,actor_context_id,event_type)
      values($1,$2,'manager_review') returning id`,[housing.issue,founder.actor.contextId])).rows[0].id;
    const sharedPreview=await request(`${review}/preview/${residentOwner.actor.contextId}`,200,founder);
    assert(sharedPreview.blockers.some((reason:string)=>reason.includes('shared staff, management or retained repair')));
    assert.equal((await apply(firstReview.id,founder,'erase',200)).state,'blocked');
    assert.equal((await db.statement('select 1 from public.allocations where id=$1 and ended_at is null',[housing.allocation])).rowCount,1);
    assert.equal((await db.statement('select sender_context_id from public.notifications where id=$1',[residentNotice])).rows[0].sender_context_id,
      housing.resident.contextId);
    await db.statement('delete from public.maintenance_events where id=$1',[staffEvidence]);
    const result=await request(review,201,founder,residentDraft);
    await apply(result.id,second,'approved',200);
    assert.equal((await apply(result.id,founder,'erase',200)).state,'cleaning');
    const preserved=(await db.statement(`select
      (select count(*)::int from auth.users where id=any($1::uuid[])) as auth,
      (select count(*)::int from public.profiles where id=any($1::uuid[])) as profiles,
      (select count(*)::int from public.account_contexts where auth_user_id=any($1::uuid[])) as portals,
      (select count(*)::int from public.allocations where id=$2) as allocation,
      (select count(*)::int from public.maintenance_issues where id=$3) as issue,
      (select count(*)::int from public.media_assets where id=$4) as media,
      (select count(*)::int from private.room_activation_keys where id=$5 and revoked_at is not null and claimed_by is null) as revoked,
      (select count(*)::int from private.room_activation_keys where room_id=$6 and revoked_at is null and claimed_by is null) as replacement,
      (select count(*)::int from auth.users where id=$7) as other`,[[residentOwner.actor.authUserId,housing.resident.authUserId],
      housing.allocation,housing.issue,housing.photoId,housing.key,housing.room,user.actor.authUserId])).rows[0];
    assert.deepEqual(preserved,{auth:0,profiles:0,portals:0,allocation:0,issue:0,media:0,revoked:1,replacement:1,other:1});
    assert.deepEqual((await db.statement('select sender_context_id from public.notifications where id=$1',[residentNotice])).rows,[{sender_context_id:null}]);
    await request('/auth/login',401,undefined,{email:residentOwner.actor.email,password});
    let photoRemoved=false;
    await cleanErasedAccountMedia(db,{objectInfo:async()=>photoRemoved?null:{id:housing.photoObject},
      remove:async name=>{assert.equal(name,housing.photoPath);photoRemoved=true;}});
    assert.equal((await db.statement('select state from private.account_erasures where id=$1',[result.id])).rows[0].state,'deleted');

    stage='verified unassigned manager starts residence inspection';
    const owner=await primary();
    const manager=await db.system(c=>verifiedPortal(c,owner.actor,'manager'));
    const managerRequest={actor:manager,cookie:'pv_sb_access='+token(manager,manager.sessionId)};
    await accept(manager);
    assert.equal((await request('/manager/my-hostel',200,managerRequest)).hostel,null);
    const inspectionPath='/manager/residence-verification';
    const property={hostelName:'Manager inspection fixture',location:'KNUST, Kumasi',latitude:6.6745,longitude:-1.5716,knustAccreditedConfirmed:true};
    const {key:managerKey}=await db.authorizedSystem(manager,['manager'],c=>issueManagerKey(c,manager));
    const proof={'X-PineVela-Manager-Key':managerKey};
    await request(inspectionPath,401,undefined,property);
    await request(inspectionPath,403,owner,property);
    assert.equal((await request(inspectionPath,403,managerRequest,property)).code,'manager_key_required');
    await request(inspectionPath,400,managerRequest,{...property,managerId:founder.actor.contextId},proof);
    const inspection=(await request(inspectionPath,201,managerRequest,property,proof)).verification;
    assert.equal(inspection.status,'inspection_pending');
    assert.equal((await request(inspectionPath,200,managerRequest,property,proof)).verification.id,inspection.id);
    await request(inspectionPath,409,managerRequest,{...property,hostelName:'Duplicate property'},proof);
    const pendingProperty=(await request('/manager/my-hostel',200,managerRequest)).hostel;
    assert.equal(pendingProperty.managerVerificationStatus,'inspection_pending');
    assert.equal(pendingProperty.isApproved,false);
    assert.equal((await db.statement('select private.residence_is_public($1) as visible',[inspection.residenceId])).rows[0].visible,false);
    await assert.rejects(db.authorizedSystem(founder.actor,['admin'],c=>decideManager(c,founder.actor,inspection.id,'approved','fixture')),
      (error: unknown)=>error instanceof ApiError&&error.status===409);
    const dispatch=await db.authorizedSystem(founder.actor,['admin'],c=>
      dispatchInspection(c,founder.actor,inspection.id,officer.contextId,'medium','Isolated fixture'));
    await db.authorizedSystem(officer,['officer'],c=>submitInspection(c,officer,dispatch.id,{
      observations:'Synthetic inspection used only for local verification.',
      recommendation:'recommend_approval',
      checklist:{residenceExists:true,managerConnected:true,basicPropertyInfoVerified:true,managerAuthorityConfirmed:true,
        generalLegitimacyConfirmed:true,safetyHabitableCompliance:true},
      gpsCoordinates:{lat:property.latitude,lng:property.longitude},
    }));
    const approved=await db.authorizedSystem(founder.actor,['admin'],c=>decideManager(c,founder.actor,inspection.id,'approved','fixture'));
    assert.equal(approved.status,'approved');
    const setup=(await request('/manager/my-hostel',200,managerRequest)).hostel;
    assert.equal(setup.managerVerificationStatus,'approved');
    assert.equal(setup.registrationRequired,true);
    assert.equal(setup.isApproved,false);
    console.log(JSON.stringify({passed:true,isolatedPostgres:true,syntheticAuthAndStorage:true,productionMutations:0}));
  } catch(error) {console.error('Erasure verification stage:',stage);throw error;}
  finally {
    globalThis.fetch=originalFetch;
    if(server){server.closeAllConnections();await new Promise<void>(resolve=>server!.close(()=>resolve()));}
    await db.close();
  }
},{applicationCheckpoint:checkpoint});
