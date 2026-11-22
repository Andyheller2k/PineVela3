import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import http2 from 'node:http2';
import {execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {ApnsSender,apnsCredentials,apnsDeliveryResult,iosPushPayload,validateIosToken} from '../supabase/apnsPush.js';
import {sendDevicePush} from '../supabase/devicePushProvider.js';
import {finishPushJob} from '../supabase/devicePushWorker.js';
import {registerDevicePush} from '../supabase/devicePush.js';
import {pushOpenPath} from '../devicePushPolicy.js';

const notice=crypto.randomUUID(),account=crypto.randomUUID(),token='a1'.repeat(32);
const message={title:'PineVela · Manager — Update',body:'Open PineVela to read your alert.',tag:'pv:'+notice+':'+account,
  path:pushOpenPath(notice,account,'manager'),notificationId:notice,contextId:account,accountKind:'manager',discovery:false};
function keyFile(root:string,name='apns.json'){
  const {privateKey,publicKey}=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  const value={keyId:'TESTKEY001',teamId:'TESTTEAM01',topic:'app.pinevela.mobile',privateKey:privateKey.export({format:'pem',type:'pkcs8'}).toString()};
  const file=path.join(root,name);fs.writeFileSync(file,JSON.stringify(value),{mode:0o600});return {file,value,publicKey};
}
test('iPhone registration validates bounded hexadecimal tokens and exact APNs environments',()=>{
  assert.deepEqual(validateIosToken(token.toUpperCase(),'production'),{token,environment:'production'});
  assert.equal(validateIosToken('ab'.repeat(16),'development').token.length,32);
  assert.equal(validateIosToken('ab'.repeat(512),'production').token.length,1024);
  for(const value of ['', 'ab'.repeat(513),'abc','a'.repeat(63),'test:fcm-registration-token',token+'\r\nHeader:bad',{},null])
    assert.throws(()=>validateIosToken(value,'production'));
  for(const environment of ['sandbox','https://127.0.0.1/',{},null,{toString:()=> 'production'}])assert.throws(()=>validateIosToken(token,environment));
});
test('APNs credentials require private regular files, exact topic/identifiers and a P-256 signing key',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'pinevela-apns-keys-'));
  try{
    const {file,value}=keyFile(root);assert.equal(apnsCredentials({PUSH_APNS_KEY_FILE:file})?.topic,'app.pinevela.mobile');
    assert.equal(apnsCredentials({}),undefined);
    const link=path.join(root,'link');fs.symlinkSync(file,link);assert.throws(()=>apnsCredentials({PUSH_APNS_KEY_FILE:link}));
    fs.chmodSync(file,0o644);assert.throws(()=>apnsCredentials({PUSH_APNS_KEY_FILE:file}));fs.chmodSync(file,0o600);
    for(const changed of [{topic:'foreign.app'},{keyId:'bad'},{teamId:'bad'},{url:'https://127.0.0.1/'},
      {privateKey:crypto.generateKeyPairSync('ec',{namedCurve:'secp384r1'}).privateKey.export({format:'pem',type:'pkcs8'}).toString()}]){
      fs.writeFileSync(file,JSON.stringify({...value,...changed}));assert.throws(()=>apnsCredentials({PUSH_APNS_KEY_FILE:file}));
    }
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});
test('iPhone payloads retain private summaries and exact account routing within the APNs size limit',()=>{
  const payload=iosPushPayload(message);assert.deepEqual(payload.aps.alert,{title:message.title,body:message.body});
  assert.equal(payload.path,message.path);assert.equal(payload.aps['thread-id'],'manager:'+account);
  assert(Buffer.byteLength(JSON.stringify(payload))<=4096);assert(!('image' in payload));
  for(const changed of [{path:'https://evil.invalid/'},{contextId:crypto.randomUUID()},{accountKind:'admin'},
    {body:'secret\ncontent'},{title:'x'.repeat(801)},{tag:'foreign-tag'}])assert.throws(()=>iosPushPayload({...message,...changed}));
});
test('only public discovery thumbnails opt into the iPhone image extension',()=>{
  const image='https://pinevela.app/api/device-push/images/listing/'+notice+'.jpg';
  const payload=iosPushPayload({...message,discovery:true,image});
  assert.equal(payload.image,image);assert.equal(payload.aps['mutable-content'],1);
  assert.equal(payload.path,message.path);assert.deepEqual(payload.aps.alert,{title:message.title,body:message.body});
  assert(Buffer.byteLength(JSON.stringify(payload))<=4096);
  const residence=image.replace('/listing/','/residence/');
  assert.equal(iosPushPayload({...message,discovery:true,image:residence}).image,residence);
  const privateAlert=iosPushPayload({...message,image});
  assert(!('image' in privateAlert));assert(!('mutable-content' in privateAlert.aps));
});
test('unsafe, signed and malformed image URLs retain the existing text-only push',()=>{
  const image='https://pinevela.app/api/device-push/images/listing/'+notice+'.jpg';
  for(const value of [image+'?token=private',image+'#fragment',image+'\n',image+'/extra',
    image.replace('https:','http:'),image.replace('pinevela.app','pinevela.app.evil.invalid'),
    image.replace('pinevela.app','user:password@pinevela.app'),image.replace('pinevela.app','pinevela.app:443'),
    image.replace('/listing/','/../listing/'),'https://pinevela.app/api/media/'+notice,
    'https://127.0.0.1/photo.jpg','file:///private/photo.jpg',{},null]){
    const payload=iosPushPayload({...message,discovery:true,image:value as string});
    assert(!('image' in payload));assert(!('mutable-content' in payload.aps));
    assert.equal(payload.path,message.path);assert.deepEqual(payload.aps.alert,{title:message.title,body:message.body});
  }
});
test('APNs failures distinguish expiry from key, environment and transient errors',async()=>{
  assert.equal(apnsDeliveryResult(200,null).state,'sent');
  assert.equal(apnsDeliveryResult(410,{reason:'Unregistered',timestamp:Date.now()-1000}).state,'invalid');
  for(const [status,body] of [[400,{reason:'BadDeviceToken'}],[400,{reason:'DeviceTokenNotForTopic'}],[410,{}],[410,{reason:'Unregistered',timestamp:Date.now()+120000}]])
    assert.notEqual(apnsDeliveryResult(status as number,body).state,'invalid');
  for(const status of [403,429,500,503])assert.equal(apnsDeliveryResult(status,{}).state,'retry');
  assert.equal((await sendDevicePush('unknown',{},message)).code,'invalid_platform');
});
test('real HTTP/2 fixture receives a valid ES256 JWT, correct Apple routing and reused connections',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'pinevela-apns-http2-'));
  const signing=keyFile(root),key=path.join(root,'tls.key'),cert=path.join(root,'tls.crt'),config=path.join(root,'openssl.cnf');
  fs.writeFileSync(config,'[req]\ndistinguished_name=dn\nx509_extensions=extensions\nprompt=no\n[dn]\nCN=localhost\n[extensions]\nsubjectAltName=DNS:localhost,IP:127.0.0.1\n');
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,'-days','1','-config',config],{stdio:'ignore'});
  const server=http2.createSecureServer({key:fs.readFileSync(key),cert:fs.readFileSync(cert)});
  const captured:{headers:http2.IncomingHttpHeaders;body:any}[]=[];let responseStatus=200,responseBody:unknown={},connectionCount=0;
  server.on('session',()=>{connectionCount++;});
  server.on('stream',(stream,headers)=>{
    const chunks:Buffer[]=[];stream.on('data',chunk=>chunks.push(Buffer.from(chunk)));stream.on('end',()=>{
      captured.push({headers,body:JSON.parse(Buffer.concat(chunks).toString())});
      stream.respond({':status':responseStatus});stream.end(responseStatus===200?'':JSON.stringify(responseBody));
    });
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const origins:string[]=[],port=(server.address() as any).port;
  const sender=new ApnsSender(origin=>{origins.push(origin);return http2.connect('https://127.0.0.1:'+port,{ca:fs.readFileSync(cert)});});
  const env={PUSH_APNS_KEY_FILE:signing.file};
  try{
    assert.equal((await sender.send({token,environment:'production'},message,env)).state,'sent');
    assert.equal((await sender.send({token,environment:'production'},message,env)).state,'sent');
    assert.equal(connectionCount,1);assert.deepEqual(origins,['https://api.push.apple.com']);
    const headers=captured[0].headers;assert.equal(headers[':path'],'/3/device/'+token);assert.equal(headers['apns-topic'],'app.pinevela.mobile');
    assert.equal(headers['apns-push-type'],'alert');assert.equal(headers['apns-priority'],'10');assert.equal(String(headers['apns-collapse-id']).length,64);
    assert.deepEqual(captured[0].body,iosPushPayload(message));
    const jwt=String(headers.authorization).slice('bearer '.length),[head,claims,signature]=jwt.split('.');
    assert.deepEqual(JSON.parse(Buffer.from(head,'base64url').toString()),{alg:'ES256',kid:'TESTKEY001'});
    const parsed=JSON.parse(Buffer.from(claims,'base64url').toString());assert.equal(parsed.iss,'TESTTEAM01');assert(Math.abs(parsed.iat-Date.now()/1000)<5);
    assert(crypto.verify('sha256',Buffer.from(head+'.'+claims),{key:signing.publicKey,dsaEncoding:'ieee-p1363'},Buffer.from(signature,'base64url')));
    assert.equal(headers.authorization,captured[1].headers.authorization,'Token is reused rather than minted for each push');
    responseStatus=410;responseBody={reason:'Unregistered',timestamp:Date.now()-1000};
    assert.equal((await sender.send({token,environment:'development'},message,env)).state,'invalid');
    assert.equal(origins[1],'https://api.sandbox.push.apple.com');assert.equal(connectionCount,2);
    responseStatus=403;responseBody={reason:'InvalidProviderToken'};assert.equal((await sender.send({token,environment:'production'},message,env)).state,'retry');
    responseStatus=400;responseBody={reason:'BadDeviceToken'};assert.equal((await sender.send({token,environment:'production'},message,env)).state,'failed');
    responseStatus=500;responseBody={reason:'InternalServerError'};assert.equal((await sender.send({token,environment:'production'},message,env)).state,'retry');
    responseBody={reason:'x'.repeat(5000)};assert.equal((await sender.send({token,environment:'production'},message,env)).code,'apns_response_limit');
    responseStatus=200;keyFile(root);assert.equal((await sender.send({token,environment:'production'},message,env)).state,'sent');
    assert.notEqual(captured.at(-1)!.headers.authorization,headers.authorization,'Key rotation replaces cached authorization');
    const before=captured.length;assert.equal((await sender.send({token:'invalid',environment:'production'},message,env)).state,'failed');
    assert.equal((await sender.send({token,environment:'production'},message,{})).code,'apns_unconfigured');assert.equal(captured.length,before);
  }finally{sender.close();await new Promise<void>(resolve=>server.close(()=>resolve()));fs.rmSync(root,{recursive:true,force:true});}
});
test('invalid iPhone registrations are rejected before any account or database work',async()=>{
  const actor={contextId:account,authUserId:crypto.randomUUID(),sessionId:crypto.randomUUID(),kind:'manager'} as any;
  const input={installationId:crypto.randomUUID(),installationSecret:crypto.randomBytes(32).toString('base64url'),platform:'ios',token,environment:'production',accountAlerts:true,marketplace:false,residences:false};
  let queries=0;const client={query:async()=>{queries++;throw Error('Database must not be reached');}} as any;
  for(const changed of [{token:'fcm:wrong-transport'},{environment:'https://127.0.0.1/'},{subscription:{}},{authUserId:actor.authUserId}])
    await assert.rejects(registerDevicePush(client,actor,{...input,...changed}),{status:400});
  assert.equal(queries,0);
  await assert.rejects(registerDevicePush({query:async()=>({rows:[],rowCount:0})} as any,actor,input),{status:403});
});
test('invalidated tokens only disable the matching older installation registration',async()=>{
  const calls:{sql:string;values:any[]}[]=[];
  const client={query:async(sql:string,values:any[])=>{calls.push({sql,values});return {rows:sql.startsWith('select installation_id')?[{installation_id:account,attempts:1}]:[],rowCount:1};}} as any;
  const timestamp=Date.now()-1000,hash='a'.repeat(64);
  await finishPushJob(client,notice,crypto.randomUUID(),{state:'invalid',code:'apns_unregistered',invalidatedAt:timestamp},hash);
  const update=calls.find(call=>call.sql.startsWith('update private.device_push_installations'))!;
  assert.match(update.sql,/endpoint_sha256=\$2/);assert.match(update.sql,/updated_at<=\$3/);
  assert.equal(update.values[1],hash);assert.equal(update.values[2].getTime(),timestamp);
  calls.length=0;await finishPushJob(client,notice,crypto.randomUUID(),{state:'failed',code:'apns_rejected'},hash);
  assert(!calls.some(call=>call.sql.startsWith('update private.device_push_installations')));
});
