/** Real local PostgreSQL, GoTrue and Express maintenance workflow. Only domain
 * setup relationships and Storage transport bytes are fixture data. Every
 * non-loopback provider request is refused by the isolated GoTrue harness. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {once} from 'node:events';
import sharp from 'sharp';
import {withIsolatedBackup} from './lib/isolated-postgres.js';
import {withIsolatedGoTrue} from './lib/isolated-gotrue.js';
import {SupabaseDatabase, ApiError, type VerifiedActor} from '../supabase/db.js';
import {createSupabaseApp} from '../supabase/app.js';
import {SupabaseStorage} from '../supabase/storage.js';
import {installStaticFrontend} from '../supabase/staticFrontend.js';
import {termsAcceptance} from '../legalPolicy.js';
import {verifiedClaims} from '../supabase/auth.js';
import {reserveEnrollment,finishEnrollment,claimResidentRoom} from '../supabase/enrollment.js';
import {reserveStaffInvitation,finishStaffInvitation} from '../supabase/staff.js';
import {verifyMaintenanceBrowser} from './lib/maintenance-hardening-browser.js';

const checkpoint = process.argv[2];
assert.match(checkpoint || '', /^[a-f0-9-]{36}$/, 'Pass a verified encrypted checkpoint UUID');
const evidence = path.resolve('docs/verification/web-android-hardening-2026-11-07');
fs.mkdirSync(evidence, {recursive:true});
let stage = 'restore';
const labels:string[] = [];
const check = (value:unknown, label:string) => { assert.ok(value, label); labels.push(label); };
const savedEnv = {...process.env};

try {
  await withIsolatedBackup(checkpoint, async config => {
    const db = new SupabaseDatabase(config);
    try {
      stage = 'local migrations';
      const ledger = new Map((await db.pool.query('select version,digest from private.schema_migrations')).rows.map(r => [r.version,r.digest]));
      for (const file of fs.readdirSync('supabase/migrations').filter(n => /^\d{14}_[a-z0-9_]+\.sql$/.test(n)).sort()) {
        const sql = fs.readFileSync('supabase/migrations/' + file, 'utf8');
        const version = file.slice(0,14), digest = crypto.createHash('sha256').update(sql).digest('hex');
        if (ledger.has(version)) assert.equal(ledger.get(version),digest,'Archived migration remains immutable: '+version);
        else await db.system(async c => { await c.query(sql); await c.query('insert into private.schema_migrations(version,digest) values($1,$2)',[version,digest]); });
      }
      await withIsolatedGoTrue(config, async native => {
        const secret = path.join(config.host as string,'maintenance-fixture.key');
        fs.writeFileSync(secret,crypto.randomBytes(32),{mode:0o600});
        Object.assign(process.env,{NODE_ENV:'development',SUPABASE_URL:native.provider,SUPABASE_ANON_KEY:native.publicKey,
          SUPABASE_SERVICE_ROLE_KEY:native.serviceKey,SUPABASE_SECRET_KEY:'',MARKET_ORDER_PIN_KEY_FILE:secret,AUTH_CAPTCHA_SITE_KEY:''});
        const objects = new Map<string,Buffer>();
        const originalStorage = {upload:SupabaseStorage.prototype.upload,download:SupabaseStorage.prototype.download,remove:SupabaseStorage.prototype.remove};
        SupabaseStorage.prototype.upload = async function(key,bytes) { assert.ok(!objects.has(key)); objects.set(key,Buffer.from(bytes)); };
        SupabaseStorage.prototype.download = async function(key,expected) {
          const bytes=objects.get(key);
          if(!bytes || bytes.length!==expected.byte_size || crypto.createHash('sha256').update(bytes).digest('hex')!==expected.sha256)
            throw new ApiError(503,'Fixture Storage integrity failed');
          return bytes;
        };
        SupabaseStorage.prototype.remove = async function(key) { objects.delete(key); };
        const created=createSupabaseApp(db); installStaticFrontend(created.app);
        const server=created.app.listen(0,'127.0.0.1'); await once(server,'listening');
        const origin='http://127.0.0.1:'+(server.address() as any).port;
        class Session {
          cookies=new Map<string,string>(); managerKey?:string; user:any;
          get cookie() { return [...this.cookies].map(([k,v])=>k+'='+v).join('; '); }
          async request(route:string,body?:unknown,options:RequestInit={}) {
            assert.ok(route.startsWith('/api/'));
            const headers=new Headers(options.headers); headers.set('origin',origin);
            if(this.cookies.size)headers.set('cookie',this.cookie);
            if(this.managerKey && !headers.has('X-PineVela-Manager-Key'))headers.set('X-PineVela-Manager-Key',this.managerKey);
            if(body!==undefined)headers.set('content-type','application/json');
            const reply=await fetch(origin+route,{...options,method:options.method||(body===undefined?'GET':'POST'),headers,
              ...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(45000),redirect:'error'});
            for(const line of reply.headers.getSetCookie()) {
              const first=line.split(';',1)[0],at=first.indexOf('='),key=first.slice(0,at),value=first.slice(at+1);
              if(!value || /(?:^|;)\s*max-age=0(?:;|$)/i.test(line))this.cookies.delete(key);else this.cookies.set(key,value);
            }
            return {status:reply.status,data:await reply.json().catch(()=>null),headers:reply.headers};
          }
        }
        const credentials=(label:string) => {
          const email=label.toLowerCase().replaceAll(' ','-')+'-'+crypto.randomBytes(8).toString('hex')+'@pinevela.test';
          const password='Pv!9aA-'+crypto.randomBytes(24).toString('base64url');
          return {email,password,label};
        };
        const adminCreate=async(person:ReturnType<typeof credentials>,metadata:Record<string,string>={}) => {
          const reply=await fetch(native.provider+'/auth/v1/admin/users',{method:'POST',headers:{apikey:native.serviceKey,
            authorization:'Bearer '+native.serviceKey,'content-type':'application/json'},body:JSON.stringify({email:person.email,password:person.password,email_confirm:true,user_metadata:{name:person.label,...metadata}})});
          assert.equal(reply.status,200,'Genuine local GoTrue creates the fixture identity');
          const data:any=await reply.json();return {...(data.user||data),...person};
        };
        const signIn=async(person:any) => {
          const login=await person.s.request('/api/auth/login',{email:person.email,password:person.password,accountKind:person.kind});
          assert.equal(login.status,200,'Real application login for '+person.kind);
          assert.equal(login.data.id,person.context);person.s.user=login.data;
          assert.equal((await person.s.request('/api/legal/accept',{termsAcceptance:termsAcceptance(true)})).status,200);
          if(person.kind==='manager'){
            const key=await person.s.request('/api/manager/secret-key/issue',{});assert.equal(key.status,200);person.s.managerKey=key.data.key;
          }
        };
        const actorFor=async(person:any):Promise<VerifiedActor> => {
          const response={set(){},cookie(){},clearCookie(){}} as any;
          return (await created.auth.authenticate({headers:{cookie:person.s.cookie}} as any,response)).actor;
        };
        const primary=async(label:string) => {
          const person=await adminCreate(credentials(label));
          const context=(await db.pool.query("select id from public.account_contexts where auth_user_id=$1 and kind='primary'",[person.id])).rows[0].id;
          const result={...person,context,kind:'primary',s:new Session(),actor:null as VerifiedActor|null};
          await signIn(result);result.actor=await actorFor(result);return result;
        };
        const proofFor=async(person:any) => {
          const session=await created.auth.provider('/token?grant_type=password',{email:person.email,password:person.password});
          const user=await created.auth.provider('/user',undefined,session.access_token);
          return {...verifiedClaims(session.access_token,user),email:person.email};
        };
        const enrolled=async(label:string,kind:'resident'|'manager',owner:any) => {
          const input=credentials(label),token=crypto.randomBytes(32).toString('hex');
          const enrollment=await db.authorizedSystem(owner.actor,['primary'],c=>reserveEnrollment(c,owner.actor,
            {kind,name:label,email:input.email,password:input.password,phone:'+233241234567'},token));
          const person=await adminCreate(input,{pinevela_enrollment_token:token});
          const proof=await proofFor(person);
          await db.authorizedSystem(owner.actor,['primary'],c=>finishEnrollment(c,owner.actor,enrollment,proof));
          const context=(await db.pool.query('select linked_context_id from private.account_enrollments where id=$1',[enrollment])).rows[0].linked_context_id;
          if(kind==='manager'){
            // Administrative approval is domain setup for this maintenance test;
            // native subjects, enrollment nonce and verified sessions are real.
            await db.authorizedSystem(owner.actor,['primary'],async c=>{
              await c.query("insert into public.verification_cases(applicant_context_id,kind,status,submitted_data) values($1,'manager_registration','approved','{\"fixture\":true}')",[context]);
              await c.query("update public.account_contexts set status='active' where id=$1",[context]);
              await c.query("update private.account_enrollments set status='completed' where id=$1",[enrollment]);
            });
          }
          return {...person,context,enrollment,owner,kind,s:new Session()};
        };
        const invitedStaff=async(label:string,boss:any,place:any) => {
          const input=credentials(label),token=crypto.randomBytes(32).toString('hex'),actor=await actorFor(boss);
          await db.authorizedSystem(actor,['manager'],c=>reserveStaffInvitation(c,actor,
            {name:label,email:input.email,phone:'+233241234568',hostelId:place.id,role:'Maintenance',shift:'Day'},token));
          const person=await adminCreate(input,{pinevela_enrollment_token:token});
          const proof=await proofFor(person);
          const result=await db.system(c=>finishStaffInvitation(c,token,proof));
          const context=(await db.pool.query("select id from public.account_contexts where auth_user_id=$1 and kind='staff'",[person.id])).rows[0].id;
          return {...person,context,kind:'staff',staffId:result.staffId,s:new Session()};
        };
        try {
          stage='verified identities and housing fixtures';
          const owner=await primary('Maintenance owner'),otherOwner=await primary('Other maintenance owner');
          const manager=await enrolled('Maintenance manager','manager',owner),otherManager=await enrolled('Foreign manager','manager',otherOwner);
          const resident=await enrolled('Reporting resident','resident',owner),otherResident=await enrolled('Foreign resident','resident',otherOwner);
          const property=async(person:any,primaryOwner:any,label:string) => {
            const id=(await db.pool.query("insert into public.residences(primary_owner_id,name,status,setup_submitted_at) values($1,$2,'approved',now()) returning id",[primaryOwner.id,label])).rows[0].id;
            await db.pool.query('insert into public.manager_assignments(manager_context_id,residence_id) values($1,$2)',[person.context,id]);
            await db.pool.query("insert into public.verification_cases(applicant_context_id,residence_id,kind,status,submitted_data) values($1,$2,'residence_registration','approved','{\"fixture\":true}')",[person.context,id]);
            const block=(await db.pool.query("insert into public.blocks(residence_id,name) values($1,'Fixture block') returning id",[id])).rows[0].id;
            const floor=(await db.pool.query('insert into public.floors(block_id,floor_number) values($1,0) returning id',[block])).rows[0].id;
            const room=(await db.pool.query("insert into public.rooms(floor_id,room_number) values($1,'1') returning id",[floor])).rows[0].id;
            const bed=(await db.pool.query('insert into public.beds(room_id,bed_number) values($1,1) returning id',[room])).rows[0].id;
            const key='FIX-'+crypto.randomBytes(2).toString('hex').toUpperCase();
            await db.pool.query('insert into private.room_activation_keys(room_id,code) values($1,$2)',[room,key]);
            return {id,room,bed,key};
          };
          const home=await property(manager,owner,'Isolated maintenance residence'),foreign=await property(otherManager,otherOwner,'Other isolated residence');
          for(const [person,place] of [[resident,home],[otherResident,foreign]] as const)
            await db.authorizedSystem(person.owner.actor,['primary'],c=>claimResidentRoom(c,person.owner.actor,person.enrollment,place.key));
          for(const person of [manager,otherManager])await signIn(person);
          const staff=await invitedStaff('Assigned technician',manager,home),otherStaff=await invitedStaff('Foreign technician',otherManager,foreign),unassigned=await invitedStaff('Unassigned technician',manager,home);
          const staffId=staff.staffId,foreignStaffId=otherStaff.staffId;
          for(const person of [resident,otherResident,staff,otherStaff,unassigned])await signIn(person);
          const guest=new Session();
          const call=async(person:any,id:string,action:string,body:unknown={}) => person.s.request('/api/issue-reports/'+id+'/'+action,body);
          const expect=async(result:Promise<any>,status:number,label:string) => {const reply=await result;assert.equal(reply.status,status,label);check(true,label);return reply.data;};
          const bytes=await sharp({create:{width:96,height:72,channels:3,background:'#003566'}}).png().toBuffer();
          const photo=await expect(resident.s.request('/api/storage/upload-maintenance-image',{fileData:'data:image/png;base64,'+bytes.toString('base64'),fileType:'image/png'}),201,'Resident uploads report evidence through real HTTP authorization and image normalization');
          stage='report authorization';
          await expect(guest.request('/api/issue-reports',{title:'Not allowed'}),401,'Anonymous complaint submission denied');
          await expect(owner.s.request('/api/issue-reports',{title:'Not allowed'}),403,'Primary user cannot impersonate its resident portal');
          await expect(resident.s.request('/api/issue-reports',{title:'Not allowed',userId:otherResident.context}),400,'Client reporter spoofing denied');
          await expect(resident.s.request('/api/issue-reports',{title:'Not allowed',hostelId:foreign.id}),403,'Resident cannot choose a foreign property');
          const issue=await expect(resident.s.request('/api/issue-reports',{title:'Fixture leaking tap',description:'Report submitted through actual maintenance HTTP.',photos:[photo.imageUrl],category:'Plumbing'}),201,'Activated resident submits an owned-room complaint');
          check(issue.studentId===resident.context && issue.roomId===home.room,'Server derives reporter and room from the active allocation');
          check(issue.date===issue.reportedAt&&Number.isFinite(Date.parse(issue.date)),'Resident filed date is a valid canonical issue timestamp');
          await expect(resident.s.request('/api/issue-reports',{title:'Duplicate complaint'}),409,'One unresolved complaint per resident enforced');
          await expect(call(otherManager,issue.id,'assign',{staffId:foreignStaffId}),404,'Foreign manager cannot dispatch another property ticket');
          await expect(call(manager,issue.id,'assign',{staffId:foreignStaffId}),403,'Manager cannot assign foreign staff');
          await expect(manager.s.request('/api/issue-reports/'+issue.id+'/assign',{staffId},{headers:{'X-PineVela-Manager-Key':''}}),403,'Manager dispatch still requires its operation key');
          const assigned=await expect(call(manager,issue.id,'assign',{staffId,timeframe:'12h'}),200,'Authorized manager dispatches to actual assigned staff');
          check(assigned.workflowState==='assigned','Dispatch exposes assigned workflow state');
          await expect(call(unassigned,issue.id,'accept-assignment'),403,'Unassigned staff in same property cannot accept the ticket');
          await expect(call(otherStaff,issue.id,'accept-assignment'),404,'Foreign staff cannot accept the ticket');
          await expect(call(staff,issue.id,'staff-complete',{completionNotes:'Too early'}),409,'Staff cannot complete before acceptance');
          await expect(call(staff,issue.id,'staff-decline',{reason:'Awaiting equipment'}),200,'Staff can decline with a reason');
          await expect(call(staff,issue.id,'accept-assignment'),409,'Declined assignment cannot be accepted without reassignment');
          await expect(call(manager,issue.id,'assign',{staffId}),200,'Manager can reassign a declined repair');
          await expect(call(staff,issue.id,'accept-assignment'),200,'Assigned staff can acknowledge the work');
          await expect(call(staff,issue.id,'accept-assignment'),409,'Repeated acknowledgement denied');
          stage='reschedule decisions';
          await expect(call(staff,issue.id,'staff-reschedule',{reason:'Part delivery',requestedTimeframe:'48h'}),200,'Staff requests an extension');
          await expect(call(staff,issue.id,'staff-complete',{completionNotes:'Too early'}),409,'Pending extension prevents premature completion');
          const extension=await expect(call(manager,issue.id,'approve-reschedule',{}),200,'Manager approves extension');
          check(extension.timeframe==='48h'&&extension.staffAccepted&&!extension.rescheduleRequested,'Approval preserves acceptance and applies requested timeframe');
          await expect(call(staff,issue.id,'staff-reschedule',{reason:'Additional delivery delay',requestedTimeframe:'3d'}),200,'A further extension can be requested');
          const retained=await expect(call(manager,issue.id,'decline-reschedule',{reason:'Existing deadline retained'}),200,'Manager declines extension with a reason');
          check(retained.timeframe==='48h'&&retained.staffAccepted,'Declining an extension preserves the original accepted repair');
          stage='completion and follow-up';
          const repairPhoto=await expect(staff.s.request('/api/storage/upload-repair-image',{fileData:'data:image/png;base64,'+bytes.toString('base64'),fileType:'image/png',issueId:issue.id}),201,'Assigned staff uploads issue-bound repair evidence');
          await expect(call(staff,issue.id,'staff-complete',{completionNotes:''}),400,'Blank completion notes are denied');
          await expect(call(staff,issue.id,'staff-complete',{completionNotes:'Wrong evidence',completionPhoto:photo.imageUrl}),403,'Report evidence cannot be reused as staff proof');
          const completed=await expect(call(staff,issue.id,'staff-complete',{completionNotes:'Tap repaired and tested',completionPhoto:repairPhoto.imageUrl}),200,'Staff completes with its own repair photograph');
          check(completed.staffCompleted&&completed.requiresResidentSignoff,'Resident repair awaits explicit sign-off');
          await expect(call(manager,issue.id,'manager-close'),409,'Manager cannot bypass resident sign-off');
          await expect(call(otherResident,issue.id,'student-confirm',{isResolved:true}),404,'Foreign resident cannot sign off the repair');
          await expect(call(resident,issue.id,'student-confirm',{isResolved:false,feedback:''}),400,'Follow-up requires meaningful feedback');
          const followup=await expect(call(resident,issue.id,'student-confirm',{isResolved:false,feedback:'The tap still leaks under pressure.'}),200,'Resident requests follow-up through the actual endpoint');
          check(followup.workflowState==='follow_up'&&!followup.staffCompleted&&!!followup.staffCompletionPhoto,'Follow-up preserves evidence without marking the repair complete');
          const reviewsBefore=(await db.pool.query('select count(*)::int as n from public.repair_reviews where issue_id=$1',[issue.id])).rows[0].n;
          check(reviewsBefore===0,'Follow-up does not silently post a repair rating');
          await expect(call(staff,issue.id,'staff-complete',{completionNotes:'Follow-up repair pressure-tested',completionPhoto:repairPhoto.imageUrl}),200,'Staff can complete the follow-up repair');
          await expect(call(resident,issue.id,'student-confirm',{isResolved:true,rating:0}),400,'Out-of-range repair rating denied');
          const confirmed=await expect(call(resident,issue.id,'student-confirm',{isResolved:true,rating:4,feedback:'Repair now works.'}),200,'Resident confirms and rates the completed repair');
          check(confirmed.studentConfirmed&&confirmed.studentRating===4,'Confirmation stores the explicit repair rating');
          await expect(call(resident,issue.id,'student-confirm',{isResolved:true,rating:4}),409,'Resident cannot duplicate sign-off or its rating');
          const closed=await expect(call(manager,issue.id,'manager-close',{managerNotes:'Resident verified the repair'}),200,'Manager closes after resident confirmation');
          check(closed.closedByManager&&closed.workflowState==='closed','Closed workflow state is returned');
          const count=async()=>(await db.pool.query('select count(*)::int as n from public.maintenance_events where issue_id=$1',[issue.id])).rows[0].n;
          const before=await count();await expect(call(manager,issue.id,'manager-close'),200,'Repeated close returns a safe receipt');
          check(await count()===before,'Repeated close does not duplicate notifications/history');
          await expect(call(staff,issue.id,'staff-complete',{completionNotes:'Again'}),409,'Closed repairs cannot be reopened by staff');
          stage='facility work and RLS';
          const facility=await expect(manager.s.request('/api/issue-reports',{title:'Fixture stair lighting',hostelId:home.id,locationTag:'Common stairs'}),201,'Manager submits a facility report');
          await expect(call(manager,facility.id,'assign',{staffId}),200,'Facility work can be dispatched');
          await expect(call(staff,facility.id,'accept-assignment'),200,'Staff acknowledges facility work');
          const facilityDone=await expect(call(staff,facility.id,'staff-complete',{completionNotes:'Light replaced and tested'}),200,'Staff completes facility work');
          check(!facilityDone.requiresResidentSignoff,'Facility repair does not invent a resident sign-off');
          await expect(call(manager,facility.id,'manager-close'),200,'Manager can close facility work directly after completion');
          const foreignActor=await actorFor(otherResident),residentActor=await actorFor(resident);
          check((await db.actor(foreignActor,c=>c.query('select id from public.maintenance_issues where id=$1',[issue.id]))).rowCount===0,'Direct PostgreSQL RLS hides foreign complaints');
          const notice=(await resident.s.request('/api/notifications')).data;
          check(Array.isArray(notice)&&notice.some((n:any)=>n.category==='issue_report'),'Workflow notices are saved to the correct account inbox');
          await assert.rejects(db.actor(residentActor,c=>c.query("update public.maintenance_issues set status='closed' where id=$1",[issue.id])),e=>(e as any).code==='42501');
          check(true,'Direct actor SQL cannot force ticket state changes');
          if(process.argv.includes('--browser')) {
            stage='real dashboard browser workflow';
            const browser=await verifyMaintenanceBrowser(origin,{manager,resident,staff},evidence);
            fs.writeFileSync(path.join(evidence,'maintenance-browser.json'),JSON.stringify(browser,null,2)+'\n');
          }
          const result={passed:true,checks:labels.length,labels,genuinePostgreSQL:true,genuineGoTrue:true,genuineHttp:true,
            storageTransport:'fixture-only bytes with actual authorization/normalization',productionMutations:0,externalRequestsBlocked:true};
          fs.writeFileSync(path.join(evidence,'maintenance-workflow.json'),JSON.stringify(result,null,2)+'\n');
          console.log(JSON.stringify({...result,labels:undefined}));
        } finally {
          SupabaseStorage.prototype.upload=originalStorage.upload;SupabaseStorage.prototype.download=originalStorage.download;SupabaseStorage.prototype.remove=originalStorage.remove;
          await created.app.locals.closeSupport?.();await created.app.locals.closeRealtime?.();
          server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));
        }
      });
    } finally { await db.close(); }
  });
} catch(error) {
  const privateLog=path.resolve('.security/maintenance-hardening-failure.log');
  fs.writeFileSync(privateLog,JSON.stringify({stage,error:String(error),stack:error instanceof Error?error.stack:undefined},null,2)+'\n',{mode:0o600});
  console.error(JSON.stringify({passed:false,stage,checks:labels.length,privateLog}));process.exitCode=1;
} finally {
  for(const key of Object.keys(process.env))if(!(key in savedEnv))delete process.env[key];
  Object.assign(process.env,savedEnv);
}
