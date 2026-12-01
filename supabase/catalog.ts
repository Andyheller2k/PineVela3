import { createHash } from 'node:crypto';
import type { Express, Request, RequestHandler, Response } from 'express';
import { ApiError, SupabaseDatabase, uuid } from './db.js';
import { MARKET_DEFAULT_COVERS, MARKET_DEFAULT_LOGO } from '../marketBranding.js';
import { marketPlanBenefits } from '../marketPlans.js';
import { CATALOG_MAX_PAGE_SIZE, CATALOG_PAGE_SIZE, CATALOG_PREVIEW_SIZE, MARKET_SORTS, isMarketCategory, marketCategoryKeywords, type MarketCategory } from '../catalogFilters.js';
import {installNearbyStores} from './nearbyStores.js';
import { catalogCursor, catalogPage, catalogPrice, catalogTime, queryText, type CatalogPage } from './catalogPaging.js';

const route = (work: (req: any, res: any) => Promise<unknown>): RequestHandler => (req, res, next) => { work(req, res).catch(next); };
function residence(row: any) {
  return { id: row.id, name: row.name, location: row.location, description: row.description,
    image: row.cover_path, imageUrl: row.cover_path, gallery: row.gallery_paths,
    contact_phone: row.contact_phone, contact_email: row.contact_email, managerName: row.manager_contact_name || '',
    latitude:row.latitude === null ? null : Number(row.latitude),longitude:row.longitude === null ? null : Number(row.longitude),
    landmark:row.landmark,city:row.city,region:row.region,
    registrationDate: row.registered_at, isApproved: true, approvalStatus: 'Approved' };
}
function store(row: any) {
  return { id: row.id, storeName: row.name, username:row.username, university: row.campus, location: row.location,
    category: row.primary_category, deliveryMode: row.delivery_mode, deliveryForm: row.delivery_mode,
    description: row.description, phone: row.primary_phone,phoneCountry:row.phone_country,
    profilePicture: row.logo_path || MARKET_DEFAULT_LOGO, logoUrl: row.logo_path || MARKET_DEFAULT_LOGO,
    coverPicture: row.cover_path || MARKET_DEFAULT_COVERS[0].url, bannerUrl: row.cover_path || MARKET_DEFAULT_COVERS[0].url,
    storeRating: Number(row.rating || 0), ratingCount: Number(row.rating_count || 0) };
}
const marketColumns = 'l.*, s.name as store_name, s.campus, s.primary_phone, s.logo_path, s.plan';
const marketTables = 'from private.listing_catalog l join private.store_catalog s on s.id = l.store_id';
const marketDiscount = `case when l.kind = 'product' and l.is_available then (
  select jsonb_build_object('regularPrice', o.regular_price, 'expiresAt', o.expires_at)
  from private.active_market_offers o
  where o.listing_id = l.id and o.kind = 'discount' and o.option_id is null
  order by o.reviewed_at desc, o.id desc limit 1
) end as item_discount`;
const marketDecorations = `(select coalesce(round(avg(r.rating),1),0) from private.market_reviews_public r where r.listing_id = l.id) as rating,
      (select count(*) from private.market_reviews_public r where r.listing_id = l.id) as review_count,
      (select coalesce(round(avg(r.rating),1),0) from private.market_reviews_public r where r.store_id = l.store_id) as store_rating,
      (select count(*) from private.market_reviews_public r where r.store_id = l.store_id) as store_rating_count,
      coalesce((select jsonb_agg(m.storage_path order by m.sort_order) from private.listing_media_public m where m.listing_id = l.id),'[]'::jsonb) as images,
      coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'name',o.label,'price',o.price,'imageUrl',o.image_path) order by o.sort_order) from private.listing_price_options_public o where o.listing_id = l.id),'[]'::jsonb) as price_options`;

function product(row: any) {
  const discount = row.item_discount;
  return { ...marketPlanBenefits(row.plan === 'pine_pro' ? 'pro' : row.plan === 'pine_star' ? 'star' : 'default'), id: row.id, storeId: row.store_id, title: row.title, description: row.description,
    category: row.category, price: Number(row.price), currency: row.currency,
    ...(discount ? { discount: { regularPrice: discount.regularPrice, expiresAt: new Date(discount.expiresAt).toISOString() } } : {}),
    isService: row.kind === 'service', serviceCategory:row.service_category, serviceLocationMode: row.service_location_mode,
    lat: row.latitude === null ? null : Number(row.latitude), lng: row.longitude === null ? null : Number(row.longitude),
    isAvailable: row.is_available, imageUrl: row.images[0] || '', additionalImages: row.images.slice(1),
    priceCategories: row.price_options, storeName: row.store_name, sellerName: row.store_name,
    stockQuantity: row.stock_quantity === null ? null : Number(row.stock_quantity), condition: row.condition,
    meetingLocation: row.meeting_location, callLine: row.call_line, workingDays: row.working_days,
    openingTime: row.opening_time, closingTime: row.closing_time, isOpen247: row.is_open_247,
    sellerUniversity: row.campus, sellerPhone: row.primary_phone, storeLogoUrl: row.logo_path || MARKET_DEFAULT_LOGO,
    rating: Number(row.rating), reviewCount: Number(row.review_count), storeRating: Number(row.store_rating), ratingCount: Number(row.store_rating_count) };
}

export async function publicProducts(db: SupabaseDatabase, storeId?: string) {
  return (await db.publicRows(`select ${marketColumns}, ${marketDiscount}, ${marketDecorations} ${marketTables}
    where ($1::uuid is null or l.store_id = $1) order by l.created_at desc`, [storeId || null])).map(product);
}

type MarketPage = CatalogPage & {
  sort: typeof MARKET_SORTS[number]; category: MarketCategory;
  min: number | null; max: number | null; available: boolean; map: boolean;
  storeId?: string; related?: string; ids?: string[];
};

function marketPage(query: Record<string, unknown>): MarketPage {
  const page = catalogPage(query);
  const category = queryText(query.category, 20) || 'All';
  const sort = queryText(query.sort, 16) || 'featured';
  if (!isMarketCategory(category) || !MARKET_SORTS.some(value => value === sort))
    throw new ApiError(400, 'Invalid marketplace filter.');
  const min = catalogPrice(query.min), max = catalogPrice(query.max);
  if (min !== null && max !== null && min > max) throw new ApiError(400, 'Invalid marketplace price range.');
  const idsText = queryText(query.ids, CATALOG_MAX_PAGE_SIZE * 37);
  const ids = idsText ? [...new Set(idsText.split(',').map(uuid))] : undefined;
  if (ids && (ids.length > page.size || page.after)) throw new ApiError(400, 'Too many listing IDs.');
  return { ...page, category, sort: sort as MarketPage['sort'], min, max, ids,
    storeId: query.storeId === undefined ? undefined : uuid(query.storeId), related: query.related === undefined ? undefined : uuid(query.related),
    available: query.available === '1', map: query.map === '1' };
}

function marketSelection(page: MarketPage) {
  const values: unknown[] = [], where: string[] = [];
  const bind = (value: unknown) => `$${values.push(value)}`;
  let tables = marketTables;
  let rank = { featured: "case when s.plan = 'pine_pro' then 1 else 0 end", 'price-asc': '-l.price', 'price-desc': 'l.price', newest: '0' }[page.sort];
  if (page.related) {
    tables += ` join (select r.id, r.kind, r.category, r.service_category, b.campus from private.listing_catalog r
      join private.store_catalog b on b.id=r.store_id where r.id=${bind(page.related)}::uuid) anchor on anchor.kind=l.kind and anchor.id<>l.id`;
    rank = '(case when l.category=anchor.category then 4 else 0 end + case when l.service_category=anchor.service_category then 3 else 0 end + case when s.campus=anchor.campus then 1 else 0 end)';
  }
  if (page.storeId) where.push(`l.store_id=${bind(page.storeId)}::uuid`);
  if (page.ids) where.push(`l.id=any(${bind(page.ids)}::uuid[])`);
  if (page.available || page.related || page.map) where.push('l.is_available');
  if (page.map) where.push("l.kind='service' and l.service_location_mode in ('fixed','hybrid') and l.latitude is not null and l.longitude is not null");
  if (page.category === 'Services') where.push("l.kind='service'");
  else if (page.category !== 'All') where.push(`l.kind='product' and (
    strpos(${bind(page.category.toLowerCase())},lower(trim(l.category)))>0 or exists (
      select 1 from unnest(${bind(marketCategoryKeywords(page.category))}::text[]) as aliases(term)
      where strpos(lower(trim(l.category)),term)>0))`);
  if (page.search) {
    const search = bind(page.search);
    const fields = page.map ? ['l.title','l.description','s.name','l.category','l.service_category','s.campus','l.meeting_location'] : ['l.title','l.description','s.name','l.category'];
    where.push('(' + fields.map(field => `strpos(lower(${field}),${search})>0`).join(' or ') + ')');
  }
  if (page.min !== null) where.push(`l.price>=${bind(page.min)}::numeric`);
  if (page.max !== null) where.push(`l.price<=${bind(page.max)}::numeric`);
  const order = rank === '0' ? '' : `(${rank}) desc, `;
  if (page.after) {
    const date = bind(page.after.time), id = bind(page.after.id);
    const continuation = rank === '0' ? '' : `(${rank}), `;
    const start = rank === '0' ? '' : `${bind(page.after.rank)}::numeric, `;
    where.push(`(${continuation}l.created_at,l.id)<(${start}${date}::timestamptz,${id}::uuid)`);
  }
  const filter = where.length ? `where ${where.join(' and ')}` : '';
  const sql = `select ${marketColumns}, ${catalogTime('l.created_at')}, (${rank})::text as cursor_rank ${tables}
    ${filter} order by ${order}l.created_at desc,l.id desc limit ${bind(page.size + 1)}`;
  return {sql, values};
}

function residenceSelection(page: CatalogPage) {
  const values = [page.search, page.after?.time || null, page.after?.id || null, page.size + 1];
  const sql = `select h.*, ${catalogTime('h.registered_at')} from private.residence_catalog h
    where ($1='' or strpos(lower(h.name),$1)>0 or strpos(lower(h.location),$1)>0 or strpos(lower(h.manager_contact_name),$1)>0
      or strpos(lower(h.city),$1)>0 or strpos(lower(h.region),$1)>0)
    and ($2::timestamptz is null or (h.registered_at,h.id)<($2::timestamptz,$3::uuid))
    order by h.registered_at desc,h.id desc limit $4::int`;
  return {sql, values};
}

function catalogResponse(data: unknown) {
  const body = JSON.stringify(data);
  const digest = createHash('sha256').update(body).digest('base64url');
  return { body, etag: `W/"pv-catalog-${digest}"` };
}

type CatalogResponse = ReturnType<typeof catalogResponse>;
type CachedPage = { response: CatalogResponse; ids: string[]; signature: string };

function sendCatalog(req: Request, res: Response, payload: CatalogResponse, cacheable = true) {
  res.type('json');
  if (!cacheable) return res.set('Cache-Control','private, no-store').send(payload.body);
  res.set({ 'Cache-Control': 'public, no-cache, max-age=0, must-revalidate', ETag: payload.etag });
  // Keep conditional GETs effective even when the client forces revalidation.
  // The caller has already checked maintenance and publication at the origin.
  const validator = req.get('If-None-Match');
  if (validator?.split(',').some(tag => {
    const candidate = tag.trim();
    return candidate === '*' || candidate.replace(/^W\//,'') === payload.etag.slice(2);
  })) return res.status(304).end();
  return res.send(payload.body);
}

function signature(rows: any[]) {
  return JSON.stringify(rows.map(({cursor_rank, cursor_time, ...row}) => row).sort((a,b) => a.id.localeCompare(b.id)));
}

/** Popular pages coalesce an expensive cold read. Every warm response checks the
 * current publication and projected fields of its bounded set of items. */
function createPageCache() {
  const entries = new Map<string, { page: CachedPage; expires: number }>();
  const inflight = new Map<string, Promise<CachedPage>>();
  return async (key: string | undefined, load: () => Promise<CachedPage>, verify: (ids: string[]) => Promise<any[]>) => {
    if (!key) return (await load()).response;
    const pending = inflight.get(key);
    const entry = entries.get(key);
    const cached = pending ? await pending : entry && entry.expires > Date.now() ? entry.page : undefined;
    if (cached && cached.ids.length && signature(await verify(cached.ids)) === cached.signature) return cached.response;
    // A different request may have refreshed the page while this read checked it.
    const latest = inflight.get(key);
    if (latest && latest !== pending) {
      const page = await latest;
      if (page.ids.length && signature(await verify(page.ids)) === page.signature) return page.response;
    }
    const request = load();
    inflight.set(key, request);
    try {
      const page = await request;
      if (page.ids.length && Buffer.byteLength(page.response.body) <= 256 * 1024) {
        if (entries.size >= 32 && !entries.has(key)) entries.delete(entries.keys().next().value!);
        entries.set(key, { page, expires: Date.now() + 20_000 });
      } else entries.delete(key);
      return page.response;
    } finally {
      if (inflight.get(key) === request) inflight.delete(key);
    }
  };
}

function pageResult(rows: any[], size: number, items: unknown[]): CachedPage {
  const kept = rows.slice(0,size);
  return { response: catalogResponse({items, nextCursor: rows.length > size ? catalogCursor(kept[kept.length - 1]) : null}),
    ids: kept.map(row => row.id), signature: signature(kept) };
}

async function readMarketPage(db: SupabaseDatabase, page: MarketPage) {
  const {sql,values} = marketSelection(page);
  // Select a bounded page before reading its details. Keeping both parts in
  // one statement also makes selection and decoration see the same snapshot.
  const rows = await db.publicRows(`with listing_page as materialized (${sql})
    select l.*, ${marketDiscount}, (select row_to_json(details) from (select ${marketDecorations}) details) as decorations
    from listing_page l order by l.cursor_rank::numeric desc, l.created_at desc, l.id desc`, values);
  const selected = rows.map(({decorations, ...row}) => row);
  const items = rows.slice(0,page.size).map(({decorations, ...row}) => product({...row,...decorations}));
  return pageResult(selected, page.size, items);
}

export function installCatalog(app: Express, db: SupabaseDatabase) {
  installNearbyStores(app,db);
  const cachedMarket = createPageCache();
  const cachedResidences = createPageCache();
  const popularSize = (size: number) => size === CATALOG_PAGE_SIZE || size === CATALOG_PREVIEW_SIZE;
  app.get('/api/hostels', route(async (req, res) => {
    if (req.query.paged !== '1') return res.json((await db.publicRows('select * from private.residence_catalog order by registered_at desc')).map(residence));
    const page = catalogPage(req.query);
    const key = !page.search && !page.after && popularSize(page.size) ? String(page.size) : undefined;
    const data = await cachedResidences(key, async () => {
      const {sql,values} = residenceSelection(page);
      const rows = await db.publicRows(sql,values);
      return pageResult(rows,page.size,rows.slice(0,page.size).map(residence));
    }, ids => db.publicRows('select h.* from private.residence_catalog h where h.id=any($1::uuid[])',[ids]));
    return sendCatalog(req,res,data);
  }));
  app.get('/api/hostels/:id', route(async (req, res) => {
    const rows = await db.publicRows('select * from private.residence_catalog where id = $1', [uuid(req.params.id)]);
    if (!rows.length) throw new ApiError(404, 'Residence not found.'); return res.json(residence(rows[0]));
  }));
  app.get('/api/digital-market/products', route(async (req, res) => {
    // includeAll and sellerEmail never widen a public query into private inventory.
    if (req.query.paged !== '1') return res.json(await publicProducts(db, req.query.storeId ? uuid(req.query.storeId) : undefined));
    const page = marketPage(req.query);
    const popular = !page.search && !page.after && !page.ids && !page.related && !page.map && page.category === 'All' &&
      page.sort === 'featured' && page.min === null && page.max === null && popularSize(page.size);
    const key = popular ? JSON.stringify([page.size,page.storeId,page.available]) : undefined;
    // Approval, withdrawal and expiration change the same signature as a listing price update.
    const data = await cachedMarket(key, () => readMarketPage(db,page), ids => db.publicRows(
      `select ${marketColumns}, ${marketDiscount} ${marketTables} where l.id=any($1::uuid[])`,[ids]));
    return sendCatalog(req,res,data,!page.ids || page.ids.length === 1);
  }));
  app.get('/api/digital-market/stores/:id', route(async (req, res) => {
    const id = uuid(req.params.id);
    const rows = await db.publicRows(`select s.*,
      (select coalesce(round(avg(r.rating),1),0) from private.market_reviews_public r where r.store_id = s.id) as rating,
      (select count(*) from private.market_reviews_public r where r.store_id = s.id) as rating_count
      from private.store_catalog s where s.id = $1`, [id]);
    if (!rows.length) throw new ApiError(404, 'Store not found.');
    if (req.query.profile === '1') return sendCatalog(req,res,catalogResponse({ store: store(rows[0]) }));
    return res.json({ store: store(rows[0]), products: await publicProducts(db, id) });
  }));
}
