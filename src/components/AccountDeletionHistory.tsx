import { useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { administratorTitle } from '../lib/administratorTitles';
import { safeJson } from '../lib/api';
import { sessionFetch } from '../lib/session';
import DashboardOverlay from './DashboardOverlay';

type Decision = 'approved' | 'rejected' | 'erase';
type Receipt = {
  id: string;
  mode: 'admin' | 'self';
  targetKind: string;
  targetName?: string;
  portals?: string[];
  reason: string;
  state: string;
  requestedAt: string;
  deadline: string;
  decidedAt?: string;
  deletedAt?: string;
  issue?: string;
  founderConfirmed: boolean;
  votes: { slot: number; own: boolean; decision: string; at: string }[];
};
const stateLabels: Record<string,string> = {
  review:'In review', scheduled:'Scheduled', rejected:'Declined', expired:'Review closed',
  reactivated:'Reactivated', superseded:'Replaced by administrator deletion', cleaning:'Removing photographs', deleted:'Deleted',
};
const actionLabels: Record<Decision,string> = { approved:'Approve deletion', rejected:'Decline deletion', erase:'Permanently erase account' };
const date = (value: string) => new Date(value).toLocaleString();
const control = 'rounded-xl border border-blue-200 px-3 py-2 text-sm font-semibold disabled:opacity-50';
const root = '/api/admin/account-erasure';

function downloadReceipt(receipt: Receipt) {
  const {id,mode,targetKind,reason,requestedAt,deletedAt,founderConfirmed,votes}=receipt;
  const contents = {id,mode,targetKind,reason,requestedAt,deletedAt,founderConfirmed,
    votes:votes.map(({slot,decision,at})=>({slot,decision,at}))};
  const url = URL.createObjectURL(new Blob([JSON.stringify(contents,null,2)+'\n'],{type:'application/json'}));
  const link = document.createElement('a');
  link.href=url; link.download=`pinevela-account-deletion-${id}.json`; link.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export default function AccountDeletionHistory({ onApplied }: { onApplied: () => void }) {
  const { user, apiFetch } = useAuth();
  const [after,setAfter]=useState<string | null>(null);
  const [reference,setReference]=useState('');
  const [referenceInput,setReferenceInput]=useState('');
  const [pending,setPending]=useState<{entry:Receipt;decision:Decision} | null>(null);
  const [key,setKey]=useState('');
  const [notice,setNotice]=useState('');
  const [failure,setFailure]=useState('');
  const [busy,setBusy]=useState(false);
  const running=useRef(false);
  const history=useQuery<{ entries: Receipt[]; next: string | null; founder: boolean; ready: boolean }>({
    queryKey:['account-deletion-history',user?.id,after,reference],
    queryFn:({signal})=>apiFetch(root+(reference?'?reference='+encodeURIComponent(reference):after?'?after='+encodeURIComponent(after):''),{signal}),
    enabled:user?.role==='admin',
    retry:false,
  });
  const choose=(entry:Receipt,decision:Decision)=>{
    setKey('');setFailure('');setNotice('');setPending({entry,decision});
  };
  async function confirm(event:FormEvent) {
    event.preventDefault();
    if (!pending || !key || running.current) return;
    running.current=true;setBusy(true);setFailure('');
    try {
      const response=await sessionFetch(root+'/'+encodeURIComponent(pending.entry.id)+'/decision',{
        method:'POST',
        headers:{'Content-Type':'application/json','X-PineVela-Account-Context':user!.id},
        body:JSON.stringify({decision:pending.decision,privateKey:key,
          ...(pending.decision==='erase'?{confirmation:'ERASE APPROVED ACCOUNT'}:{})}),
      });
      const result=await safeJson(response);
      if (!response.ok || typeof result.message!=='string') throw new Error(result.error || 'Could not confirm this decision.');
      setNotice(result.message);setPending(null);
      await history.refetch();
      if (pending.decision!=='approved') onApplied();
    } catch(error) {
      setFailure(error instanceof Error?error.message:'Could not confirm this decision.');
    } finally {setKey('');setBusy(false);running.current=false;}
  }

  return <section aria-label="Account Deletion History" className="space-y-4 rounded-3xl border border-blue-200 bg-white/70 p-5 text-slate-900">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-lg font-bold">Account Deletion History</h3>
      <button type="button" className={control} onClick={()=>void history.refetch()} disabled={history.isFetching}>Refresh</button>
    </div>
    <form className="flex flex-wrap items-center gap-2" onSubmit={event=>{event.preventDefault();setAfter(null);setReference(referenceInput.trim());}}>
      <input aria-label="Case reference" placeholder="Case reference" required maxLength={36}
        pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
        value={referenceInput} onChange={event=>setReferenceInput(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-blue-200 bg-white px-3 py-2 text-sm" />
      <button className={control}>Find case</button>
      {reference&&<button type="button" className={control} onClick={()=>{setReference('');setReferenceInput('');}}>Show all</button>}
    </form>
    {history.isPending&&<p role="status" className="text-sm">Loading deletion requests…</p>}
    {history.isError&&<p role="alert" className="text-sm text-red-800">{history.error.message}</p>}
    {notice&&<p role="status" className="rounded-xl bg-blue-50 p-3 text-sm">{notice}</p>}
    {history.data?.entries.length===0&&<p className="text-sm text-slate-600">{reference?'No deletion case matches this reference.':'No deletion requests yet.'}</p>}
    {history.data?.entries.map(entry=>{
      const count=entry.votes.filter(vote=>vote.decision==='approved').length;
      const open=entry.state==='review';
      return <article key={entry.id} className="space-y-2 rounded-2xl border border-blue-100 bg-white/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="min-w-0 break-words font-bold">{entry.targetName || (entry.mode==='self'?'Self-service deletion':'Administrator deletion')}</h4>
          <span className="rounded-full bg-blue-50 px-2 py-1 text-xs font-semibold">{stateLabels[entry.state]}</span>
        </div>
        <p className="break-words text-sm">{entry.reason}</p>
        <p className="break-all text-xs text-slate-600">Case reference {entry.id}</p>
        <p className="text-xs text-slate-600">Requested {date(entry.requestedAt)}{entry.deletedAt?` · Deleted ${date(entry.deletedAt)}`:''}</p>
        {entry.state==='scheduled'&&<p className="text-xs text-slate-600">Reactivation deadline {date(entry.deadline)}</p>}
        {open&&<>
          <p className="text-sm">{count} of 2 required approvals · Expires {date(entry.deadline)}</p>
          <p className="text-sm capitalize">Affected portals · {entry.portals?.join(', ')}</p>
          <ul className="space-y-1 text-xs text-slate-600">
            {entry.votes.map(vote=><li key={vote.slot}>{administratorTitle(vote.slot)} · {vote.decision} on {date(vote.at)}</li>)}
          </ul>
          {history.data.ready&&<div className="flex flex-wrap gap-2">
            {!entry.votes.some(vote=>vote.own)&&<>
              <button type="button" className={control} onClick={()=>choose(entry,'approved')}>Approve</button>
              <button type="button" className={control} onClick={()=>choose(entry,'rejected')}>Decline</button>
            </>}
            {count>=2&&history.data.founder&&<button type="button" className={control+' bg-rose-50 text-rose-800'} onClick={()=>choose(entry,'erase')}>Review permanent erasure</button>}
          </div>}
        </>}
        {entry.issue&&<p role="status" className="text-sm text-amber-800">{entry.issue}</p>}
        {entry.state==='deleted'&&<button type="button" className={control} onClick={()=>downloadReceipt(entry)}>Download receipt</button>}
      </article>;
    })}
    {(after || history.data?.next)&&<div className="flex gap-2">
      {after&&<button type="button" className={control} onClick={()=>setAfter(null)}>Newest requests</button>}
      {history.data?.next&&<button type="button" className={control} onClick={()=>setAfter(history.data!.next)}>Older requests</button>}
    </div>}
    {pending&&<DashboardOverlay aria-label={actionLabels[pending.decision]} onClose={busy?null:()=>setPending(null)} className="flex items-center justify-center bg-slate-950/40 p-4">
      <form onSubmit={confirm} className="w-full max-w-lg space-y-4 rounded-3xl border border-blue-200 bg-white p-5 text-slate-900">
        <h3 className="text-xl font-bold">{actionLabels[pending.decision]}</h3>
        <p className="break-words text-sm">{pending.entry.targetName || 'Selected account'}{pending.entry.portals?.length?` · ${pending.entry.portals.join(', ')}`:''}</p>
        {pending.decision==='erase'&&<p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">
          This permanently removes the Supabase sign-in and owned PineVela data. Any linked digital room access ends and its claimed key is replaced. Account Deletion History keeps a receipt.
        </p>}
        <label className="block text-sm font-semibold">Your private approval key
          <input type="password" required autoComplete="off" maxLength={128} disabled={busy} value={key}
            onChange={event=>setKey(event.target.value)} className="mt-1 w-full rounded-xl border border-blue-200 bg-white p-3" />
        </label>
        {failure&&<p role="alert" className="text-sm text-red-800">{failure}</p>}
        <div className="flex flex-wrap gap-3">
          <button className={control+(pending.decision==='erase'?' bg-rose-700 text-white':' bg-blue-900 text-white')} disabled={busy || !key}>{busy?'Saving…':actionLabels[pending.decision]}</button>
          <button type="button" className={control} disabled={busy} onClick={()=>{setPending(null);setKey('');}}>Cancel</button>
        </div>
      </form>
    </DashboardOverlay>}
  </section>;
}
