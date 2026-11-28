import type { Express, Response } from 'express';
import type { PoolClient } from 'pg';
import { decodeImageUpload, ImageUploadError } from '../imageUploadSecurity.js';
import { WISHLIST_API as base, WISHLIST_LIMIT as capacity, WISHLIST_NOTICE, wishlistLink } from '../marketWishlist.js';
import { AttemptBudgets } from '../resourceSecurity.js';
import type { AuthRequest, SupabaseAuth } from './auth.js';
import { evaluateContentSafety } from './contentSafety.js';
import { ApiError, uuid } from './db.js';
import { encodeHistoryCursor, historyPage, historyTimestamp } from './historyPagination.js';
import { marketBodyFields, marketRoute as route } from './marketHttp.js';
import { notify } from './notifications.js';
import { buyer } from './orders.js';
import { sellerStore } from './storeSetup.js';

const primary = ['primary'], seller = ['seller'];
const full = () => new ApiError(409, 'Your wishlist is full. Remove a request before adding another.', 'wishlist_full');
const missing = () => new ApiError(404, 'This wishlist request is unavailable.');

export function wishlistText(value: unknown, label: string, max: number, min = 0) {
  if (value === undefined && min === 0) return '';
  const text = typeof value === 'string' ? value.trim().normalize('NFC') : '';
  if (typeof value !== 'string' || text.length < min || text.length > max || /[\u0000-\u001f\u007f-\u009f]/.test(text))
    throw new ApiError(400, `Enter a valid ${label} up to ${max} characters.`, `wishlist_${label}_invalid`);
  if (/@|https?:|www\.|(?:\d[ -]?){9,}/i.test(text))
    throw new ApiError(400, 'Keep phone numbers, links and email addresses out of wishlist requests and offers.', `wishlist_${label}_invalid`);
  return text;
}

export function wishlistPrice(value: unknown) {
  if (typeof value !== 'string' || !/^\d{1,7}(?:\.\d{1,2})?$/.test(value) || Number(value) <= 0 || Number(value) > 1_000_000)
    throw new ApiError(400, 'Enter a price in GHS between 0.01 and 1,000,000.', 'wishlist_price_invalid');
  return value;
}

async function approvedContent(text: string, input: Record<string, unknown>) {
  if (Object.hasOwn(input, 'fileData') !== Object.hasOwn(input, 'fileType'))
    throw new ApiError(400, 'Choose a JPEG, PNG or WebP photo.', 'wishlist_photo_invalid');
  const hasPhoto = Object.hasOwn(input, 'fileData');
  if (hasPhoto && (typeof input.fileData !== 'string' || input.fileData.length > 800_000))
    throw new ApiError(413, 'Choose a smaller photo.', 'wishlist_photo_invalid');
  const verdict = await evaluateContentSafety(text);
  if (verdict.verdict !== 'approved')
    throw new ApiError(422, 'That text did not pass the content check. Edit it or contact Help.', 'wishlist_text_invalid');
  if (!hasPhoto) return null;
  let photo: Buffer;
  try { photo = await decodeImageUpload(input, 768, 'webp'); }
  catch (error) {
    if (error instanceof ImageUploadError) throw new ApiError(error.status, error.message, 'wishlist_photo_invalid');
    throw error;
  }
  if (photo.length > 256 * 1024) throw new ApiError(413, 'Choose a smaller photo.', 'wishlist_photo_invalid');
  if ((await evaluateContentSafety(photo)).verdict !== 'approved')
    throw new ApiError(422, 'That photo did not pass the content check. Choose another or leave it out.', 'wishlist_photo_invalid');
  return photo;
}

const requestColumns = `w.id,w.name,w.size,w.created_at as "createdAt",w.photo is not null as "hasPhoto"`;
const sellerVisible = `b.kind='primary' and b.status='active' and b.auth_user_id<>$1
  and not (private.account_access(b.id)->>'banned')::boolean`;
const offerColumns = `o.id,o.store_id as "storeId",s.name as "storeName",o.price::float8 as price,
  o.details,o.photo is not null as "hasPhoto",o.created_at as "createdAt"`;

async function requestForSeller(c: PoolClient, owner: string, id: string, lock = false) {
  const item = (await c.query(`select w.id,w.buyer_context_id from private.market_wishlist_requests w
    join public.account_contexts b on b.id=w.buyer_context_id
    where ${sellerVisible} and w.id=$2 ${lock ? 'for update of w for share of b' : ''}`, [owner, id])).rows[0];
  if (!item) throw missing();
  return item;
}

async function storeCanOffer(c: PoolClient, storeId: string) {
  return (await c.query('select private.store_is_public($1) as available', [storeId])).rows[0]?.available === true;
}

function sendPhoto(res: Response, photo: Buffer | null | undefined) {
  if (!photo) throw new ApiError(404, 'Wishlist photo not found.');
  res.set({ 'Content-Type': 'image/webp', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "sandbox; default-src 'none'" }).end(photo);
}

export function installMarketWishlist(app: Express, auth: SupabaseAuth) {
  const db = auth.db, budgets = new AttemptBudgets();
  const budget = (req: AuthRequest, scope: string, maximum: number) => budgets.reserve([
    { scope, identity: req.actor.contextId, maximum, windowMs: 3600000 },
  ]);

  app.get(`${base}/mine`, auth.require(primary), route(async (req, res) => {
    res.json(await db.authorizedRead(req.actor, primary, async c => {
      await buyer(c, req.actor);
      const { rows } = await c.query(`select ${requestColumns},matched.name as "foundBy"
        from private.market_wishlist_requests w left join lateral (
          select s.name from private.market_wishlist_offers o join public.stores s on s.id=o.store_id
          where o.request_id=w.id and private.store_is_public(s.id) order by o.created_at desc,o.id desc limit 1
        ) matched on true where w.buyer_context_id=$1 order by w.created_at desc,w.id desc`, [req.actor.contextId]);
      return { items: rows };
    }));
  }));

  app.post(`${base}/mine`, auth.require(primary), route(async (req, res) => {
    marketBodyFields(req.body, ['requestKey', 'name', 'size', 'fileData', 'fileType']);
    const requestKey = uuid(req.body.requestKey);
    const name = wishlistText(req.body.name, 'name', 120, 2), size = wishlistText(req.body.size, 'size', 80);
    const contextId = req.actor.contextId;
    budget(req, 'wishlist-request', 24);
    await db.authorizedRead(req.actor, primary, async c => {
      await buyer(c, req.actor);
      const { rows: [current] } = await c.query(`select count(*)::int as total,bool_or(request_key=$2) as retry
        from private.market_wishlist_requests where buyer_context_id=$1`, [contextId, requestKey]);
      if (current.total >= capacity && !current.retry) throw full();
    });
    const photo = await approvedContent(JSON.stringify([name, size]), req.body);
    const item = await db.authorizedSystem(req.actor, primary, async c => {
      await buyer(c, req.actor);
      await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))', [`market-wishlist:${contextId}`]);
      const { rows: [existing] } = await c.query(`select id,(name=$3 and size=$4 and photo is not distinct from $5::bytea) as same
        from private.market_wishlist_requests where buyer_context_id=$1 and request_key=$2`, [contextId, requestKey, name, size, photo]);
      if (existing) {
        if (!existing.same) throw new ApiError(409, 'This request was already saved with different details. Close the form and check your wishlist.');
        return { id: existing.id };
      }
      const { rows: [saved] } = await c.query(`insert into private.market_wishlist_requests(buyer_context_id,slot,request_key,name,size,photo)
        select $1,v,$2,$3,$4,$5 from generate_series(1,$6::int) v where not exists (
          select 1 from private.market_wishlist_requests where buyer_context_id=$1 and slot=v
        ) order by v limit 1 returning id`, [contextId, requestKey, name, size, photo, capacity]);
      if (!saved) throw full();
      return saved;
    });
    res.status(201).json(item);
  }, ['publishing']));

  app.delete(`${base}/mine/:id`, auth.require(primary), route(async (req, res) => {
    const id = uuid(req.params.id);
    await db.authorizedSystem(req.actor, primary, async c => {
      await buyer(c, req.actor);
      await c.query('delete from private.market_wishlist_requests where id=$1 and buyer_context_id=$2', [id, req.actor.contextId]);
    });
    res.json({ success: true });
  }));

  app.get(`${base}/mine/:id/offers`, auth.require(primary), route(async (req, res) => {
    const id = uuid(req.params.id), page = historyPage(req.query), take = Math.min(page.limit, 24);
    res.json(await db.authorizedRead(req.actor, primary, async c => {
      await buyer(c, req.actor);
      if (!(await c.query('select 1 from private.market_wishlist_requests where id=$1 and buyer_context_id=$2', [id, req.actor.contextId])).rowCount) throw missing();
      const { rows } = await c.query(`select ${offerColumns},${historyTimestamp('o')} from private.market_wishlist_offers o
        join public.stores s on s.id=o.store_id where o.request_id=$1 and private.store_is_public(s.id)
          and ($2::timestamptz is null or (o.created_at,o.id)<($2::timestamptz,$3::uuid))
        order by o.created_at desc,o.id desc limit $4`, [id, page.before?.time ?? null, page.before?.id ?? null, take + 1]);
      const items = rows.slice(0, take);
      return { items: items.map(({ cursor_time, ...item }) => item), next: rows.length > take ? encodeHistoryCursor(items.at(-1)!) : null };
    }));
  }));

  app.get(`${base}/merchant`, auth.require(seller), route(async (req, res) => {
    const page = historyPage(req.query), take = Math.min(page.limit, 24);
    res.json(await db.authorizedRead(req.actor, seller, async c => {
      const store = await sellerStore(c, req.actor);
      const canOffer = await storeCanOffer(c, store.id);
      const { rows } = await c.query(`select ${requestColumns},${historyTimestamp('w')},o.id as "offerId",o.price::float8 as "offerPrice"
        from private.market_wishlist_requests w join public.account_contexts b on b.id=w.buyer_context_id
        left join private.market_wishlist_offers o on o.request_id=w.id and o.store_id=$2
        where ${sellerVisible} and ($3::timestamptz is null or (w.created_at,w.id)<($3::timestamptz,$4::uuid))
        order by w.created_at desc,w.id desc limit $5`, [store.primary_owner_id, store.id, page.before?.time ?? null, page.before?.id ?? null, take + 1]);
      const items = rows.slice(0, take);
      return { items: items.map(({ cursor_time, ...item }) => item), canOffer, next: rows.length > take ? encodeHistoryCursor(items.at(-1)!) : null };
    }));
  }));

  app.post(`${base}/merchant/:id/offers`, auth.require(seller), route(async (req, res) => {
    marketBodyFields(req.body, ['price', 'details', 'fileData', 'fileType']);
    const id = uuid(req.params.id), price = wishlistPrice(req.body.price), details = wishlistText(req.body.details, 'details', 500);
    budget(req, 'wishlist-offer', 24);
    const eligibleStore = async (c: PoolClient, lock = false) => {
      const store = await sellerStore(c, req.actor, lock);
      if (!(await storeCanOffer(c, store.id))) throw new ApiError(409, 'Activate your store before sending wishlist offers.');
      return store;
    };
    await db.authorizedRead(req.actor, seller, async c => {
      const store = await eligibleStore(c);
      await requestForSeller(c, store.primary_owner_id, id);
    });
    const photo = await approvedContent(details || 'Item available', req.body);
    const result = await db.authorizedSystem(req.actor, seller, async c => {
      const store = await eligibleStore(c, true);
      const wish = await requestForSeller(c, store.primary_owner_id, id, true);
      const { rows: [saved] } = await c.query(`insert into private.market_wishlist_offers(request_id,store_id,price,details,photo)
        values($1,$2,$3,$4,$5) on conflict(request_id,store_id) do nothing returning id`, [id, store.id, price, details, photo]);
      if (saved) {
        await notify(c, [wish.buyer_context_id], { category: WISHLIST_NOTICE, title: 'Item found on your wishlist',
          message: 'A merchant sent a price and offer details. Open your wishlist to view the offer.', link: wishlistLink(id) });
        return saved;
      }
      const { rows: [existing] } = await c.query(`select id,(price=$3 and details=$4 and photo is not distinct from $5::bytea) as same
        from private.market_wishlist_offers where request_id=$1 and store_id=$2`, [id, store.id, price, details, photo]);
      if (!existing?.same) throw new ApiError(409, 'Your store already sent an offer for this item.');
      return { id: existing.id };
    });
    res.status(201).json(result);
  }, ['publishing', 'messaging']));

  app.get(`${base}/requests/:id/photo`, auth.require([...primary, ...seller]), route(async (req, res) => {
    const id = uuid(req.params.id);
    const photo = await db.authorizedRead(req.actor, [...primary, ...seller], async c => {
      if (req.actor.kind === 'primary') {
        await buyer(c, req.actor);
        return (await c.query('select photo from private.market_wishlist_requests where id=$1 and buyer_context_id=$2', [id, req.actor.contextId])).rows[0]?.photo;
      }
      const store = await sellerStore(c, req.actor);
      return (await c.query(`select w.photo from private.market_wishlist_requests w join public.account_contexts b on b.id=w.buyer_context_id
        where ${sellerVisible} and w.id=$2`, [store.primary_owner_id, id])).rows[0]?.photo;
    });
    sendPhoto(res, photo);
  }));

  app.get(`${base}/offers/:id/photo`, auth.require(primary), route(async (req, res) => {
    const id = uuid(req.params.id);
    const photo = await db.authorizedRead(req.actor, primary, async c => {
      await buyer(c, req.actor);
      return (await c.query(`select o.photo from private.market_wishlist_offers o join private.market_wishlist_requests w on w.id=o.request_id
        where o.id=$1 and w.buyer_context_id=$2 and private.store_is_public(o.store_id)`, [id, req.actor.contextId])).rows[0]?.photo;
    });
    sendPhoto(res, photo);
  }));
}
