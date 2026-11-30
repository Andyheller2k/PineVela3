import { useState } from 'react';
import { MapPin } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import CampusMeetupMapPicker from './LazyCampusMeetupMapPicker';
import DashboardOverlay from './DashboardOverlay';

export type ListingLocation = { locationName: string; latitude: number; longitude: number };

export default function ListingLocationField({ label, value, campus, onChange }: {
  label: string;
  value: ListingLocation | null;
  campus?: string;
  onChange: (location: ListingLocation) => void;
}) {
  const { apiFetch } = useAuth();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return <div data-feedback-field={label} className="space-y-2">
    <p className="text-xs font-black text-slate-800">{label} <span className="text-rose-500">*</span></p>
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
      <p className="min-w-0 flex-1 break-words text-xs font-semibold text-slate-700" aria-live="polite">
        {value?.locationName || 'Search for a landmark or drop a pin.'}
      </p>
      <button type="button" onClick={() => setOpen(true)} aria-label={label} aria-haspopup="dialog"
        className="pv-secondary-action inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-bold">
        <MapPin size={15} aria-hidden="true" />{value ? 'Change pin' : 'Select on map'}
      </button>
    </div>
    {open && <DashboardOverlay layer={250} data-market-dialog aria-label={`Choose ${label.toLowerCase()}`} onClose={close}
      className="fixed inset-0 flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-sm">
      <div className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-3xl">
        <CampusMeetupMapPicker pinOnly preferredUniversity={campus} latitude={value?.latitude} longitude={value?.longitude}
          initialLocationName={value?.locationName} onLocationSelect={onChange} onClose={close}
          searchPlaces={async (query, signal) => (await apiFetch(`/api/locations/suggestions?q=${encodeURIComponent(query)}`, { signal })).places}
          resolvePin={async (latitude, longitude, signal) => (await apiFetch(`/api/locations/reverse?lat=${latitude}&lng=${longitude}`, { signal })).places?.[0]?.label ?? null} />
      </div>
    </DashboardOverlay>}
  </div>;
}
