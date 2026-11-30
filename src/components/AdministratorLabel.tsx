import { BadgeCheck } from 'lucide-react';
import { administratorTitle } from '../lib/administratorTitles';

export default function AdministratorLabel({ slot, name }: { slot?: number; name?: string }) {
  const title = administratorTitle(slot);
  return <span className="grid min-w-0 gap-0.5">
    <span className="flex min-w-0 items-center gap-1.5 font-bold">
      <span className="min-w-0 [overflow-wrap:anywhere]">{name || title}</span>
      <BadgeCheck aria-label="Verified administrator" role="img" className="h-4 w-4 shrink-0 fill-emerald-50 text-emerald-600" />
    </span>
    {name && <span className="text-xs font-semibold leading-snug text-slate-700">{title}</span>}
  </span>;
}
