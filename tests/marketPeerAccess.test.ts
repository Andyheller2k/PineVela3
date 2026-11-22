import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { peerEncryptionIdentity } from '../supabase/marketEncryption.js';
import type { VerifiedActor } from '../supabase/db.js';

// Unit SQL doubles test admission branches; these are not real Auth/RLS or
// cryptographic/provider evidence. The separate runtime audit covers Auth/RLS.
const buyerId='11111111-1111-4111-8111-111111111111',subject='22222222-2222-4222-8222-222222222222';
const storeId='33333333-3333-4333-8333-333333333333',sellerId='44444444-4444-4444-8444-444444444444';
const actor:VerifiedActor={authUserId:subject,contextId:buyerId,kind:'primary',sessionId:'55555555-5555-4555-8555-555555555555'};
function database({own=false,missing=false,related=false,publicStore=true,identity=null}:{own?:boolean;missing?:boolean;related?:boolean;publicStore?:boolean;identity?:any}={}) {
  let keyReads=0;
  const client={query:async(sql:string,params:unknown[])=>{
    if(sql.startsWith('select p.*')){assert.deepEqual(params,[buyerId,subject]);return {rows:[{id:subject}]};}
    if(sql.startsWith('select * from public.stores')){assert.deepEqual(params,[storeId]);return {rows:missing?[]:[{id:storeId,primary_owner_id:own?subject:'different-owner',seller_context_id:sellerId}]};}
    if(sql.includes('union all select 1 from public.market_orders')){assert.deepEqual(params,[storeId,buyerId]);return {rowCount:related?1:0};}
    if(sql.includes('private.store_is_public'))return {rows:[{allowed:publicStore}]};
    if(sql.includes('from private.market_chat_keys')){assert.deepEqual(params,[sellerId]);keyReads++;return {rows:identity?[{public_identity:identity}]:[]};}
    assert.fail('Unexpected query');
  }} as unknown as PoolClient;
  return {client,keyReads:()=>keyReads};
}
test('own-store chat explains the restriction without disclosing peer keys',async()=>{
  const db=database({own:true});
  await assert.rejects(peerEncryptionIdentity(db.client,actor,{sellerStoreId:storeId}), (e:any)=>e.status===403&&e.code==='market_own_store'&&/own store/.test(e.message));
  assert.equal(db.keyReads(),0);
});
test('missing store has a distinct actionable response',async()=>{
  const db=database({missing:true});
  await assert.rejects(peerEncryptionIdentity(db.client,actor,{sellerStoreId:storeId}), (e:any)=>e.status===404&&e.code==='market_store_unavailable');
  assert.equal(db.keyReads(),0);
});
test('eligible buyer can start a first inquiry without an existing conversation',async()=>{
  const identity={fingerprint:'unit-public-key-fixture'},db=database({identity});
  assert.deepEqual(await peerEncryptionIdentity(db.client,actor,{sellerStoreId:storeId}),{buyerId,storeId,recipientId:sellerId,publicIdentity:identity});
});
test('contact without encryption is represented explicitly rather than a missing conversation',async()=>{
  const db=database();
  assert.equal((await peerEncryptionIdentity(db.client,actor,{sellerStoreId:storeId})).publicIdentity,null);
});
test('a private unrelated store remains inaccessible, while a saved relationship is retained',async()=>{
  const db=database({publicStore:false});
  await assert.rejects(peerEncryptionIdentity(db.client,actor,{sellerStoreId:storeId}), (e:any)=>e.status===404);
  assert.equal(db.keyReads(),0);
  assert.equal((await peerEncryptionIdentity(database({publicStore:false,related:true}).client,actor,{sellerStoreId:storeId})).buyerId,buyerId);
});
test('buyer selector spoofing is rejected before any key lookup',async()=>{
  const db=database();
  await assert.rejects(peerEncryptionIdentity(db.client,actor,{sellerStoreId:storeId,buyerId:sellerId}), (e:any)=>e.status===400);
  assert.equal(db.keyReads(),0);
});
