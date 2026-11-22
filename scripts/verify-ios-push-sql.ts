/** Fresh loopback-only PostgreSQL fixture. Never reads application credentials,
 * restores customer records, sends a notification or touches a hosted database. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {Client} from 'pg';
import {finishPushJob} from '../supabase/devicePushWorker.js';

if(process.env.PINEVELA_IOS_PUSH_SQL_FIXTURE!=='1')throw Error('Explicit disposable iOS push SQL fixture flag is required.');
const port=Number(process.env.PINEVELA_IOS_PUSH_SQL_PORT||5432);
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid local fixture port.');
const c=new Client({host:'127.0.0.1',port,user:'pinevela_ios_push_fixture',database:'pinevela_ios_push_fixture',
  password:'local_fixture_only',connectionTimeoutMillis:10000,statement_timeout:10000});
let checks=0;
const check=(condition:unknown,label:string)=>{assert.ok(condition,label);checks++;console.log('PASS '+label);};
const owner=crypto.randomUUID(),install=crypto.randomUUID(),oldHash='a'.repeat(64),newHash='b'.repeat(64);
const baseline=fs.readFileSync('supabase/migrations/20261105110000_device_push_delivery.sql','utf8');
const definition=baseline.slice(baseline.indexOf('create table private.device_push_installations ('),baseline.indexOf('create table private.device_push_bindings ('));
if(!definition.startsWith('create table private.device_push_installations ('))throw Error('Original installation schema is unavailable.');
await c.connect();
try{
  const identity=(await c.query('select current_database() as name,current_user as owner')).rows[0];
  assert.equal(identity.name,'pinevela_ios_push_fixture');assert.equal(identity.owner,'pinevela_ios_push_fixture');
  await c.query('begin');
  await c.query(`create schema private;
    create role anon nologin; create role authenticated nologin;
    create table public.profiles(id uuid primary key);
    ${definition}
    alter table private.device_push_installations enable row level security;
    revoke all on private.device_push_installations from public,anon,authenticated;
    create table private.device_push_jobs(id uuid primary key,installation_id uuid not null,attempts int not null,
      lease_id uuid,state text not null,lease_until timestamptz,failure_code text,delivered_at timestamptz,available_at timestamptz);
  `);
  await c.query('insert into public.profiles(id) values($1)',[owner]);
  async function installation(platform:string,id=crypto.randomUUID()){
    await c.query(`insert into private.device_push_installations(id,owner_auth_user_id,secret_sha256,platform,endpoint,endpoint_sha256)
      values($1,$2,$3,$4,$5,$6)`,[id,owner,'c'.repeat(64),platform,JSON.stringify({token:'synthetic-fixture'}),crypto.createHash('sha256').update(id).digest('hex')]);return id;
  }
  await installation('web');await installation('android');
  const originalRows=(await c.query('select * from private.device_push_installations order by id')).rows;
  const security=async()=>({rls:(await c.query("select relrowsecurity from pg_class where oid='private.device_push_installations'::regclass")).rows[0].relrowsecurity,
    grants:(await c.query("select role,has_table_privilege(role,'private.device_push_installations','select,insert,update,delete') as granted from (values('anon'),('authenticated')) as r(role) order by role")).rows});
  const before=await security();assert.equal(before.rls,true);assert(before.grants.every(row=>!row.granted));
  await c.query(fs.readFileSync('supabase/migrations/20261107190000_ios_device_push.sql','utf8'));
  assert.deepEqual((await c.query('select * from private.device_push_installations order by id')).rows,originalRows);check(true,'Migration preserves existing web and Android records');
  assert.deepEqual(await security(),before);check(true,'Migration preserves RLS and denied browser-role grants');
  await installation('ios',install);check(true,'Expanded constraint accepts iPhone registrations');
  await c.query('savepoint unsupported');
  await assert.rejects(installation('unknown'),{code:'23514'});await c.query('rollback to savepoint unsupported');check(true,'Expanded constraint still rejects unsupported transports');
  for(const role of ['anon','authenticated']){
    await c.query('savepoint denied');await c.query('set local role '+role);
    await assert.rejects(c.query('select * from private.device_push_installations'),{code:'42501'});
    await c.query('rollback to savepoint denied');check(true,role+' cannot read private installation records');
  }
  async function job(){
    const id=crypto.randomUUID(),lease=crypto.randomUUID();
    await c.query("insert into private.device_push_jobs(id,installation_id,attempts,lease_id,state) values($1,$2,1,$3,'processing')",[id,install,lease]);return {id,lease};
  }
  const now=Date.now(),invalidatedAt=now-10000;
  const expired={state:'invalid' as const,code:'apns_unregistered',invalidatedAt};
  const enabled=async()=>(await c.query('select enabled from private.device_push_installations where id=$1',[install])).rows[0].enabled;
  await c.query('update private.device_push_installations set endpoint_sha256=$2,updated_at=$3 where id=$1',[install,newHash,new Date(now-20000)]);
  let pending=await job();await finishPushJob(c as any,pending.id,pending.lease,expired,oldHash);
  check(await enabled(),'An expiry for an old endpoint does not disable a rotated token');
  await c.query('update private.device_push_installations set endpoint_sha256=$2,updated_at=$3 where id=$1',[install,oldHash,new Date(now-5000)]);
  pending=await job();await finishPushJob(c as any,pending.id,pending.lease,expired,oldHash);
  check(await enabled(),'An old APNs invalidation does not disable a later re-registration');
  await c.query('update private.device_push_installations set updated_at=$2 where id=$1',[install,new Date(now-20000)]);
  pending=await job();await finishPushJob(c as any,pending.id,pending.lease,expired,oldHash);
  check(!(await enabled()),'Matching older invalidated registration is disabled');
  await c.query('update private.device_push_installations set enabled=true where id=$1',[install]);
  pending=await job();await finishPushJob(c as any,pending.id,crypto.randomUUID(),expired,oldHash);
  check(await enabled(),'A stale job lease cannot disable a registration');
  check((await c.query('select state from private.device_push_jobs where id=$1',[pending.id])).rows[0].state==='processing','A stale lease cannot finish another worker job');
  pending=await job();await finishPushJob(c as any,pending.id,pending.lease,{state:'failed',code:'apns_rejected'},oldHash);
  check(await enabled(),'APNs key/topic/environment errors do not revoke the device grant');
  console.log(JSON.stringify({passed:checks,scope:'Disposable PostgreSQL migration/registration-expiry fixture; no production or account records.'}));
}finally{await c.query('rollback').catch(()=>{});await c.end();}
