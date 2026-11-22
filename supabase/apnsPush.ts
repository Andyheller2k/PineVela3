import fs from 'node:fs';
import crypto from 'node:crypto';
import http2 from 'node:http2';
import {ApiError} from './db.js';
import {PUSH_ACCOUNT_LABELS,PUSH_UUID,safePushPath} from '../devicePushPolicy.js';
import type {DeliveryResult,PushMessage} from './devicePushProvider.js';

export type IosPushEndpoint={token:string;environment:'development'|'production'};
type ApnsCredentials={keyId:string;teamId:string;topic:'app.pinevela.mobile';key:crypto.KeyObject;fingerprint:string};
const configurationError=()=>new ApiError(503,'iPhone notifications are not configured.','push_configuration');

export function validateIosToken(token:unknown,environment:unknown):IosPushEndpoint {
  // APNs token lengths can change. Accept bounded whole hexadecimal bytes,
  // rather than assuming that every token is exactly 32 bytes.
  if(typeof token!=='string'||!/^(?:[a-fA-F0-9]{2}){16,512}$/.test(token)
    ||typeof environment!=='string'||!['development','production'].includes(environment))throw new ApiError(400,'Choose a valid iPhone notification registration.');
  return {token:token.toLowerCase(),environment:environment as IosPushEndpoint['environment']};
}

export function apnsCredentials(env:NodeJS.ProcessEnv=process.env):ApnsCredentials|undefined {
  const file=env.PUSH_APNS_KEY_FILE;if(!file)return;
  let fd:number|undefined;
  try{
    fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
    const stat=fs.fstatSync(fd);
    if(!stat.isFile()||stat.size>16384||(stat.mode&0o077))throw configurationError();
    const bytes=Buffer.alloc(16385),length=fs.readSync(fd,bytes,0,bytes.length,0);
    if(length>16384)throw configurationError();
    const raw=bytes.subarray(0,length).toString('utf8');
    const value=JSON.parse(raw);
    if(!value||typeof value!=='object'||Array.isArray(value)
      ||Object.keys(value).length!==4||!['keyId','teamId','topic','privateKey'].every(k=>Object.hasOwn(value,k))
      ||typeof value.keyId!=='string'||!/^[A-Z0-9]{10}$/.test(value.keyId)
      ||typeof value.teamId!=='string'||!/^[A-Z0-9]{10}$/.test(value.teamId)
      ||value.topic!=='app.pinevela.mobile'||typeof value.privateKey!=='string'
      ||!value.privateKey.startsWith('-----BEGIN PRIVATE KEY-----'))throw configurationError();
    const key=crypto.createPrivateKey(value.privateKey);
    if(key.asymmetricKeyType!=='ec'||key.asymmetricKeyDetails?.namedCurve!=='prime256v1')throw configurationError();
    return {keyId:value.keyId,teamId:value.teamId,topic:value.topic,key,
      fingerprint:crypto.createHash('sha256').update(raw).digest('hex')};
  }catch{throw configurationError();}
  finally{if(fd!==undefined)fs.closeSync(fd);}
}

export function iosPushPayload(message:PushMessage) {
  if(typeof message.title!=='string'||Buffer.byteLength(message.title)>800
    ||typeof message.body!=='string'||Buffer.byteLength(message.body)>1200
    ||/[\u0000-\u001f\u007f]/.test(message.title+message.body)
    ||!PUSH_UUID.test(message.notificationId)||!PUSH_UUID.test(message.contextId)
    ||!Object.hasOwn(PUSH_ACCOUNT_LABELS,message.accountKind)
    ||message.tag!=='pv:'+message.notificationId+':'+message.contextId
    ||safePushPath(message.path)!==message.path)throw new ApiError(400,'Invalid iPhone notification payload.');
  const route=new URL(message.path,'https://pinevela.app');
  if(route.searchParams.get('notice')!==message.notificationId||route.searchParams.get('account')!==message.contextId
    ||route.searchParams.get('kind')!==message.accountKind)throw new ApiError(400,'Invalid iPhone notification account.');
  // Discovery images are public server-selected thumbnails. Private account
  // alerts never acquire an image or request a notification service extension.
  const image=message.discovery===true&&typeof message.image==='string'
    &&/^https:\/\/pinevela\.app\/api\/device-push\/images\/(?:listing|residence)\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.jpg$/.test(message.image)
    &&!/[\r\n]/.test(message.image)?message.image:undefined;
  const payload={aps:{alert:{title:message.title,body:message.body},sound:'default',
    'thread-id':message.accountKind+':'+message.contextId,...(image?{'mutable-content':1}:{})},
    ...(image?{image}:{}),
    path:message.path,accountKind:message.accountKind,notificationId:message.notificationId,
    contextId:message.contextId,tag:message.tag};
  if(Buffer.byteLength(JSON.stringify(payload))>4096)throw new ApiError(400,'iPhone notification is too large.');
  return payload;
}

export function apnsDeliveryResult(status:number,body:unknown):DeliveryResult {
  const value=body as {reason?:unknown;timestamp?:unknown}|null;
  if(status===200)return {state:'sent',code:'apns_accepted'};
  if(status===410&&value?.reason==='Unregistered'&&typeof value.timestamp==='number'
    &&Number.isSafeInteger(value.timestamp)&&value.timestamp>0&&value.timestamp<=Date.now()+60000)
    return {state:'invalid',code:'apns_unregistered',invalidatedAt:value.timestamp};
  // BadDeviceToken can also mean the sandbox/production setting is wrong.
  // Configuration failures must not revoke an otherwise valid installation.
  if(status===429||status>=500||status===403)return {state:'retry',code:'apns_unavailable'};
  return {state:'failed',code:'apns_rejected'};
}

type Connector=(origin:string)=>http2.ClientHttp2Session;
/** Fixed Apple destinations, normal TLS, cached ES256 token and HTTP/2 sessions.
 * Injection is for an owned local HTTP/2 fixture; production uses default TLS. */
export class ApnsSender {
  private jwt:{fingerprint:string;issued:number;token:string}|undefined;
  private sessions=new Map<string,http2.ClientHttp2Session>();
  private fingerprint:string|undefined;
  constructor(private readonly connect:Connector=origin=>http2.connect(origin,{minVersion:'TLSv1.2'})){}
  close(){for(const session of this.sessions.values())session.destroy();this.sessions.clear();this.jwt=undefined;this.fingerprint=undefined;}
  private providerToken(keys:ApnsCredentials,now:number){
    if(this.jwt?.fingerprint===keys.fingerprint&&now>=this.jwt.issued&&now-this.jwt.issued<3000)return this.jwt.token;
    const header=Buffer.from(JSON.stringify({alg:'ES256',kid:keys.keyId})).toString('base64url');
    const claims=Buffer.from(JSON.stringify({iss:keys.teamId,iat:now})).toString('base64url');
    const unsigned=header+'.'+claims;
    const signature=crypto.sign('sha256',Buffer.from(unsigned),{key:keys.key,dsaEncoding:'ieee-p1363'}).toString('base64url');
    const token=unsigned+'.'+signature;this.jwt={fingerprint:keys.fingerprint,issued:now,token};return token;
  }
  async send(endpoint:unknown,message:PushMessage,env:NodeJS.ProcessEnv=process.env):Promise<DeliveryResult>{
    let registration:IosPushEndpoint,keys:ApnsCredentials|undefined,payload:string;
    try{
      const value=endpoint as IosPushEndpoint;
      registration=validateIosToken(value?.token,value?.environment);
      payload=JSON.stringify(iosPushPayload(message));keys=apnsCredentials(env);
    }catch(error){return error instanceof ApiError&&error.status===400?{state:'failed',code:'invalid_subscription'}:{state:'retry',code:'apns_unconfigured'};}
    if(!keys)return {state:'retry',code:'apns_unconfigured'};
    if(this.fingerprint!==keys.fingerprint){this.close();this.fingerprint=keys.fingerprint;}
    const origin=registration.environment==='development'?'https://api.sandbox.push.apple.com':'https://api.push.apple.com';
    try{
      let session=this.sessions.get(origin);
      if(!session||session.closed||session.destroyed){
        session=this.connect(origin);this.sessions.set(origin,session);session.unref();
        const current=session;
        const retire=()=>{if(this.sessions.get(origin)===current)this.sessions.delete(origin);current.close();};
        current.on('error',retire);current.on('goaway',retire);current.on('close',()=>{if(this.sessions.get(origin)===current)this.sessions.delete(origin);});
        current.setTimeout(300000,retire);
      }
      const token=this.providerToken(keys,Math.floor(Date.now()/1000));
      const active=session;
      return await new Promise<DeliveryResult>(resolve=>{
        let stream:http2.ClientHttp2Stream|undefined,done=false,status=0,size=0;
        const chunks:Buffer[]=[];
        const finish=(result:DeliveryResult)=>{if(done)return;done=true;clearTimeout(timer);stream?.close(http2.constants.NGHTTP2_CANCEL);resolve(result);};
        const timer=setTimeout(()=>finish({state:'retry',code:'apns_timeout'}),10000);timer.unref();
        try{
          stream=active.request({':method':'POST',':path':'/3/device/'+registration.token,
            authorization:'bearer '+token,'content-type':'application/json','apns-topic':keys!.topic,
            'apns-push-type':'alert','apns-priority':message.discovery?'5':'10',
            'apns-expiration':String(Math.floor(Date.now()/1000)+(message.discovery?21600:86400)),
            'apns-collapse-id':crypto.createHash('sha256').update(message.tag).digest('hex'),
            [http2.sensitiveHeaders]:['authorization',':path']});
          stream.on('response',headers=>{status=Number(headers[':status']);});
          stream.on('data',(chunk:Buffer)=>{size+=chunk.length;if(size>4096)finish({state:'retry',code:'apns_response_limit'});else chunks.push(chunk);});
          stream.on('error',()=>finish({state:'retry',code:'apns_unavailable'}));
          stream.on('aborted',()=>finish({state:'retry',code:'apns_unavailable'}));
          stream.on('close',()=>{if(!done)finish({state:'retry',code:'apns_unavailable'});});
          stream.on('end',()=>{
            let body:unknown;try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{}
            finish(apnsDeliveryResult(status,body));
          });
          stream.end(payload);
        }catch{finish({state:'retry',code:'apns_unavailable'});}
      });
    }catch{return {state:'retry',code:'apns_unavailable'};}
  }
}
export const apnsSender=new ApnsSender();
