import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { administratorTitle } from '../lib/administratorTitles';
import { sessionFetch } from '../lib/session';
import { safeJson } from '../lib/api';
import { ACCOUNT_FEATURES } from '../../accountFeatures';
import { ACCOUNT_ALREADY_UNDER_REVIEW, accountAlreadyUnderReview, type PendingAccountReview } from '../../accountReviewLabels';
import { useAdminGovernance } from './AdminGovernancePanel';
import DashboardOverlay from './DashboardOverlay';

const field='mt-1 w-full rounded-xl border border-blue-200 bg-white px-3 py-3 text-sm text-slate-900';
const button='rounded-xl bg-blue-700 px-4 py-3 text-sm font-semibold text-white disabled:opacity-40 disabled:cursor-not-allowed';
const emailActionLabels: Record<string,string> = {'block-email':'Block email registrations','allow-email':'Allow email registrations'};
export default function SupabaseAccountModerationPanel({target,onClose,onApplied}:{target:any;onClose:()=>void;onApplied:()=>void}) {
  const {user,apiFetch}=useAuth(),{data,error:loadError,isPending,refetch}=useAdminGovernance();
  const mounted=useRef(true),running=useRef(false);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const [busy,setBusy]=useState(false),[failure,setFailure]=useState(''),[notice,setNotice]=useState('');
  const [reviewConflict, setReviewConflict] = useState('');
  const [privateKey,setPrivateKey]=useState(''),[action,setAction]=useState('ban'),[reason,setReason]=useState('');
  const [amount,setAmount]=useState('24'),[unit,setUnit]=useState('hours'),[features,setFeatures]=useState<string[]>([]);
  const [finalId,setFinalId]=useState(''),[rejection,setRejection]=useState(''),[applyId,setApplyId]=useState('');
  const keyedAdministratorCount=data?.members?.filter((member:any)=>member.active&&member.keyEnrolled).length??0;
  const ready=data?.members?.length===5&&keyedAdministratorCount===5;
  const founder=data?.currentId===data?.mainId,protectedTarget=target?.role==='admin';
  const erasure=action==='delete';
  const deletionReady=keyedAdministratorCount>=2 && data?.members?.some((member:any)=>member.active&&member.keyEnrolled&&member.id===data.mainId);
  const deletionPreview=useQuery<{blockers:string[];portals:{kind:string;status:string}[];activeRooms?:number;pendingReview?:PendingAccountReview|null}>({
    queryKey:['account-erasure-admin-preview',user?.id,target?.id],
    queryFn:({signal})=>apiFetch('/api/admin/account-erasure/preview/'+encodeURIComponent(target.id),{signal}),
    enabled:!!target&&!protectedTarget&&erasure&&!target.pendingReview,
    staleTime:0,
    retry:false,
  });
  const existingReview: PendingAccountReview | null = target?.pendingReview ?? (erasure ? deletionPreview.data?.pendingReview ?? null : null);
  const reviewMessage = reviewConflict || (existingReview ? accountAlreadyUnderReview(existingReview) : '');
  const canSubmitReview=(erasure ? deletionReady && deletionPreview.isSuccess && !deletionPreview.isFetching && deletionPreview.data.blockers.length===0 : ready)
    && !busy&&!protectedTarget&&!reviewMessage&&Boolean(privateKey)&&reason.trim().length>=3&&(action!=='restrict'||features.length>0);
  async function act(path:string,body:any,close=false) {
    if(running.current)return;running.current=true;setBusy(true);setFailure('');setNotice('');
    try {
      const endpoint=erasure&&close?'/api/admin/account-erasure':'/api/admin/governance/accounts'+path;
      const response=await sessionFetch(endpoint,{method:'POST',
        headers:{'Content-Type':'application/json','X-PineVela-Account-Context':user!.id},body:JSON.stringify({...body,privateKey})});
      const result=await safeJson(response);
      if(!mounted.current)return;
      if(response.status===409 && result.code===ACCOUNT_ALREADY_UNDER_REVIEW) {
        setReviewConflict(result.error || 'This account is already under review.');
        void onApplied();
        return;
      }
      if(!response.ok)throw new Error(result.error||'The review could not be saved.');
      if(result.success!==true)throw new Error('Account review could not be confirmed. Refresh before retrying.');
      setNotice(result.message);setFinalId('');setRejection('');setApplyId('');
      await Promise.all([refetch(), onApplied()]);
      if(mounted.current&&close)onClose();
    }catch(err:any){if(mounted.current)setFailure(err.message||'The review could not be saved.');}
    finally{running.current=false;if(mounted.current){setPrivateKey('');setBusy(false);}}
  }
  const keyInput=(disabled=false)=><label className="block text-sm font-semibold">Your private approval key<input required disabled={disabled} type="password" autoComplete="off" maxLength={128} value={privateKey} onChange={e=>setPrivateKey(e.target.value)} className={field}/><span className="mt-1 block text-xs font-normal text-slate-600">Use your own approval key, separate from the settings key. It is cleared after every request.</span></label>;
  const proposals=data?.accountProposals||[];
  return <section aria-label="Account approvals" className="space-y-4 rounded-3xl border border-blue-200 bg-white/70 p-5 text-slate-900 backdrop-blur-xl">
    <h3 className="text-lg font-bold">Account proposals and approvals</h3>
    <p className="text-sm text-slate-600">Five administrators must approve, including the main administrator. Approval alone changes no account.</p>
    <p role="status" className="rounded-xl bg-blue-50 p-3 text-sm text-blue-900">After five approvals, the main administrator must confirm the final policy with their own approval key. Account deletion uses a separate review.</p>
    {!ready&&!isPending&&<p className="text-sm text-amber-900">Five active administrators must enroll their own approval keys before a review can proceed.</p>}
    {isPending&&<p role="status">Loading account reviews…</p>}
    {loadError&&<p role="alert" className="text-red-800">{loadError.message}</p>}
    {notice&&<p role="status" className="rounded-xl bg-blue-50 p-3 text-sm">{notice}</p>}
    {failure&&!target&&<p role="alert" className="text-red-800">{failure}</p>}
    <fieldset disabled={busy} className="space-y-4">
      {!target&&proposals.some((p:any)=>p.status==='pending'||founder&&p.status==='approved')&&keyInput()}
      {!isPending&&!loadError&&!proposals.length&&<p className="text-sm text-slate-600">No account reviews have been submitted.</p>}
      {proposals.map((p:any)=><article key={p.id} className="space-y-3 rounded-2xl border border-blue-100 bg-white/70 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2"><h4 className="break-words font-semibold capitalize">{p.portalOnly?'Close unassigned manager portal':emailActionLabels[p.action] ?? p.action} · {p.targetName}</h4><span className="text-xs font-bold uppercase text-blue-700">{p.status}</span></div>
        {p.registrationEmail&&<p className="break-all text-sm">Verified email · {p.registrationEmail}</p>}
        <p className="break-all text-xs text-slate-600">Case reference {p.id}</p>
        <p className="break-all text-xs text-slate-600">{p.targetRole} · Account ID: {p.targetId}</p><p className="break-words text-sm">{p.reason}</p>
        {p.duration&&<p className="text-sm">Proposed ban: {p.duration.amount} {p.duration.unit}, starting only if applied.</p>}
        {p.features.length>0&&<p className="text-sm">Proposed restrictions: {p.features.map((f:keyof typeof ACCOUNT_FEATURES)=>ACCOUNT_FEATURES[f]).join(', ')}.</p>}
        {p.portalOnly&&<p className="text-sm">Own manager request verified. Closure retains the verified login, other portals, history and current registration restrictions.</p>}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-2">
          {p.roster.map((m:any)=><p key={m.id} className="min-w-0 break-words rounded-xl bg-blue-50 p-3 text-xs">
            <strong className="block">{m.name}</strong>
            <span className="block text-slate-700">{administratorTitle(m.slot)}</span>
            <span className="mt-1 block font-semibold capitalize">{p.votes.find((v:any)=>v.id===m.id)?.decision||'Awaiting approval'}</span>
          </p>)}
        </div>
        <p className="text-xs text-slate-600">Review expires {new Date(p.expiresAt).toLocaleString()}</p>
        {p.appliedAt&&<p className="text-sm">Applied {new Date(p.appliedAt).toLocaleString()}.</p>}
        {p.finalRejectionReason&&<p className="break-words text-sm text-rose-800">Final rejection by the main administrator: {p.finalRejectionReason}</p>}
        {p.status==='pending'&&!p.votes.some((v:any)=>v.id===data.currentId)&&<div className="flex flex-wrap gap-3">
          <button type="button" className={button} disabled={!ready||!privateKey} onClick={()=>act('/'+p.id+'/vote',{decision:'approved'})}>Approve review</button>
          <button type="button" className={button+' !bg-rose-700'} disabled={!ready||!privateKey} onClick={()=>act('/'+p.id+'/vote',{decision:'rejected'})}>Reject review</button>
        </div>}
        {p.status==='approved'&&founder&&<>
          {p.applicationAvailable&&<button type="button" className={button} disabled={!ready||!privateKey} onClick={()=>{setApplyId(p.id);setFinalId('');}}>Review final application</button>}
          {applyId===p.id&&<div role="group" aria-label="Confirm account policy" className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm">
            <p>{p.portalOnly?`Close only ${p.targetName}’s unassigned manager portal? Its manager sessions end. Verified login, other portals, history and registration restrictions remain.`:emailActionLabels[p.action]?`${emailActionLabels[p.action]} for ${p.registrationEmail}? This applies to new registrations using that verified address.`:`Apply ${p.action} to ${p.targetName} and its linked accounts? Bans and restorations require affected accounts to sign in again.`}</p>
            <div className="flex flex-wrap gap-3"><button type="button" className={button} disabled={!ready||!privateKey} onClick={()=>void act('/'+p.id+'/apply',{confirmation:'APPLY ACCOUNT POLICY'})}>Confirm application</button>
              <button type="button" className={button+' !bg-slate-600'} onClick={()=>setApplyId('')}>Cancel</button></div>
          </div>}
          <button type="button" className={button+' !bg-rose-700'} disabled={!ready} onClick={()=>{setFinalId(p.id);setRejection('');setApplyId('');}}>Review final rejection</button>
          {finalId===p.id&&<form className="space-y-3" onSubmit={e=>{e.preventDefault();void act('/'+p.id+'/final-reject',{reason:rejection});}}>
            <label className="block text-sm">Final rejection reason<textarea required minLength={3} maxLength={500} value={rejection} onChange={e=>setRejection(e.target.value)} className={field}/></label>
            <button className={button+' !bg-rose-700'} disabled={!privateKey||rejection.trim().length<3}>Confirm final rejection</button>
            <button type="button" className="ml-3 rounded-xl border border-blue-200 px-4 py-3 text-sm" onClick={()=>setFinalId('')}>Cancel</button>
          </form>}</>}
      </article>)}
    </fieldset>
    {target&&<DashboardOverlay aria-label="Propose account review" onClose={busy?null:onClose} className="flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-sm">
      <form className="max-h-[90dvh] w-full max-w-xl space-y-4 overflow-y-auto rounded-3xl border border-blue-200 bg-white p-6 text-slate-900 shadow-2xl" onSubmit={e=>{
        e.preventDefault();
        if(!canSubmitReview)return;
        void act('',erasure ? {targetId:target.id,reason} : {targetId:target.id,targetRole:target.role,action,reason,features:action==='restrict'?features:[],duration:action==='ban'?{amount:Number(amount),unit}:null},true);
      }}>
        <h3 className="break-words text-xl font-bold">Account review · {target.name}</h3>
        {protectedTarget?<p>Administrator accounts use the membership controls in Admin Approvals.</p>:reviewMessage?
          <div role="alert" className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
            <p className="font-semibold">Account under review</p><p>{reviewMessage}</p>
          </div>:<fieldset disabled={busy} className="space-y-4">
          {!erasure&&!ready&&<p role="status" className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
            {isPending ? 'Checking administrator approval readiness. You can prepare the review below.'
              : loadError ? 'Could not check administrator approval readiness. You can prepare the review below while the app retries.'
              : `${keyedAdministratorCount} of 5 active administrators have enrolled approval keys. You can prepare the review now. Submission requires all five.`}
          </p>}
          <label className="block text-sm">Proposed action<select value={action} onChange={e=>{setAction(e.target.value);setFeatures([]);}} className={field}><option value="ban">Timed ban</option><option value="restrict">Restrict selected features</option><option value="restore">Restore access</option><option value="delete">Delete account</option>{Object.entries(emailActionLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
          {emailActionLabels[action]&&<p className="rounded-xl bg-blue-50 p-3 text-sm text-blue-900">This applies to new registrations using the account’s verified email. A block remains active until admins approve lifting it.</p>}
          {erasure&&<div className="space-y-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            <p>Two administrators must approve with their own keys. The founder then confirms permanent erasure in Account Deletion History.</p>
            {!deletionReady&&<p>The founder and at least one other administrator need enrolled approval keys.</p>}
            {deletionPreview.isPending&&<p role="status">Checking linked records…</p>}
            {deletionPreview.isError&&<p role="alert">{deletionPreview.error.message}</p>}
            {deletionPreview.data&&<p className="capitalize">Affected portals · {deletionPreview.data.portals.map(portal=>portal.kind==='primary'?'User':portal.kind).join(', ')}</p>}
            {!!deletionPreview.data?.activeRooms&&<p>Deletion ends the linked digital room access and replaces the claimed room key.</p>}
            {!!deletionPreview.data?.blockers.length&&<>
              <p className="font-semibold">Why this account cannot be erased yet</p>
              <ul className="ml-5 list-disc">{deletionPreview.data.blockers.map(blocker=><li key={blocker}>{blocker}</li>)}</ul>
            </>}
          </div>}
          {action==='ban'&&<div className="grid grid-cols-2 gap-3"><label className="text-sm">Duration<input required type="number" min={1} step={1} value={amount} onChange={e=>setAmount(e.target.value)} className={field}/></label><label className="text-sm">Unit<select value={unit} onChange={e=>setUnit(e.target.value)} className={field}>{['hours','days','weeks','months','years'].map(u=><option key={u}>{u}</option>)}</select></label></div>}
          {action==='restrict'&&<fieldset className="space-y-2"><legend className="mb-2 text-sm font-semibold">Features to restrict</legend>{Object.entries(ACCOUNT_FEATURES).map(([f,label])=><label key={f} className="flex items-center gap-3 py-2 text-sm"><input type="checkbox" checked={features.includes(f)} onChange={e=>setFeatures(old=>e.target.checked?[...old,f]:old.filter(v=>v!==f))}/>{label}</label>)}</fieldset>}
          <label className="block text-sm">Reason<textarea required minLength={3} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)} className={field}/><span className="mt-1 block text-xs text-slate-600">PineVela emails this reason to the account holder if the action takes effect.</span></label>
          {keyInput(erasure ? !deletionReady : !ready)}
          <p className="text-xs text-slate-600">{action==='ban'?'A month is 30 days and a year is 365 days. ':''}Submitting starts the review.</p>
          <button className={button} disabled={!canSubmitReview}>{busy?'Saving…':erasure?'Submit for two-admin review':'Submit for five-admin review'}</button>
        </fieldset>}
        {failure&&<p role="alert" className="text-red-800">{failure}</p>}
        <button type="button" disabled={busy} onClick={onClose} className="rounded-xl border border-blue-200 px-4 py-3 text-sm">Close</button>
      </form>
    </DashboardOverlay>}
  </section>;
}
