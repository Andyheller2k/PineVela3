import assert from 'node:assert/strict';
import {test} from 'node:test';
import {NotificationDeduplicatorService} from '../src/lib/notificationDeduplication.js';

function cache(initial: Record<string,string> = {}) {
  const values=new Map(Object.entries(initial));
  return {values,getItem:(key:string)=>values.get(key)||null,setItem:(key:string,value:string)=>{values.set(key,value);},removeItem:(key:string)=>{values.delete(key);}};
}

test('notification deduplication removes legacy text and persists IDs without room credentials',()=>{
  const account='user:fixture-owner',id='fixture-notice';
  const storage=cache({pinevela_seen_toast_keys:JSON.stringify(['Room key delivered PINe-A1B2. PIN 482901']),
    pinevela_read_notification_ids:JSON.stringify([JSON.stringify([account,'read-notice'])])});
  const service=new NotificationDeduplicatorService(storage);
  assert.equal(storage.values.has('pinevela_seen_toast_keys'),false);
  assert.equal(service.isNotificationRead('read-notice',account),true);
  const notice={id,title:'Room key delivered',message:'PINe-A1B2, PIN 482901, private@pinevela.test'};
  assert.equal(service.shouldFireNotification(notice,true,account),true);
  const serialized=JSON.stringify([...storage.values]);
  for(const sensitive of ['Room key','PINe-A1B2','482901','private@pinevela.test'])assert.ok(!serialized.includes(sensitive));
  assert.equal(new NotificationDeduplicatorService(storage).shouldFireNotification(notice,true,account),false);
  const changed={...notice,message:'Changed private text'};
  assert.equal(service.shouldFireNotification(changed,true,account),false);
});

test('notification preferences remain account-scoped and do not authorize secondary-account popups',()=>{
  const service=new NotificationDeduplicatorService(cache()),notice={id:'same-notice'};
  assert.equal(service.shouldFireNotification(notice,true,'one'),true);
  assert.equal(service.shouldFireNotification(notice,true,'two'),true);
  service.markNotificationRead('read-notice','one');
  assert.equal(service.shouldFireNotification({id:'read-notice'},true,'one'),false);
  assert.equal(service.shouldFireNotification({id:'read-notice'},true,'two'),true);
  assert.equal(service.shouldFireNotification({id:'staff-notice'},false,'staff'),false);
  assert.equal(service.shouldFireNotification({id:''},true,'one'),false);
});

test('broken or unavailable UI storage cannot block notifications or impersonate read IDs',t=>{
  const service=new NotificationDeduplicatorService(cache({pinevela_seen_toast_ids_v2:'not json',pinevela_read_notification_ids:'[{},42,"unscoped"]'}));
  assert.equal(service.shouldFireNotification({id:'notice'},true,'one'),true);
  const unavailable=new NotificationDeduplicatorService({getItem(){throw Error('Storage blocked');},setItem(){throw Error('Storage blocked');},removeItem(){throw Error('Storage blocked');}});
  assert.equal(unavailable.shouldFireNotification({id:'notice'},true,'one'),true);
  assert.equal(unavailable.shouldFireNotification({id:'notice'},true,'one'),false);
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw new DOMException('Storage access blocked','SecurityError');}});
  t.after(()=>{if(previous)Object.defineProperty(globalThis,'localStorage',previous);else delete (globalThis as any).localStorage;});
  assert.equal(new NotificationDeduplicatorService().shouldFireNotification({id:'notice'},true,'one'),true);
});
