/** Real GoTrue/HTTP and admin-approved seller; no moderation/payment bypass. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { termsAcceptance } from '../legalPolicy.js';
import {createLocalPrimary,readLocalFixture,saveLocalFixture,signInLocalAccount,runLocalSupabaseVerification,type LocalAccountCredentials} from './lib/local-supabase-harness.js';
let checks=0,stage='actual role fixtures';
try{await runLocalSupabaseVerification(async h=>{
 const check=(condition:unknown,label:string)=>{assert.ok(condition,label);checks++;};
 const service=readLocalFixture<{admin:LocalAccountCredentials}>(h,'support-browser.json');assert.ok(service);
 const admin=await signInLocalAccount(h,service.admin),owner=await createLocalPrimary(h,'chat-store-owner'),other=await createLocalPrimary(h,'chat-other-buyer');
 const nonce=crypto.randomBytes(4).toString('hex'),email='chat-seller-'+nonce+'@st.knust.edu.gh',password=crypto.randomBytes(30).toString('base64url')+'aA1!';
 const started=Date.now();
 const enrollment=await owner.session.json('/api/auth/enrollments',{kind:'seller',email,name:'Local chat seller',phone:'+233241234567',password});
 check(enrollment.status===202,'Real seller enrollment requires confirmation');
 const confirmation=await h.mail.confirmation(email,started);
 check((await owner.session.json('/api/auth/enrollments/'+enrollment.data.enrollmentId+'/verify',{code:h.providerOrigin+confirmation})).status===200,'Actual captured mail verifies the seller');
 const applied=await owner.session.json('/api/digital-market/register',{enrollmentId:enrollment.data.enrollmentId,university:'Owned local chat campus',categoryToSell:'Services',idNumber:'CHAT-'+nonce.toUpperCase(),storeName:'Owned local chat studio',certified:true,termsAcceptance:termsAcceptance(true)});
 check(applied.status===200,'Verified seller submits actual application');
 check((await admin.session.json('/api/admin/digital-market/approve-application',{id:applied.data.application.id,adminNotes:'Isolated chat-access acceptance.',privateKey:service.admin.approvalKey})).status===200,'Keyed administrator approves actual seller');
 // Primary context and Auth subject are distinct identifiers; use the actual
 // native profile relation instead of assuming they are interchangeable.
 const actualStore=(await h.db.pool.query('select s.id,s.seller_context_id from public.stores s join public.account_contexts p on p.auth_user_id=s.primary_owner_id where p.id=$1',[owner.user.id])).rows[0];
 check(!!actualStore,'Native approval created this owner’s real store');
 stage='actual chat access responses';
 const own=await owner.session.json('/api/digital-market/encryption/peer',{sellerStoreId:actualStore.id});
 check(own.status===403&&own.data?.code==='market_own_store'&&/own store/.test(own.data.error),'Own-store restriction is explicit through real HTTP/RLS');
 check(!own.data?.publicIdentity&&!own.data?.recipientId,'Own-store denial exposes no peer key or identity');
 const unavailable=await other.session.json('/api/digital-market/encryption/peer',{sellerStoreId:actualStore.id});
 check(unavailable.status===404,'Unpublished unrelated store stays private');
 const missing=await owner.session.json('/api/digital-market/encryption/peer',{sellerStoreId:crypto.randomUUID()});
 check(missing.status===404&&missing.data?.code==='market_store_unavailable','Missing store remains a distinct denial');
 check((await owner.session.json('/api/digital-market/encryption/peer',{sellerStoreId:actualStore.id,buyerId:other.user.id})).status===400,'Buyer cannot supply another identity');
 check((await h.session().json('/api/digital-market/encryption/peer',{sellerStoreId:actualStore.id})).status===401,'Anonymous peer lookup stays denied');
 const seller=await signInLocalAccount(h,{email,password,name:'Local chat seller',accountKind:'seller'});
 check((await seller.session.json('/api/digital-market/encryption/peer',{buyerId:other.user.id})).status===404,'Seller cannot enumerate an unrelated buyer key');
 check((await owner.session.json('/api/digital-market/messages',{requestId:crypto.randomUUID(),sellerStoreId:actualStore.id,content:'No plaintext may be accepted.'})).status===400,'New plaintext messages remain rejected');
 check((await h.db.pool.query('select count(*)::int as n from public.market_messages where store_id=$1',[actualStore.id])).rows[0].n===0,'Denied attempts create no message');
 const result={passed:true,checks,actualNativeAuth:true,actualCapturedEmail:true,actualRLS:true,actualAdminApproval:true,productionRecordsModified:0,providerEvidenceFabricated:0,plaintextMessagesCreated:0};
 saveLocalFixture(h,'chat-access-result.json',result);console.log(JSON.stringify(result));
});}catch(error){console.error(JSON.stringify({passed:false,checks,stage,diagnostics:'Inspect private isolated run log.'}));if(process.argv[2]==='--local-supabase-worker')throw error;process.exitCode=1;}
