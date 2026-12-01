import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatMarketOfferPrice, marketOfferLabels, type ReviewedMarketOffer } from '../../marketOffers';
import type { SellerPublishingCapacity } from '../../marketPlans';
import { useAuth } from '../context/AuthContext';
import { clearFormFeedback, reportFormFieldError } from '../lib/feedback';
import { optimizeImageDisplayUrl } from '../lib/imageOptimizer';
import MarketOfferFields, { emptyMarketOffer, marketOfferPayload, offerFieldError } from './MarketOfferFields';
import type { MarketPriceOption } from './MarketPriceOptions';
import '../marketOffers.css';

type OfferListing = { id: string; title: string; price: number; currency?: string; isAvailable?: boolean; isService?: boolean;
  imageUrl?: string; priceCategories?: MarketPriceOption[] };
const sellerOffers = '/api/digital-market/my-offers';
const adminOffers = '/api/admin/digital-market/offers';
const emptyTarget = { listingId: '', optionId: '' };

function offerStatus(offer: ReviewedMarketOffer) {
  if (offer.visible) return 'Published';
  if (offer.status === 'pending') return 'Awaiting review';
  if (offer.status === 'approved') return offer.expiresAt && Date.parse(offer.expiresAt) <= Date.now() ? 'Expired' : 'Unavailable';
  return offer.status === 'rejected' ? 'Declined' : 'Withdrawn';
}

function OfferSummary({ offer }: { offer: ReviewedMarketOffer }) {
  return <div className="market-offer-summary">
    <img src={optimizeImageDisplayUrl(offer.photoUrl, 160)} alt="" loading="lazy" decoding="async" />
    <div>
      <p className="market-offer-summary-status">{offerStatus(offer)} · {marketOfferLabels[offer.kind]}</p>
      <h3>{offer.title}</h3>
      <p>{offer.storeName} · {offer.listingTitle}{offer.optionLabel && ` · ${offer.optionLabel}`}</p>
      <p>{offer.details}</p>
      <p><strong>{formatMarketOfferPrice(offer.price, offer.currency)}</strong>
        {offer.regularPrice !== null && <del>{formatMarketOfferPrice(offer.regularPrice, offer.currency)}</del>}
        <span> · {offer.days} days from approval</span></p>
      {offer.reviewNote && <p>{offer.reviewNote}</p>}
    </div>
  </div>;
}

export function MerchantOffers({ account, listings, checking, onCheckCapacity, onNewListing, onUpgrade, onLimitError, onPriceSaved }: {
  account: string; listings: OfferListing[]; checking: boolean;
  onCheckCapacity: () => Promise<SellerPublishingCapacity | null>;
  onNewListing: (kind: 'item' | 'service') => Promise<boolean>;
  onUpgrade: () => void;
  onLimitError: (error: unknown) => boolean;
  onPriceSaved: (listingId: string, optionId: string | null, price: number) => void;
}) {
  const { apiFetch } = useAuth();
  const client = useQueryClient();
  const form = useRef<HTMLFormElement>(null);
  const [step, setStep] = useState<'list' | 'source' | 'existing'>('list');
  const [capacity, setCapacity] = useState<SellerPublishingCapacity | null>(null);
  const [draft, setDraft] = useState(emptyMarketOffer);
  const [target, setTarget] = useState(emptyTarget);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const available = listings.filter(listing => listing.isAvailable && !capacity?.activeOfferListings.includes(listing.id));
  const listing = available.find(entry => entry.id === target.listingId);
  const imageUrl = listing?.imageUrl;
  const listingPhoto = draft.kind === 'discount' && listing && !listing.isService && imageUrl &&
    /^\/api\/media\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(imageUrl) ? imageUrl : undefined;
  const offerDraft = { ...draft, photoUrl: listingPhoto ?? draft.photoUrl };
  const options = listing?.priceCategories ?? [];
  const option = options.find(entry => entry.id === target.optionId);
  const price = option?.price ?? (options.length ? undefined : listing?.price);
  const enteredPrice = Number(newPrice);
  const validPrice = price !== undefined && newPrice.trim() !== '' && Number.isFinite(enteredPrice)
    && enteredPrice >= (option ? 0 : .01) && enteredPrice < 1e10 && Number(enteredPrice.toFixed(2)) === enteredPrice && enteredPrice !== price;
  const offers = useQuery<ReviewedMarketOffer[]>({ queryKey: ['seller-offers', account],
    queryFn: ({ signal }) => apiFetch(sellerOffers, { signal }) });
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ['seller-offers', account] });
    void client.invalidateQueries({ queryKey: ['market-offers'] });
  };
  const submit = useMutation({
    mutationFn: () => apiFetch(sellerOffers, { method: 'POST', headers: { 'X-PineVela-Profile-Context': account },
      body: JSON.stringify({ ...marketOfferPayload(offerDraft), listingId: target.listingId, optionId: target.optionId || null }) }),
    onError: (error: Error) => { onLimitError(error); },
    onSuccess: () => {
      setNotice('Offer submitted for review.');
      setDraft(emptyMarketOffer);
      setTarget(emptyTarget);
      setStep('list');
      refresh();
    },
  });
  const withdraw = useMutation({
    mutationFn: (id: string) => apiFetch(`${sellerOffers}/${id}`, { method: 'DELETE', headers: { 'X-PineVela-Profile-Context': account } }),
    onSuccess: () => { setNotice('Offer withdrawn.'); refresh(); },
  });
  const savePrice = useMutation({
    mutationFn: (update: { listingId: string; optionId: string | null; price: number; expectedPrice: number }) =>
      apiFetch(`${sellerOffers}/price`, { method: 'PATCH', headers: { 'X-PineVela-Profile-Context': account }, body: JSON.stringify(update) }),
    onSuccess: (_result, update) => {
      onPriceSaved(update.listingId, update.optionId, update.price);
      if (draft.kind === 'discount' && update.price < update.expectedPrice && draft.regularPrice === '') {
        setDraft(current => ({ ...current, regularPrice: String(update.expectedPrice) }));
      }
      setNewPrice('');
      setNotice('Listing price saved. Submit your offer when the details are ready.');
      refresh();
    },
  });

  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submit.isPending || uploading || savePrice.isPending) return;
    clearFormFeedback(form.current);
    if (!listing) { reportFormFieldError(form.current, 'Published listing', 'Choose an available item or service.'); return; }
    if (options.length && !option) { reportFormFieldError(form.current, 'Service price option', 'Choose the option this offer covers.'); return; }
    const invalid = offerFieldError(offerDraft, price);
    if (invalid) { reportFormFieldError(form.current, invalid.label, invalid.message); return; }
    submit.mutate();
  };

  const start = async () => {
    const status = await onCheckCapacity();
    if (!status) return;
    setCapacity(status);
    setNotice('');
    submit.reset();
    setStep('source');
  };

  const chooseTarget = (next: typeof emptyTarget) => {
    setTarget(next);
    setDraft(current => ({ ...current, regularPrice: '' }));
    setNewPrice('');
    savePrice.reset();
  };

  const startNewListing = async (kind: 'item' | 'service') => {
    if (await onNewListing(kind)) setStep('list');
  };

  return <section className="market-offer-management" aria-labelledby="seller-offers-heading">
    <header className="market-offer-management-heading">
      <div><h2 id="seller-offers-heading">Market offers</h2><p>Send a discount or special offer for approval before it appears in Featured offers.</p></div>
      {step === 'list' && <button type="button" className="pv-primary-action market-offer-action" disabled={checking}
        onClick={() => void start()}>{checking ? 'Checking store…' : 'Create offer'}</button>}
    </header>
    {step === 'source' && <div aria-label="Choose an offer listing" className="market-offer-form">
      <h3 className="font-bold">What would you like to offer?</h3>
      <div className="market-offer-action-row">
        <button type="button" className="pv-secondary-action market-offer-action" disabled={!available.length || checking} onClick={() => setStep('existing')}>Use a published listing</button>
        <button type="button" className="pv-primary-action market-offer-action" disabled={checking} onClick={() => void startNewListing('item')}>Publish new item with offer</button>
        <button type="button" className="pv-primary-action market-offer-action" disabled={checking} onClick={() => void startNewListing('service')}>Publish new service with offer</button>
      </div>
      {!available.length && <small>There are no available listings without an open offer. You can publish a new one here.</small>}
      <button type="button" className="pv-secondary-action market-offer-action justify-self-start" onClick={() => setStep('list')}>Cancel</button>
    </div>}
    {notice && <p role="status">{notice}</p>}
    {step === 'existing' && <form ref={form} noValidate onSubmit={send} className="market-offer-form">
      <fieldset disabled={submit.isPending || savePrice.isPending}>
        <label>Published listing<select aria-label="Published listing" required value={target.listingId} onChange={event => chooseTarget({ listingId: event.target.value, optionId: '' })}>
          <option value="">Choose an item or service</option>
          {available.map(entry => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
        </select></label>
        {options.length > 0 && <label>Service price option<select aria-label="Service price option" required value={target.optionId}
          onChange={event => chooseTarget({ ...target, optionId: event.target.value })}>
          <option value="">Choose the option this offer covers</option>
          {options.map(entry => <option key={entry.id} value={entry.id}>{entry.name} · {formatMarketOfferPrice(entry.price, listing?.currency || 'GHS')}</option>)}
        </select></label>}
        {price !== undefined && <p className="market-offer-current-price">Current listing price <strong>{formatMarketOfferPrice(price, listing?.currency || 'GHS')}</strong></p>}
        {draft.kind === 'discount' && listing && price !== undefined && <details className="market-offer-edit-price">
          <summary>Change listing price</summary>
          <label>New listing price<input type="number" min={option ? 0 : .01} inputMode="decimal" step="0.01"
            value={newPrice} onChange={event => setNewPrice(event.target.value)} /></label>
          <small>The price updates on the listing when you save it. The offer still needs approval.</small>
          {savePrice.error && <p role="alert">{savePrice.error.message}</p>}
          <button type="button" className="pv-secondary-action market-offer-action" disabled={!validPrice}
            onClick={() => savePrice.mutate({ listingId: listing.id, optionId: target.optionId || null, price: enteredPrice, expectedPrice: price })}>
            {savePrice.isPending ? 'Saving price…' : 'Save listing price'}</button>
        </details>}
        <MarketOfferFields draft={draft} onChange={changes => setDraft(current => ({ ...current, ...changes }))} price={price}
          premium={capacity?.plan !== 'default'} onUpgrade={onUpgrade} onBusy={setUploading} listingPhoto={listingPhoto} />
      </fieldset>
      {submit.error && <p role="alert">{submit.error.message}</p>}
      <div className="market-offer-action-row">
        <button type="button" className="pv-secondary-action market-offer-action" disabled={submit.isPending || savePrice.isPending}
          onClick={() => setStep('source')}>Back</button>
        <button type="submit" className="pv-primary-action market-offer-action" disabled={submit.isPending || uploading || savePrice.isPending}>
          {submit.isPending ? 'Submitting…' : 'Submit for review'}</button>
      </div>
    </form>}
    {offers.isPending && <p role="status">Loading your offers…</p>}
    {offers.error && <p role="alert">{offers.error.message}</p>}
    {withdraw.error && <p role="alert">{withdraw.error.message}</p>}
    {offers.data?.length === 0 && <p>Your submitted offers will appear here.</p>}
    {offers.data?.map(offer => <article className="market-offer-management-card" key={offer.id}>
      <OfferSummary offer={offer} />
      {(offer.status === 'pending' || offer.status === 'approved') && <button type="button" className="pv-secondary-action market-offer-action"
        disabled={withdraw.isPending} onClick={() => withdraw.mutate(offer.id)}>Withdraw offer</button>}
    </article>)}
  </section>;
}

function OfferReview({ offer, account, onReview }: { offer: ReviewedMarketOffer; account: string; onReview: () => void }) {
  const { apiFetch } = useAuth();
  const [note, setNote] = useState('');
  const review = useMutation({
    mutationFn: (decision: 'approved' | 'rejected') => apiFetch(`${adminOffers}/${offer.id}/review`, { method: 'POST',
      headers: { 'X-PineVela-Profile-Context': account }, body: JSON.stringify({ decision, note }) }),
    onSuccess: onReview,
  });
  return <article className="market-offer-management-card">
    <OfferSummary offer={offer} />
    {offer.status === 'pending' && <>
      <label className="market-offer-review-note">Reason for declining<input value={note} maxLength={300} onChange={event => setNote(event.target.value)} /></label>
      {review.error && <p role="alert">{review.error.message}</p>}
      <div className="market-offer-action-row">
        <button type="button" className="pv-secondary-action market-offer-action" disabled={review.isPending || note.trim().length < 5}
          onClick={() => review.mutate('rejected')}>Decline</button>
        <button type="button" className="pv-primary-action market-offer-action" disabled={review.isPending || review.isSuccess}
          onClick={() => review.mutate('approved')}>{review.isPending ? 'Saving…' : 'Approve offer'}</button>
      </div>
    </>}
  </article>;
}

export function AdminMarketOffers({ account }: { account: string }) {
  const { apiFetch } = useAuth();
  const client = useQueryClient();
  const offers = useQuery<ReviewedMarketOffer[]>({ queryKey: ['admin-offers', account], queryFn: ({ signal }) => apiFetch(adminOffers, { signal }) });
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ['admin-offers', account] });
    void client.invalidateQueries({ queryKey: ['market-offers'] });
  };
  return <section className="market-offer-management" aria-labelledby="admin-offers-heading">
    <header className="market-offer-management-heading"><h2 id="admin-offers-heading">Offer reviews</h2></header>
    {offers.isPending && <p role="status">Loading offers…</p>}
    {offers.error && <p role="alert">{offers.error.message}</p>}
    {offers.data?.length === 0 && <p>No offers have been submitted.</p>}
    {offers.data?.map(offer => <OfferReview key={offer.id} account={account} offer={offer} onReview={refresh} />)}
  </section>;
}
