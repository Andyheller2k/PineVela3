import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import AdminPaymentReversals from './AdminPaymentReversals';
import AdminSettingsPanel from './AdminSettingsPanel';

const panel = 'space-y-4 rounded-3xl border border-blue-200 bg-white/70 p-5 sm:p-6';
const secondaryButton = 'inline-flex min-h-11 items-center gap-2 rounded-xl border border-blue-200 px-4 text-sm font-semibold text-blue-900 disabled:opacity-50';

export function AdminPlatformTools() {
  const { apiFetch, user } = useAuth();
  const health = useQuery({
    queryKey: ['adminData', user?.id, 'platformHealth'],
    queryFn: async ({ signal }) => {
      const status = await apiFetch('/api/database/status', { signal });
      if (status?.connected !== true || typeof status.checked_at !== 'string' || !Number.isFinite(Date.parse(status.checked_at)))
        throw new Error('Service health could not be confirmed.');
      return { checkedAt: status.checked_at as string };
    },
    retry: false,
  });
  return <div className="space-y-6">
    <section className={panel} aria-labelledby="administrator-service-health">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="administrator-service-health" className="flex items-center gap-2 text-lg font-bold"><Activity size={21} aria-hidden="true" />Service health</h2>
        <button type="button" className={secondaryButton} disabled={health.isFetching} onClick={() => void health.refetch()}>
          <RefreshCw size={16} aria-hidden="true" /> Check status
        </button>
      </div>
      {health.isPending ? <p role="status" className="text-sm">Checking the database connection…</p>
        : health.isError ? <p role="alert" className="text-sm text-rose-700">{health.error.message}</p>
          : <p className="text-sm">Database reachable. Checked {new Date(health.data.checkedAt).toLocaleString()}.</p>}
    </section>
    <AdminSettingsPanel section="platform" />
  </div>;
}

type PaymentReceipt = {
  id: string; mode: string; currency: string; purpose: string;
  netAmount: number; paidAt: string | null;
};
const paymentPurpose: Record<string, string> = {
  housing: 'Residence onboarding', activation: 'Store registration',
  subscription: 'Seller subscription', semester_fee: 'Seller fee',
};

export function AdminFinanceTools({ accountId, payments }: { accountId: string; payments?: PaymentReceipt[] }) {
  const [limit, setLimit] = useState(10);
  const receipts = payments?.filter(payment => payment.mode === 'live' && payment.paidAt);
  return <div className="space-y-6">
    {receipts && <section className={panel} aria-labelledby="admin-payment-receipts">
      <h2 id="admin-payment-receipts" className="text-lg font-bold">Recent verified receipts</h2>
      {receipts.length === 0 ? <p className="text-sm">No live receipts are available.</p> : <ul className="divide-y divide-blue-100">
        {receipts.slice(0, limit).map(payment => <li key={payment.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-3 text-sm">
          <span className="font-semibold">{paymentPurpose[payment.purpose] ?? 'Payment'}</span>
          <span className="text-slate-700">{new Date(payment.paidAt!).toLocaleDateString()}</span>
          <span className="font-bold">{payment.currency} {payment.netAmount.toLocaleString('en-GH', { minimumFractionDigits: 2 })}</span>
        </li>)}
      </ul>}
      {receipts.length > limit && <button type="button" className={secondaryButton} onClick={() => setLimit(value => value + 10)}>Show more receipts</button>}
    </section>}
    <AdminPaymentReversals key={accountId} />
    <AdminSettingsPanel section="pricing" />
  </div>;
}
