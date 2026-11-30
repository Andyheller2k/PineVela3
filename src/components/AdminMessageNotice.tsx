import { timeoutSignal } from '../lib/abortSignals';
import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, XCircle, Info, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { currentSessionGeneration, sessionFetch } from '../lib/session';
import { useNotifications } from '../context/NotificationContext';
import DashboardOverlay from './DashboardOverlay';
export default function AdminMessageNotice() {
  const { user } = useAuth();
  return user?.id ? <MessageNotice key={`${user.role}:${user.id}:${currentSessionGeneration()}`} accountId={user.id} /> : null;
}
function MessageNotice({ accountId }: { accountId: string }) {
  const { accountNotices } = useNotifications();
  const [acknowledged, setAcknowledged] = useState(() => new Set<string>());
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const notice = accountNotices.adminMessages?.find(item => !acknowledged.has(item.id));
  if (!notice) return null;
  const close = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const response = await sessionFetch(`/api/admin-messages/${encodeURIComponent(notice.id)}/ack`, {
        method: 'POST', signal: timeoutSignal(15000), headers: { 'X-PineVela-Account-Context': accountId },
      });
      if (!response.ok) throw new Error('Message acknowledgement failed.');
      if (mounted.current) setAcknowledged(previous => new Set([...previous, notice.id]));
    } catch { if (mounted.current) setError('Could not acknowledge this message. Try again.'); }
    finally { if (mounted.current) setBusy(false); }
  };
  const denied = ['error', 'danger', 'denied'].includes(notice.type || '');
  const Icon = notice.type === 'success' ? CheckCircle2 : denied ? XCircle : Info;
  return (
    <DashboardOverlay aria-label="Message from PineVela Team" onClose={close} className="flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg space-y-4 rounded-3xl border border-blue-200 bg-white p-6 text-slate-900 shadow-2xl">
        <div className="flex items-start gap-3">
          <Icon className={notice.type === 'success' ? 'text-emerald-600' : denied ? 'text-red-600' : 'text-blue-600'} />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold">PineVela Team</p>
            <h3 className="break-words text-lg font-bold">{notice.title}</h3>
          </div>
          <button disabled={busy} aria-label="Close message" onClick={close}><X size={20} /></button>
        </div>
        <p className="whitespace-pre-wrap text-sm text-slate-700">{notice.message}</p>
        <p className="text-xs text-slate-500">This message remains in your Notifications tab.</p>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button disabled={busy} onClick={close} className="rounded-xl bg-blue-600 px-4 py-2 font-bold text-white">{busy ? 'Saving…' : 'Got it'}</button>
      </div>
    </DashboardOverlay>
  );
}
