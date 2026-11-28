import { useEffect, useId, useState, type FormEvent } from 'react';
import { ImagePlus } from 'lucide-react';
import { ApiRequestError } from '../lib/api';
import { compressImageFileToLowRes } from '../lib/imageOptimizer';
import { sessionFetch } from '../lib/session';
import '../marketWishlist.css';

export const wishlistMoney = new Intl.NumberFormat('en-GH', { style: 'currency', currency: 'GHS', currencyDisplay: 'code' });
const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];

export function WishlistPhoto({ account, url, alt }: { account: string; url: string; alt: string }) {
  const [visible, setVisible] = useState(false);
  const [src, setSrc] = useState('');
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    let blobUrl = '';
    setSrc('');
    setError(false);
    void sessionFetch(url, { signal: controller.signal, cache: 'no-store', headers: { 'X-PineVela-Profile-Context': account } })
      .then(async response => {
        if (!response.ok || !response.headers.get('Content-Type')?.startsWith('image/webp')) throw new Error('Unavailable photo');
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        blobUrl = URL.createObjectURL(blob);
        setSrc(blobUrl);
      }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => { controller.abort(); if (blobUrl) URL.revokeObjectURL(blobUrl); };
  }, [url, visible, account]);
  return <div className="wishlist-photo">
    <button type="button" className="wishlist-action" aria-expanded={visible} onClick={() => setVisible(!visible)}>
      {visible ? 'Hide photo' : 'View photo'}
    </button>
    {visible && (error ? <p role="status">Photo unavailable. You can try opening it again.</p>
      : src ? <img src={src} alt={alt} decoding="async" /> : <p role="status">Loading photo…</p>)}
  </div>;
}

type FormMode = 'request' | 'offer';
type FormError = { field: string; message: string };

export function WishlistForm({ mode, onSave, onCancel }: { mode: FormMode;
  onSave: (body: Record<string, string>) => Promise<void>; onCancel: () => void }) {
  const id = useId();
  const request = mode === 'request';
  const [name, setName] = useState(''), [size, setSize] = useState('');
  const [price, setPrice] = useState(''), [details, setDetails] = useState('');
  const [photo, setPhoto] = useState<File>();
  const [error, setError] = useState<FormError>();
  const [busy, setBusy] = useState(false);
  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError(undefined);
    setBusy(true);
    try {
      const image = photo ? await compressImageFileToLowRes(photo, 640, .84) : '';
      if (photo && !/^data:image\/(?:jpeg|png|webp);base64,/.test(image)) {
        setError({ field: 'photo', message: 'Choose a valid JPEG, PNG or WebP photo.' });
        return;
      }
      if (image.length > 800_000) {
        setError({ field: 'photo', message: 'Choose a smaller photo.' });
        return;
      }
      const body: Record<string, string> = request ? { name: name.trim(), size: size.trim() } : { price: price.trim(), details: details.trim() };
      if (image) Object.assign(body, { fileType: image.slice(5, image.indexOf(';')), fileData: image });
      await onSave(body);
    } catch (err) {
      const match = err instanceof ApiRequestError && /^wishlist_(name|size|price|details|photo|text)_invalid$/.exec(err.code || '');
      const field = match ? (match[1] === 'text' ? request ? 'name' : 'details' : match[1]) : 'form';
      setError({ field, message: err instanceof Error ? err.message : 'Could not save. Please try again.' });
    } finally { setBusy(false); }
  };
  const feedback = (field: string) => error?.field === field && <p id={`${id}-${field}`} role="alert" className="wishlist-error">{error.message}</p>;
  const fieldProps = (field: string) => error?.field === field ? { 'aria-invalid': true, 'aria-describedby': `${id}-${field}` } : {};

  return <form className="wishlist-form" aria-label={request ? 'Add a wishlist request' : 'Send a wishlist offer'} onSubmit={onSubmit}>
    <fieldset disabled={busy}>
      {request ? <>
        <label>Item name<input autoComplete="off" required minLength={2} maxLength={120} value={name} onChange={e => setName(e.target.value)} {...fieldProps('name')} /></label>
        {feedback('name')}
        <label>Size or model <span>(optional)</span><input autoComplete="off" maxLength={80} value={size} onChange={e => setSize(e.target.value)} placeholder="e.g. EU 40 or 15-inch" {...fieldProps('size')} /></label>
        {feedback('size')}
      </> : <>
        <label>Price in GHS<input type="number" inputMode="decimal" min="0.01" max="1000000" step="0.01" required value={price} onChange={e => setPrice(e.target.value)} {...fieldProps('price')} /></label>
        {feedback('price')}
        <label>Offer details <span>(optional)</span><textarea rows={3} maxLength={500} value={details} onChange={e => setDetails(e.target.value)} placeholder="Condition, size or availability" {...fieldProps('details')} /></label>
        {feedback('details')}
      </>}
      <div className="wishlist-actions">
        <label className="wishlist-photo-input wishlist-action"><ImagePlus size={17} aria-hidden="true" />{photo ? 'Replace photo' : 'Add photo (optional)'}
          <input type="file" className="sr-only" accept={imageTypes.join(',')} {...fieldProps('photo')} onChange={e => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            if (!imageTypes.includes(file.type) || file.size > 12 * 1024 * 1024) {
              setError({ field: 'photo', message: 'Choose a JPEG, PNG or WebP photo up to 12 MB.' });
              return;
            }
            setPhoto(file);
            setError(old => old?.field === 'photo' ? undefined : old);
          }} />
        </label>
        {photo && <button type="button" className="wishlist-action" onClick={() => { setPhoto(undefined); setError(old => old?.field === 'photo' ? undefined : old); }}>Remove photo</button>}
      </div>
      {photo && <span className="wishlist-caption break-all">{photo.name}</span>}
      {feedback('photo')}
    </fieldset>
    {feedback('form')}
    <div className="wishlist-actions">
      <button type="submit" className="wishlist-action pv-primary-action" disabled={busy}>{busy ? 'Checking content…' : request ? 'Add request' : 'Send offer'}</button>
      <button type="button" className="wishlist-action" disabled={busy} onClick={onCancel}>Cancel</button>
    </div>
  </form>;
}
