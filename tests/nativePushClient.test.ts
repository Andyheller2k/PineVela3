import assert from 'node:assert/strict';
import {test} from 'node:test';
import vm from 'node:vm';
import crypto from 'node:crypto';
import {build} from 'esbuild';

const account=crypto.randomUUID(),notice=crypto.randomUUID(),apns='ab'.repeat(32);
let code:Promise<string>|undefined;
function bundled(){return code??=build({entryPoints:['src/lib/devicePush.ts'],bundle:true,write:false,format:'cjs',platform:'browser',plugins:[{
  name:'owned-push-fixtures',setup(plugin){
    plugin.onResolve({filter:/.*/},args=>{
      if(args.path==='@capacitor/core')return {path:'core',namespace:'fixture'};
      if(args.path==='@capacitor/push-notifications')return {path:'push',namespace:'fixture'};
      if(args.importer.endsWith('/src/lib/devicePush.ts')){
        if(args.path==='../native/environment')return {path:'environment',namespace:'fixture'};
        if(args.path==='../native/transport')return {path:'transport',namespace:'fixture'};
        if(args.path==='./session')return {path:'session',namespace:'fixture'};
      }
    });
    plugin.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:{
      core:'export const Capacitor=globalThis.__fixture.capacitor;',
      push:'export const PushNotifications=globalThis.__fixture.push;',
      environment:'export const NATIVE_APP=true,NATIVE_PREVIEW=false;',
      transport:'export const NativeTransport=globalThis.__fixture.storage;',
      session:'export const sessionFetch=globalThis.__fixture.fetch;',
    }[args.path]!,loader:'js'}));
  },
}]}).then(result=>result.outputFiles[0].text);}
type Durable={state:{id:string;secret:string;enabled:boolean}|null;fail?:boolean};
async function client(platform='ios',durable:Durable={state:null}){
  const calls:string[]=[],requests:{path:string;body:any}[]=[],listeners=new Map<string,(event:any)=>void>();
  let permission='prompt',registrationToken=platform==='ios'?apns:'fcm_registration:'.repeat(4),emitToken=true;
  const window=new EventTarget(),location={hash:''};let rotated=0;window.addEventListener('pinevela-push-token-changed',()=>rotated++);
  const values=new Map<string,string>(),storage={getItem:(key:string)=>{assert.notEqual(platform,'ios','iOS must not read ephemeral localStorage');return values.get(key)||null;},setItem:(key:string,value:string)=>{assert.notEqual(platform,'ios','iOS must not persist its installation in localStorage');values.set(key,value);}};
  const fixture={capacitor:{getPlatform:()=>platform,isPluginAvailable:(name:string)=>name==='PushNotifications'},push:{
    addListener:async(name:string,handler:(event:any)=>void)=>{listeners.set(name,handler);return {remove:async()=>listeners.delete(name)};},
    checkPermissions:async()=>{calls.push('check-permission');return {receive:permission};},
    requestPermissions:async()=>{calls.push('request-permission');permission='granted';return {receive:permission};},
    createChannel:async()=>{calls.push('channel');},register:async()=>{calls.push('register');if(emitToken)listeners.get('registration')!({value:registrationToken});},
    removeAllDeliveredNotifications:async()=>{calls.push('clear-delivered');},unregister:async()=>{calls.push('unregister');},
  },storage:{
    pushInstallation:async({create}:{create:boolean})=>{calls.push(create?'create-installation':'read-installation');if(durable.fail)throw Error('Secure storage unavailable');if(create&&!durable.state)durable.state={id:crypto.randomUUID(),secret:crypto.randomBytes(32).toString('base64url'),enabled:false};return {environment:'development',installation:durable.state?{...durable.state}:null};},
    setPushEnabled:async({enabled}:{enabled:boolean})=>{calls.push('persist-enabled');if(durable.fail)throw Error('Secure storage unavailable');durable.state={...durable.state!,enabled};},
  },fetch:async(path:string,options:any)=>{requests.push({path,body:JSON.parse(options.body)});return new Response(JSON.stringify({registered:true}),{status:200});}};
  const module={exports:{}};
  vm.runInNewContext(await bundled(),{module,exports:module.exports,__fixture:fixture,window,location,localStorage:storage,crypto:crypto.webcrypto,
    Response,URL,Event,DOMException,setTimeout,clearTimeout,btoa:(value:string)=>Buffer.from(value,'binary').toString('base64')});
  return {api:module.exports as any,calls,requests,listeners,durable,location,rotationCount:()=>rotated,
    token:(value:string)=>{registrationToken=value;listeners.get('registration')?.({value});},deferToken:()=>{emitToken=false;},grant:()=>{permission='granted';}};
}
const config={web:false,android:true,ios:true,vapidPublicKey:null},preferences={accountAlerts:true,marketplace:false,residences:false};
test('iPhone startup attaches listeners and reads durable state without a permission prompt or registration',async()=>{
  const c=await client();await c.api.initializeNativePush();assert.equal(c.api.devicePushPlatform(),'ios');assert(c.api.supportsDevicePush());
  assert.equal(c.api.localDevicePush(),null);assert.equal(c.listeners.size,4);assert.deepEqual(c.calls,['read-installation']);
  await assert.rejects(c.api.subscribeDevicePush({...config,ios:false},preferences,account,true),/not configured/);
  assert.equal(c.requests.length,0);assert(!c.calls.includes('create-installation'));assert(!c.calls.includes('request-permission'));
});
test('iPhone opt-in sends APNs/environment and preserves installation identity across a genuine module restart',async()=>{
  const durable:Durable={state:null},first=await client('ios',durable);await first.api.initializeNativePush();
  await first.api.subscribeDevicePush(config,preferences,account,true);
  assert.equal(first.requests.length,1);const body=first.requests[0].body;
  assert.equal(body.platform,'ios');assert.equal(body.token,apns);assert.equal(body.environment,'development');assert(!('subscription' in body));
  assert.equal(durable.state!.enabled,true);assert(first.calls.includes('request-permission'));assert(!first.calls.includes('channel'));
  const saved={...durable.state!},second=await client('ios',durable);await second.api.initializeNativePush();
  assert.equal(second.api.localDevicePush().id,saved.id);assert.equal(second.api.devicePushProofHeaders()['X-PineVela-Push-Key'],saved.secret);
  assert.equal(second.calls.includes('register'),false);
  await second.api.clearLocalDevicePushOnLogout();assert.equal(durable.state!.enabled,false);assert.equal(durable.state!.id,saved.id);
  assert(second.calls.includes('clear-delivered'));assert(second.calls.includes('unregister'));
});
test('iPhone denied permission and unavailable Keychain block registration instead of creating a replacement browser identity',async()=>{
  const c=await client();await c.api.initializeNativePush();await assert.rejects(c.api.subscribeDevicePush(config,preferences,account,false),/Allow notifications/);
  assert.equal(c.requests.length,0);assert(!c.calls.includes('register'));assert(!c.calls.includes('request-permission'));
  const locked=await client('ios',{state:null,fail:true});await assert.rejects(locked.api.initializeNativePush(),/Secure storage/);
  await assert.rejects(locked.api.subscribeDevicePush(config,preferences,account,true),/Secure storage/);assert.equal(locked.requests.length,0);
});
test('notification tap routing rejects foreign/malformed paths and token rotation emits one refresh signal',async()=>{
  const c=await client();await c.api.initializeNativePush();await c.api.subscribeDevicePush(config,preferences,account,true);
  const valid='/device-notification?notice='+notice+'&account='+account+'&kind=manager';
  c.listeners.get('pushNotificationActionPerformed')!({notification:{data:{path:'https://evil.invalid/'}}});assert.equal(c.location.hash,'');
  c.listeners.get('pushNotificationActionPerformed')!({notification:{data:{path:valid}}});assert.equal(c.location.hash,'#'+valid);
  c.token('cd'.repeat(32));assert.equal(c.rotationCount(),1);c.token('cd'.repeat(32));assert.equal(c.rotationCount(),1);
});
test('Android retains FCM, notification channels and its existing storage without calling the iOS vault',async()=>{
  const c=await client('android');await c.api.initializeNativePush();await c.api.subscribeDevicePush(config,preferences,account,true);
  assert.equal(c.api.devicePushPlatform(),'android');assert.equal(c.requests[0].body.platform,'android');assert(!('environment' in c.requests[0].body));
  assert.equal(c.calls.filter(name=>name==='channel').length,2);assert(!c.calls.includes('read-installation'));assert(!c.calls.includes('create-installation'));
});
