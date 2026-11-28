import { useRef, useState } from 'react';
import { MAX_LANDING_PARTNERS, PARTNER_LOGO_UPLOAD_LIMIT, PARTNER_NAME_LIMIT, type LandingPartner } from '../../landingPartners';
import { landingPartnersQuery, useLandingPartners } from '../hooks/useLandingPartners';
import { queryClient } from '../lib/queryClient';

const button = 'min-h-11 rounded-xl border border-blue-200 px-3 py-2 text-sm font-semibold disabled:opacity-40';
const field = 'mt-1 block w-full min-w-0 rounded-xl border border-blue-200 bg-white/80 px-3 py-2 text-sm';
const types = ['image/jpeg', 'image/png', 'image/webp'];
const endpoint = '/api/admin/settings/partners';

function readLogo(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',', 2)[1]);
    reader.onerror = () => reject(new Error('The logo could not be read.'));
    reader.readAsDataURL(file);
  });
}

interface Props {
  settingsKey: string;
  busy: boolean;
  enrolled: boolean;
  apiFetch: (path: string, options: RequestInit) => Promise<{ success?: boolean }>;
  act: (work: () => Promise<void>) => Promise<void>;
  onSaved: (message: string) => void;
}

export default function AdminPartnersPanel({ settingsKey, busy, enrolled, apiFetch, act, onSaved }: Props) {
  const { data: partners, isError, isPending, refetch } = useLandingPartners();
  const [editing, setEditing] = useState<LandingPartner | null>(null);
  const [removing, setRemoving] = useState<LandingPartner | null>(null);
  const [name, setName] = useState('');
  const [logo, setLogo] = useState<File | null>(null);
  const [fileError, setFileError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const authorized = Boolean(settingsKey && enrolled && !busy && !isPending && !isError);
  const full = (partners?.length ?? 0) >= MAX_LANDING_PARTNERS;

  const edit = (partner: LandingPartner | null) => {
    setEditing(partner);
    setName(partner?.name || '');
    setLogo(null);
    setFileError('');
    setRemoving(null);
    if (fileInput.current) fileInput.current.value = '';
  };
  const save = async () => {
    const fileData = logo ? await readLogo(logo) : undefined;
    const result = await apiFetch(editing ? `${endpoint}/${editing.id}` : endpoint, {
      method: editing ? 'PATCH' : 'POST',
      body: JSON.stringify({ settingsKey, name, ...(logo ? { fileData, fileType: logo.type } : {}) }),
    });
    if (!result?.success) throw new Error('The partner could not be saved.');
    edit(null);
    await queryClient.invalidateQueries({ queryKey: landingPartnersQuery });
    onSaved('The landing page partner was saved.');
  };
  const remove = async (partner: LandingPartner) => {
    const result = await apiFetch(`${endpoint}/${partner.id}`, { method: 'DELETE', body: JSON.stringify({ settingsKey }) });
    if (!result?.success) throw new Error('The partner could not be removed.');
    if (editing?.id === partner.id) edit(null);
    setRemoving(null);
    await queryClient.invalidateQueries({ queryKey: landingPartnersQuery });
    onSaved('The partner was removed from the landing page.');
  };

  return <section aria-labelledby="admin-partners-title" className="space-y-4 rounded-3xl border border-blue-200 bg-white/65 p-5 sm:p-6">
    <div>
      <h4 id="admin-partners-title" className="font-bold">Landing page partners</h4>
      <p className="mt-1 text-sm text-slate-600">Add a name and logo to the “In partnership with” section. Enter your private settings key above to save changes.</p>
    </div>
    {isPending && <p role="status" className="text-sm">Loading partners…</p>}
    {isError && <p className="text-sm" role="alert">Partners could not be loaded. <button type="button" onClick={() => void refetch()} className="underline">Try again</button></p>}
    {!!partners?.length && <ul className="space-y-2">
      {partners.map(partner => <li key={partner.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-blue-200 p-2">
        <img src={partner.logoUrl} alt="" width={40} height={40} loading="lazy" className="h-10 w-10 object-contain" />
        <span className="min-w-0 flex-1 break-words text-sm font-semibold">{partner.name}</span>
        <button type="button" aria-label={`Edit ${partner.name}`} className={button} disabled={busy} onClick={() => edit(partner)}>Edit</button>
        <button type="button" aria-label={`Remove ${partner.name}`} className={`${button} text-rose-700`} disabled={busy} onClick={() => setRemoving(partner)}>Remove</button>
      </li>)}
    </ul>}
    {removing && <div className="flex flex-wrap items-center gap-2 rounded-xl border border-rose-200 p-3 text-sm">
      <p className="min-w-0 flex-1 break-words">Remove {removing.name} from the landing page?</p>
      <button type="button" className={button} disabled={busy} onClick={() => setRemoving(null)}>Cancel</button>
      <button type="button" className={`${button} text-rose-700`} disabled={!authorized} onClick={() => void act(() => remove(removing))}>Confirm removal</button>
    </div>}
    <form aria-label={editing ? 'Edit a landing page partner' : 'Add a landing page partner'} className="space-y-3 border-t border-blue-200 pt-4"
      onSubmit={event => { event.preventDefault(); if (authorized) void act(save); }}>
      <label className="block text-sm font-semibold">Partner name
        <input value={name} onChange={event => setName(event.target.value)} required maxLength={PARTNER_NAME_LIMIT} disabled={busy} className={field} />
      </label>
      <label className="block text-sm font-semibold">{editing ? 'Replace logo' : 'Partner logo'}
        <input ref={fileInput} type="file" accept={types.join(',')} required={!editing} disabled={busy} className={field}
          onChange={event => {
            const file = event.target.files?.[0];
            if (!file) return;
            if (!types.includes(file.type) || file.size > PARTNER_LOGO_UPLOAD_LIMIT) {
              event.target.value = '';
              setLogo(null);
              setFileError('Choose a JPEG, PNG or WebP image up to 5 MB.');
              return;
            }
            setLogo(file);
            setFileError('');
          }} />
      </label>
      <p className="text-xs text-slate-600">Use a transparent PNG or WebP to show the logo clearly in both themes.</p>
      {fileError && <p role="alert" className="text-sm text-rose-700">{fileError}</p>}
      {full && !editing && <p className="text-sm">Remove an existing partner to add another.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="pv-primary-action min-h-11 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-40"
          disabled={!authorized || !name.trim() || Boolean(fileError) || (!editing && (!logo || full))}>{editing ? 'Save partner' : 'Add partner'}</button>
        {editing && <button type="button" className={button} disabled={busy} onClick={() => edit(null)}>Cancel edit</button>}
      </div>
    </form>
  </section>;
}
