import { useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext';
import { safeJson } from '../lib/api';
import { authorizeManagerAction, sessionFetch } from '../lib/session';
import MapLocationSelector from './MapLocationSelector';

type Property = { name: string; location: string; latitude: string | number; longitude: string | number;
  landmark?: string; description?: string; managerVerificationNotes?: string };

export default function ManagerResidenceVerification({ property, onSubmitted, onBack }: {
  property: Property | null; onSubmitted: () => void; onBack: () => void;
}) {
  const { user } = useAuth();
  const [name, setName] = useState(property?.name || '');
  const [address, setAddress] = useState(property?.location || '');
  const [point, setPoint] = useState(property ? { lat: Number(property.latitude), lng: Number(property.longitude) } : undefined);
  const [landmark, setLandmark] = useState(property?.landmark || '');
  const [description, setDescription] = useState(property?.description || '');
  const [accredited, setAccredited] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const field = 'mt-1 w-full rounded-xl border border-blue-200 bg-white px-3 py-2.5 text-sm';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    if (!point) { setError('Mark the residence on the map.'); return; }
    if (!user?.id) { setError('Sign in to your manager account again.'); return; }
    submitting.current = true;
    setSaving(true);
    setError('');
    try {
      const response = await authorizeManagerAction(key => sessionFetch('/api/manager/residence-verification', {
        method: 'POST',
        headers: { 'Content-Type':'application/json', 'X-PineVela-Profile-Context': user.id, 'X-PineVela-Manager-Key':key },
        body: JSON.stringify({ hostelName: name, location: address, latitude: point.lat, longitude: point.lng,
          landmark, description, knustAccreditedConfirmed: accredited }),
      }), 'request this residence inspection');
      const result = await safeJson(response);
      if (!response.ok || result.success !== true) throw new Error(result.error || 'Could not submit the inspection request.');
      onSubmitted();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not submit the inspection request.');
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return <form data-pv-onboarding aria-label="Register residence for inspection" onSubmit={submit}
    className="mx-auto max-w-3xl space-y-5 rounded-3xl border border-blue-200 bg-white p-5 shadow-lg sm:p-8">
    <div>
      <h2 className="text-xl font-black text-slate-900">{property ? 'Update inspection details' : 'Register residence'}</h2>
      <p className="mt-2 text-sm text-slate-600">Request a physical inspection. Once PineVela approves it, you can add photos and configure rooms.</p>
    </div>
    {property?.managerVerificationNotes && <p role="status" className="rounded-xl bg-blue-50 p-3 text-sm">{property.managerVerificationNotes}</p>}
    <fieldset disabled={saving} className="space-y-4">
      <label className="block text-sm font-semibold">Residence name
        <input className={field} required maxLength={200} value={name} onChange={event => setName(event.target.value)} />
      </label>
      <label className="block text-sm font-semibold">Street address
        <input className={field} required minLength={4} maxLength={600} value={address} onChange={event => setAddress(event.target.value)} />
      </label>
      <MapLocationSelector latitude={point?.lat ?? 6.6745} longitude={point?.lng ?? -1.5716} initialAddressHint={property?.location}
        disabled={saving} onLocationChange={data => {
          setPoint({ lat: data.lat, lng: data.lng });
          if (data.formattedAddress) setAddress(data.formattedAddress);
          setError('');
        }} />
      <label className="block text-sm font-semibold">Nearby landmark
        <input className={field} maxLength={200} value={landmark} onChange={event => setLandmark(event.target.value)} />
      </label>
      <label className="block text-sm font-semibold">Description
        <textarea className={field} maxLength={4000} value={description} onChange={event => setDescription(event.target.value)} />
      </label>
      <label className="flex items-start gap-2 text-sm font-medium">
        <input type="checkbox" required checked={accredited} onChange={event => setAccredited(event.target.checked)} className="mt-1" />
        <span>I confirm this residence is in Kumasi and accredited or registered to house KNUST students.</span>
      </label>
    </fieldset>
    {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
    <div className="flex flex-wrap gap-3">
      <button type="submit" disabled={saving} className="pv-onboarding-action min-h-11 rounded-xl px-5 font-bold">{saving ? 'Submitting…' : 'Request inspection'}</button>
      <button type="button" disabled={saving} onClick={onBack} className="min-h-11 rounded-xl border border-blue-200 px-4 text-sm font-bold">Back to Property Status</button>
    </div>
  </form>;
}
