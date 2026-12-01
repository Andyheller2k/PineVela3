import { MARKET_OFFER_DAYS, MARKET_OFFER_KINDS, marketOfferLabels, type MarketOfferKind } from '../../marketOffers';
import { optimizeImageDisplayUrl } from '../lib/imageOptimizer';
import MarketPhotoUpload from './MarketPhotoUpload';

export type MarketOfferDraft = {
  kind: MarketOfferKind;
  title: string;
  details: string;
  photoUrl: string;
  regularPrice: string;
  days: number;
};
export const emptyMarketOffer: MarketOfferDraft = { kind: 'discount', title: '', details: '', photoUrl: '', regularPrice: '', days: 7 };

export function marketOfferPayload(draft: MarketOfferDraft) {
  return {
    ...draft, title: draft.title.trim(), details: draft.details.trim(),
    regularPrice: draft.kind === 'discount' ? Number(draft.regularPrice) : null,
  };
}

export function offerFieldError(draft: MarketOfferDraft, price: number | undefined) {
  if (draft.kind === 'discount') {
    const regularPrice = Number(draft.regularPrice);
    if (!Number.isFinite(regularPrice) || regularPrice <= (price ?? 0) || regularPrice >= 1e10
      || Number(regularPrice.toFixed(2)) !== regularPrice) {
      return { label: 'Regular price', message: 'Enter a regular price higher than the reduced listing price, with at most two decimal places.' };
    }
  }
  if (draft.title.trim().length < 3) return { label: 'Offer title', message: 'Enter at least 3 characters for the offer title.' };
  if (draft.details.trim().length < 10) return { label: 'Offer details', message: 'Describe the offer in at least 10 characters.' };
  if (!draft.photoUrl) return { label: 'Offer photograph (required)', message: 'Upload a photograph for this offer.' };
  return null;
}

export default function MarketOfferFields({ draft, onChange, price, premium, onUpgrade, onBusy, newListing, listingPhoto }: {
  draft: MarketOfferDraft;
  onChange: (changes: Partial<MarketOfferDraft>) => void;
  price?: number;
  premium: boolean;
  onUpgrade: () => void;
  onBusy: (busy: boolean) => void;
  newListing?: boolean;
  listingPhoto?: string;
}) {
  const minimumRegularPrice = price !== undefined && Number.isFinite(price) ? (Math.round(price * 100) + 1) / 100 : .01;
  return <>
    <label>Offer type
      <select aria-label="Offer type" value={draft.kind} onChange={event => {
        const kind = event.target.value as MarketOfferKind;
        if (kind === 'spotlight' && !premium) { onUpgrade(); return; }
        onChange({ kind });
      }}>
        {MARKET_OFFER_KINDS.map(kind => <option key={kind} value={kind}>
          {marketOfferLabels[kind]}{kind === 'spotlight' && !premium ? ' (Pine Star or Pro)' : ''}
        </option>)}
      </select>
    </label>
    {draft.kind === 'discount' && <label>Regular price
      <input aria-label="Regular price" required type="number" min={minimumRegularPrice}
        max="9999999999.99" step="0.01" inputMode="decimal" value={draft.regularPrice}
        onChange={event => onChange({ regularPrice: event.target.value })} />
      <small>{newListing ? 'Enter the reduced price in the listing or the selected service price option.' : 'Set the reduced price on the listing first. The offer uses that price when people buy or book.'}</small>
    </label>}
    <label>Offer title
      <input aria-label="Offer title" required minLength={3} maxLength={64} value={draft.title}
        onChange={event => onChange({ title: event.target.value })} />
    </label>
    <label>Offer details
      <textarea aria-label="Offer details" required minLength={10} maxLength={200} rows={3} value={draft.details}
        onChange={event => onChange({ details: event.target.value })} placeholder="Explain what is included and any conditions." />
    </label>
    <label>Duration after approval
      <select value={draft.days} onChange={event => onChange({ days: Number(event.target.value) })}>
        {MARKET_OFFER_DAYS.map(days => <option key={days} value={days}>{days} days</option>)}
      </select>
      <small>This sets how long the card is shown. Your listing keeps the price you set.</small>
    </label>
    {listingPhoto ? <div className="market-offer-photo-field flex items-center gap-3">
      <img src={optimizeImageDisplayUrl(listingPhoto, 160)} alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover" />
      <p>Using the listing’s cover photo.</p>
    </div> : <div className="market-offer-photo-field" data-feedback-field="Offer photograph (required)">
      <MarketPhotoUpload value={draft.photoUrl} label="Offer photograph (required)" onBusyChange={onBusy}
        onChange={photoUrl => onChange({ photoUrl })} />
    </div>}
  </>;
}
