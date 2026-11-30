import type { Express, RequestHandler } from 'express';
import type { PoolClient } from 'pg';
import { MARKET_OFFER_DAYS, MARKET_OFFER_KINDS, MAX_OPEN_MARKET_OFFERS, type MarketOffer, type MarketOfferKind, type ReviewedMarketOffer } from '../marketOffers.js';
import type { SellerPublishingCapacity } from '../marketPlans.js';
import { servicePoint } from '../serviceLocation.js';
import { canAdminister } from '../administratorWorkspace.js';
import type { AuthRequest, SupabaseAuth } from './auth.js';
import { moderateContent, requireContentApproval } from './contentSafety.js';
import { safetyDigest } from './contentSafetyPolicy.js';
import { ApiError, uuid, type SupabaseDatabase, type VerifiedActor } from './db.js';
import { mediaUrl, ownedMedia } from './media.js';
import { notify } from './notifications.js';
import { checkProfileContext } from './profiles.js';
import { sellerStore, storePlan } from './storeSetup.js';
import { listingModerationText, marketUsage, saveListing, storePublishingActive } from './inventory.js';

const route = (work: (req: AuthRequest, res: any) => Promise<unknown>): RequestHandler =>
  (req, res, next) => { work(req as AuthRequest, res).catch(next); };

function text(value: unknown, maximum: number, minimum: number, message: string) {
  if (typeof value !== 'string' || value.length > maximum || value.trim().length < minimum || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value))
    throw new ApiError(400, message);
  return value.trim();
}

function offerDetails(body: any, targetFields: string[]) {
  const fields = ['kind', 'title', 'details', 'photoUrl', 'regularPrice', 'days', ...targetFields];
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => !fields.includes(key)))
    throw new ApiError(400, 'Unsupported offer fields.');
  if (!MARKET_OFFER_KINDS.includes(body.kind) || !MARKET_OFFER_DAYS.includes(body.days))
    throw new ApiError(400, 'Choose an offer type and duration.');
  if (typeof body.photoUrl !== 'string' || !/^\/api\/media\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(body.photoUrl))
    throw new ApiError(400, 'Upload an offer photograph.');
  const regularPrice = body.regularPrice ?? null;
  if (body.kind === 'discount'
    ? typeof regularPrice !== 'number' || !Number.isFinite(regularPrice) || regularPrice <= 0
      || regularPrice >= 1e10 || Number(regularPrice.toFixed(2)) !== regularPrice
    : regularPrice !== null) throw new ApiError(400, 'Enter the regular price for a discount.');
  return { kind: body.kind as MarketOfferKind,
    photoUrl: body.photoUrl as string, regularPrice: regularPrice as number | null, days: body.days as number,
    title: text(body.title, 64, 3, 'Enter an offer title between 3 and 64 characters.'),
    details: text(body.details, 200, 10, 'Describe the offer and its conditions in 10 to 200 characters.') };
}

function submission(body: any) {
  return { ...offerDetails(body, ['listingId', 'optionId']), listingId: uuid(body.listingId), optionId: body.optionId == null ? null : uuid(body.optionId) };
}

type Submission = ReturnType<typeof submission>;
const safetyText = (input: Pick<Submission, 'title' | 'details'>) => JSON.stringify([input.title, input.details]);

function newListingSubmission(body: any) {
  const offer = offerDetails(body, ['newListing', 'optionIndex', 'requestId']);
  const listing = body.newListing;
  if (!listing || typeof listing !== 'object' || Array.isArray(listing) || typeof listing.isService !== 'boolean' || listing.isAvailable === false)
    throw new ApiError(400, 'Choose a new item or available service for this offer.');
  if (!listing.isService && (!servicePoint(listing.lat, listing.lng) || !(listing.location ?? listing.meetingLocation)))
    throw new ApiError(400, 'Select the item meetup location on the map.', 'market_listing_pin');
  const index = body.optionIndex ?? null;
  const options = Array.isArray(listing.priceCategories) ? listing.priceCategories : [];
  if (options.length ? !listing.isService || !Number.isInteger(index) || index < 0 || index >= options.length : index !== null)
    throw new ApiError(400, 'Choose the service price option this offer covers.');
  return { offer, listing, index: index as number | null, requestId: uuid(body.requestId) };
}

async function openOfferListings(c: PoolClient, storeId: string): Promise<string[]> {
  const { rows } = await c.query<{ listing_id: string }>(`select o.listing_id from private.market_offers o
    join public.listings l on l.id=o.listing_id where l.store_id=$1
    and (o.status='pending' or o.status='approved' and o.expires_at>now())`, [storeId]);
  return rows.map(row => row.listing_id);
}

function assertOfferSpace(open: string[], listingId?: string) {
  if (listingId && open.includes(listingId))
    throw new ApiError(409, 'This listing already has an open offer. Withdraw it before submitting another.', 'market_offer_listing_open');
  if (open.length >= MAX_OPEN_MARKET_OFFERS)
    throw new ApiError(409, 'You can have up to three offers awaiting review or running at a time.', 'market_offer_capacity');
}

export async function sellerPublishingCapacity(c: PoolClient, actor: VerifiedActor): Promise<SellerPublishingCapacity> {
  const store = await sellerStore(c, actor);
  return { plan: await storePlan(c, store.id), usage: await marketUsage(c, store.id),
    publishingActive: await storePublishingActive(c, store.id), activeOfferListings: await openOfferListings(c, store.id) };
}

async function currentPrice(c: PoolClient, listingId: string, optionId: string | null, storeId: string, kind: MarketOfferKind) {
  const { rows: [listing] } = await c.query(`select l.price, l.is_available, s.plan,
    coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'label', p.label, 'price', p.price))
      from private.listing_price_options_public p where p.listing_id = l.id), '[]'::jsonb) as options
    from private.listing_catalog l join private.store_catalog s on s.id = l.store_id
    where l.id=$1 and l.store_id=$2`, [listingId, storeId]);
  if (!listing?.is_available) throw new ApiError(409, 'Choose an available listing published by this store.');
  if (kind === 'spotlight' && !['pine_star', 'pine_pro'].includes(listing.plan))
    throw new ApiError(403, 'Premium spotlights require an active Pine Star or Pine Pro plan.', 'market_plan_spotlight');
  const option = listing.options.find((entry: { id: string }) => entry.id === optionId);
  if ((listing.options.length || optionId) && !option) throw new ApiError(400, 'Choose the service price option this offer covers.');
  return { price: Number(option?.price ?? listing.price), label: (option?.label ?? null) as string | null };
}

async function validateSubmission(c: PoolClient, actor: VerifiedActor, input: Submission, lock = false) {
  const store = await sellerStore(c, actor, lock);
  const target = await c.query(`select id from public.listings where id=$1 and store_id=$2 and retired_at is null ${lock ? 'for update' : ''}`,
    [input.listingId, store.id]);
  if (!target.rowCount) throw new ApiError(404, 'Choose a listing from your own store.');
  const current = await currentPrice(c, input.listingId, input.optionId, store.id, input.kind);
  if (input.regularPrice !== null && input.regularPrice <= current.price)
    throw new ApiError(400, 'The regular price must be higher than the current listing price.');
  const photo = await ownedMedia(c, actor, input.photoUrl, 'market');
  assertOfferSpace(await openOfferListings(c, store.id), input.listingId);
  return { current, photoId: photo.id };
}

type OfferRow = {
  id: string; listing_id: string; photo_id: string; kind: MarketOfferKind; title: string; details: string;
  price: string; regular_price: string | null; currency: string; option_id: string | null; option_label: string | null;
  store_name: string; listing_kind: string; expires_at: Date | null;
};

function publicOffer(row: OfferRow): MarketOffer {
  return { id: row.id, listingId: row.listing_id, photoUrl: mediaUrl(row.photo_id), kind: row.kind,
    title: row.title, details: row.details, price: Number(row.price), regularPrice: row.regular_price === null ? null : Number(row.regular_price),
    currency: row.currency, optionId: row.option_id, optionLabel: row.option_label, storeName: row.store_name,
    isService: row.listing_kind === 'service', expiresAt: row.expires_at?.toISOString() ?? null };
}

async function listOffers(c: PoolClient, storeId: string | null): Promise<ReviewedMarketOffer[]> {
  const { rows } = await c.query<OfferRow & { status: ReviewedMarketOffer['status']; days: number; visible: boolean;
    listing_title: string; review_note: string | null }>(`select o.*, l.title as listing_title, l.kind as listing_kind, l.currency,
      s.name as store_name, exists(select 1 from private.active_market_offers active where active.id=o.id) as visible
    from private.market_offers o join public.listings l on l.id=o.listing_id join public.stores s on s.id=l.store_id
    where ($1::uuid is null or s.id=$1)
    order by (o.status='pending') desc, o.submitted_at desc, o.id limit 60`, [storeId]);
  return rows.map(row => ({ ...publicOffer(row), status: row.status, days: row.days, visible: row.visible,
    listingTitle: row.listing_title, reviewNote: row.review_note }));
}

async function decideOffer(c: PoolClient, actor: VerifiedActor, offerId: string, decision: 'approved' | 'rejected', note: string) {
  const { rows: [offer] } = await c.query(`select o.*, l.store_id, s.seller_context_id
    from private.market_offers o join public.listings l on l.id=o.listing_id join public.stores s on s.id=l.store_id
    where o.id=$1 for update of o`, [offerId]);
  if (!offer) throw new ApiError(404, 'Offer not found.');
  if (offer.status !== 'pending') throw new ApiError(409, 'This offer has already been reviewed or withdrawn.');
  if (decision === 'approved') {
    await c.query('select id from public.listings where id=$1 for share', [offer.listing_id]);
    const current = await currentPrice(c, offer.listing_id, offer.option_id, offer.store_id, offer.kind);
    if (current.price !== Number(offer.price) || current.label !== offer.option_label)
      throw new ApiError(409, 'The listing price or service option changed. Ask the seller to resubmit the offer.');
    const valid = (await c.query(`select 1 from public.media_assets m where m.id=$1 and m.owner_context_id=$2
      and m.purpose='market' and m.state='ready' and private.media_content_approved(m.id)`, [offer.photo_id, offer.seller_context_id])).rowCount;
    if (!valid) throw new ApiError(409, 'The offer photograph is no longer approved.');
    if (!(await c.query("select private.content_safety_approved($1,'listing_text',$2) as approved",
      [offer.seller_context_id, safetyDigest(safetyText(offer))])).rows[0].approved)
      throw new ApiError(409, 'The offer details no longer pass content review.');
  }
  await c.query(`update private.market_offers set status=$2, reviewed_by=$3, reviewed_at=statement_timestamp(), review_note=$4,
    expires_at=case when $2='approved' then statement_timestamp()+make_interval(days=>days) else null end where id=$1`,
  [offer.id, decision, actor.contextId, note || null]);
  await c.query(`insert into private.audit_events(actor_context_id,event_type,resource_type,resource_id) values($1,$2,'market_offer',$3)`,
    [actor.contextId, `market_offer_${decision}`, offer.id]);
  await notify(c, [offer.seller_context_id], { category: 'market_offer', title: decision === 'approved' ? 'Offer approved' : 'Offer declined',
    message: decision === 'approved' ? `“${offer.title}” is now eligible for Featured offers.` : `“${offer.title}” was declined. ${note}`, sender: actor.contextId });
}

export function installPublicMarketOffers(app: Express, db: SupabaseDatabase) {
  app.get('/api/digital-market/offers', route(async (_req, res) => {
    const rows = await db.publicRows(`select * from private.active_market_offers
      order by reviewed_at desc, id desc limit 8`);
    res.json(rows.map(publicOffer));
  }));
}

async function saveOffer(c: PoolClient, actor: VerifiedActor, input: Submission, request?: { id: string; fingerprint: string }) {
  const { current, photoId } = await validateSubmission(c, actor, input, true);
  await requireContentApproval(c, actor, 'listing_text', safetyText(input));
  const { rows: [saved] } = await c.query(`insert into private.market_offers(id,listing_id,photo_id,kind,title,details,option_id,option_label,price,regular_price,days)
    values(coalesce($1::uuid,gen_random_uuid()),$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`, [request?.id ?? null,
    input.listingId, photoId, input.kind, input.title, input.details, input.optionId, current.label, current.price, input.regularPrice, input.days]);
  if (request) await c.query(`insert into private.audit_events(actor_context_id,event_type,resource_type,resource_id,event_data)
    values($1,'market_offer_listing_created','market_offer',$2,$3)`, [actor.contextId, saved.id, { fingerprint: request.fingerprint }]);
  const admins = (await c.query<{ context_id: string; slot: number }>(`select m.context_id, m.slot from public.admin_memberships m
    join public.account_contexts x on x.id=m.context_id where m.status='active' and x.status='active'`)).rows;
  await notify(c, admins.filter(admin => canAdminister(admin.slot, 'marketplace')).map(admin => admin.context_id),
    { category: 'market_offer', title: 'New marketplace offer', message: 'A seller submitted an offer for review.', sender: actor.contextId });
  return { id: saved.id as string, status: 'pending' as const, listingId: input.listingId };
}

type NewListingOffer = ReturnType<typeof newListingSubmission>;

function offerRequest(actor: VerifiedActor, input: NewListingOffer) {
  const key = safetyDigest(JSON.stringify(['market-offer-listing', actor.contextId, input.requestId]));
  const id = `${key.slice(0, 8)}-${key.slice(8, 12)}-${key.slice(12, 16)}-${key.slice(16, 20)}-${key.slice(20, 32)}`;
  return { id, fingerprint: safetyDigest(JSON.stringify([input.listing, input.index, input.offer])) };
}

async function replayOffer(c: PoolClient, actor: VerifiedActor, storeId: string, request: ReturnType<typeof offerRequest>) {
  const { rows: [offer] } = await c.query<{ status: ReviewedMarketOffer['status']; listing_id: string; fingerprint: string }>(`select o.status,o.listing_id,a.event_data->>'fingerprint' as fingerprint
    from private.market_offers o join public.listings l on l.id=o.listing_id
    join private.audit_events a on a.resource_type='market_offer' and a.event_type='market_offer_listing_created'
      and a.resource_id=o.id and a.actor_context_id=$3 where o.id=$1 and l.store_id=$2`, [request.id, storeId, actor.contextId]);
  if (offer && request.fingerprint !== offer.fingerprint) throw new ApiError(409, 'This offer request was already used. Check Market offers before starting again.');
  return offer && { id: request.id, listingId: offer.listing_id, status: offer.status };
}

async function validateNewOffer(c: PoolClient, actor: VerifiedActor, storeId: string, input: NewListingOffer) {
  assertOfferSpace(await openOfferListings(c, storeId));
  if (input.offer.kind === 'spotlight' && await storePlan(c, storeId) === 'default')
    throw new ApiError(403, 'Premium spotlights require an active Pine Star or Pine Pro plan.', 'market_plan_spotlight');
  await ownedMedia(c, actor, input.offer.photoUrl, 'market');
}

/** The store lock covers capacity, listing, offer and retry receipt together. */
async function saveNewListingOffer(c: PoolClient, actor: VerifiedActor, input: NewListingOffer) {
  const store = await sellerStore(c, actor, true), request = offerRequest(actor, input);
  const duplicate = await replayOffer(c, actor, store.id, request);
  if (duplicate) return duplicate;
  await validateNewOffer(c, actor, store.id, input);
  const { product } = await saveListing(c, actor, input.listing);
  const option = input.index === null ? null : product.priceCategories[input.index];
  return saveOffer(c, actor, { ...input.offer, listingId: product.id, optionId: option?.id ?? null }, request);
}

export function installMarketOfferReviews(app: Express, auth: SupabaseAuth) {
  app.get('/api/digital-market/publishing-capacity', auth.require(['seller']), route(async (req, res) => {
    checkProfileContext(req.actor, req.headers['x-pinevela-profile-context']);
    res.json(await auth.db.authorizedRead(req.actor, ['seller'], c => sellerPublishingCapacity(c, req.actor)));
  }));
  app.get('/api/digital-market/my-offers', auth.require(['seller']), route(async (req, res) => {
    res.json(await auth.db.authorizedRead(req.actor, ['seller'], async c => listOffers(c, (await sellerStore(c, req.actor)).id)));
  }));
  app.post('/api/digital-market/my-offers', auth.require(['seller']), route(async (req, res) => {
    checkProfileContext(req.actor, req.headers['x-pinevela-profile-context']);
    if (req.body && Object.hasOwn(req.body, 'newListing')) {
      const input = newListingSubmission(req.body);
      const prepared = await auth.db.authorizedRead(req.actor, ['seller'], async c => {
        const store = await sellerStore(c, req.actor);
        const replay = await replayOffer(c, req.actor, store.id, offerRequest(req.actor, input));
        if (replay) return { replay };
        await validateNewOffer(c, req.actor, store.id, input);
        return { content: await listingModerationText(c, req.actor, input.listing) };
      });
      if (prepared.replay) { res.status(200).json(prepared.replay); return; }
      await moderateContent(auth, req.actor, 'listing_text', prepared.content);
      await moderateContent(auth, req.actor, 'listing_text', safetyText(input.offer));
      res.status(201).json(await auth.db.authorizedSystem(req.actor, ['seller'], c => saveNewListingOffer(c, req.actor, input)));
      return;
    }
    const input = submission(req.body);
    await auth.db.authorizedRead(req.actor, ['seller'], c => validateSubmission(c, req.actor, input));
    const content = safetyText(input);
    await moderateContent(auth, req.actor, 'listing_text', content);
    const result = await auth.db.authorizedSystem(req.actor, ['seller'], c => saveOffer(c, req.actor, input));
    res.status(201).json(result);
  }));
  app.patch('/api/digital-market/my-offers/price', auth.require(['seller']), route(async (req, res) => {
    checkProfileContext(req.actor, req.headers['x-pinevela-profile-context']);
    const { listingId, optionId, price, expectedPrice } = req.body || {};
    if (Object.keys(req.body || {}).some(key => !['listingId', 'optionId', 'price', 'expectedPrice'].includes(key))
      || [price, expectedPrice].some(value => typeof value !== 'number' || !Number.isFinite(value)
        || value < 0 || value >= 1e10 || Number(value.toFixed(2)) !== value)
      || price < (optionId ? 0 : .01) || price === expectedPrice)
      throw new ApiError(400, 'Enter a different listing price with at most two decimal places.');
    const listing = uuid(listingId), option = optionId == null ? null : uuid(optionId);
    await auth.db.authorizedSystem(req.actor, ['seller'], async c => {
      const store = await sellerStore(c, req.actor, true);
      const locked = await c.query('select id from public.listings where id=$1 and store_id=$2 and retired_at is null for update', [listing, store.id]);
      if (!locked.rowCount) throw new ApiError(404, 'Choose a listing from your own store.');
      const current = await currentPrice(c, listing, option, store.id, 'special');
      if (expectedPrice !== current.price) throw new ApiError(409, 'The listing price changed. Reload before editing it.');
      if (option) await c.query('update public.listing_price_options set price=$3 where listing_id=$1 and id=$2', [listing, option, price]);
      else await c.query('update public.listings set price=$2 where id=$1', [listing, price]);
      await c.query(`insert into private.audit_events(actor_context_id,event_type,resource_type,resource_id,event_data)
        values($1,'listing_price_updated','listing',$2,$3)`, [req.actor.contextId, listing, { option, before: current.price, after: price }]);
    });
    res.json({ price, optionId: option });
  }));
  app.delete('/api/digital-market/my-offers/:id', auth.require(['seller']), route(async (req, res) => {
    const id = uuid(req.params.id);
    checkProfileContext(req.actor, req.headers['x-pinevela-profile-context']);
    await auth.db.authorizedSystem(req.actor, ['seller'], async c => {
      const store = await sellerStore(c, req.actor, true);
      const withdrawn = await c.query(`update private.market_offers o set status='withdrawn' from public.listings l
        where o.id=$1 and o.listing_id=l.id and l.store_id=$2 and o.status in ('pending','approved')`, [id, store.id]);
      if (!withdrawn.rowCount) throw new ApiError(404, 'No open offer from your store was found.');
    });
    res.json({ success: true });
  }));
  app.get('/api/admin/digital-market/offers', auth.require(['admin'], 'marketplace'), route(async (req, res) => {
    res.json(await auth.db.authorizedRead(req.actor, ['admin'], c => listOffers(c, null)));
  }));
  app.post('/api/admin/digital-market/offers/:id/review', auth.require(['admin'], 'marketplace'), route(async (req, res) => {
    checkProfileContext(req.actor, req.headers['x-pinevela-profile-context']);
    const { decision, note = '' } = req.body || {};
    if (!['approved', 'rejected'].includes(decision) || Object.keys(req.body || {}).some(key => !['decision', 'note'].includes(key)))
      throw new ApiError(400, 'Choose whether to approve or decline the offer.');
    const details = text(note, 300, decision === 'rejected' ? 5 : 0, 'Enter a brief reason for declining the offer.');
    await auth.db.authorizedSystem(req.actor, ['admin'], c => decideOffer(c, req.actor, uuid(req.params.id), decision, details));
    res.json({ status: decision });
  }));
}
