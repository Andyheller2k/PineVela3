import { useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useAuthCaptcha } from './AuthCaptcha';
import { safeJson } from '../lib/api';
import { sessionFetch } from '../lib/session';
import DashboardOverlay from './DashboardOverlay';

const reasons = ['I no longer use PineVela', 'Privacy concerns', 'I have another account', 'I had a problem using PineVela'];
const field = 'mt-1 block w-full rounded-xl border border-blue-200 bg-white p-3 text-sm';
const destructive = 'rounded-xl bg-rose-700 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50';

export default function AccountErasureSettings() {
  const { user, apiFetch, clearSignedOutSession } = useAuth();
  const navigate = useNavigate();
  const [open,setOpen] = useState(false);
  const [reason,setReason] = useState('');
  const [custom,setCustom] = useState('');
  const [password,setPassword] = useState('');
  const [confirmed,setConfirmed] = useState(false);
  const [busy,setBusy] = useState(false);
  const [failure,setFailure] = useState('');
  const running = useRef(false);
  const captcha = useAuthCaptcha(`account-erasure:${user?.id}`,open);
  const path = '/api/auth/account-erasure';
  const preview = useQuery<{ blockers: string[]; portals: {kind: string; status: string}[] }>({
    queryKey: ['account-erasure-preview',user?.id],
    queryFn: ({signal}) => apiFetch(path,{signal}),
    enabled: open && user?.role === 'user',
    retry: false,
    staleTime: 0,
  });
  if (user?.role !== 'user') return null;
  const close = () => {
    setOpen(false); setConfirmed(false); setReason(''); setCustom(''); setPassword(''); setFailure('');
  };
  const text = reason === 'other' ? custom.trim() : reason;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (running.current || !confirmed || !password || text.length<3 || !preview.data || preview.data.blockers.length) return;
    running.current = true;
    setBusy(true); setFailure('');
    try {
      const response = await sessionFetch(path,{
        method:'POST',
        headers:{'Content-Type':'application/json','X-PineVela-Account-Context':user!.id},
        body:JSON.stringify({reason:text,password,confirmed,captchaToken:await captcha.requireToken()}),
      });
      const data=await safeJson(response);
      if (!response.ok || !Number.isFinite(Date.parse(data.reactivationDeadline))) throw new Error(data.error || 'Could not confirm your deletion request.');
      close();
      clearSignedOutSession();
      navigate('/login',{replace:true,state:{deletionDeadline:data.reactivationDeadline}});
    } catch(error) {
      setFailure(error instanceof Error ? error.message : 'Could not request account deletion.');
    } finally {
      setPassword(''); setBusy(false); running.current=false; captcha.reset();
    }
  }

  return <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5" aria-label="Account deletion">
    <h3 className="text-lg font-bold text-slate-900">Delete account</h3>
    <p className="text-sm text-slate-600">Confirm with your password. You’ll have 30 days to reactivate your account before it is permanently deleted.</p>
    <button type="button" onClick={()=>setOpen(true)} className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800">Delete my account</button>
    {open && <DashboardOverlay aria-label="Delete your PineVela account" onClose={busy?null:close} className="flex items-center justify-center bg-slate-950/40 p-4">
      <form onSubmit={submit} className="max-h-[90dvh] w-full max-w-lg space-y-4 overflow-y-auto rounded-3xl border border-blue-200 bg-white p-5 text-slate-900">
        <h3 className="text-xl font-bold">Schedule account deletion</h3>
        <p className="text-sm">You’ll be signed out on all devices. To keep your account, sign in with your primary email and password and choose Reactivate account within 30 days.</p>
        {preview.isPending && <p role="status" className="text-sm">Checking which accounts and records are linked…</p>}
        {preview.isError && <p role="alert" className="text-sm text-red-800">{preview.error.message}</p>}
        {!!preview.data?.blockers.length && <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-semibold">These records need to be resolved before deletion.</p>
          <ul className="ml-5 list-disc">{preview.data.blockers.map(blocker=><li key={blocker}>{blocker}</li>)}</ul>
          <p className="mt-2">Contact PineVela Support for help.</p>
        </div>}
        {preview.data && !preview.data.blockers.length && <fieldset disabled={busy} className="space-y-3">
          {preview.data.portals.length > 1 && <p className="text-sm">Affected portals · {preview.data.portals.map(portal=>portal.kind==='primary'?'User':portal.kind).join(', ')}</p>}
          <label className="block text-sm font-semibold">Reason
            <select className={field} required value={reason} onChange={event=>setReason(event.target.value)}>
              <option value="">Choose a reason</option>
              {reasons.map(item=><option key={item}>{item}</option>)}
              <option value="other">Other</option>
            </select>
          </label>
          {reason==='other' && <label className="block text-sm font-semibold">Your reason
            <textarea className={field} required minLength={3} maxLength={500} value={custom} onChange={event=>setCustom(event.target.value)} />
            <span className="mt-1 block text-xs font-normal text-slate-600">PineVela keeps your reason with the deletion receipt. Leave personal details out.</span>
          </label>}
          <label className="block text-sm font-semibold">Current password
            <input className={field} type="password" required maxLength={256} autoComplete="current-password" value={password} onChange={event=>setPassword(event.target.value)} />
          </label>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" required checked={confirmed} onChange={event=>setConfirmed(event.target.checked)} />
            I understand that my account and personal data will be permanently deleted after 30 days.
          </label>
        </fieldset>}
        {captcha.widget}
        {failure && <p role="alert" className="text-sm text-red-800">{failure}</p>}
        <div className="flex flex-wrap gap-2">
          {preview.data && !preview.data.blockers.length && <button type="submit" className={destructive} disabled={busy || !confirmed || text.length<3 || !password}>
            {busy?'Confirming…':'Schedule deletion'}
          </button>}
          <button type="button" disabled={busy} className="rounded-xl border border-blue-200 px-4 py-3 text-sm font-semibold" onClick={close}>Cancel</button>
        </div>
      </form>
    </DashboardOverlay>}
  </section>;
}
