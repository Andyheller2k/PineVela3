import { createHash } from 'node:crypto';
import type { Express } from 'express';
import type { PoolClient } from 'pg';
import { MARKET_CATEGORIES, marketCategoryKeywords } from '../catalogFilters.js';
import { AttemptBudgets, WorkPool } from '../resourceSecurity.js';
import type { AuthRequest, SupabaseAuth } from './auth.js';
import { callCompanionInference } from './companionInference.js';
import { ApiError, uuid } from './db.js';
import { marketBodyFields, marketRoute as route } from './marketHttp.js';
import { buyer } from './orders.js';
import { sellerStore, storePlan } from './storeSetup.js';

const base = '/api/digital-market/insights';
const primary = ['primary'], seller = ['seller'];
const minute = 60000, sampleSize = 3;

type ItemCount = { id: string; title: string; count: number };
type SearchCount = ItemCount & { kind: string; category: string };
type CategoryCount = { kind: string; category: string; week: number; priorWeek: number };
type Trend = { category: string; week: number; priorWeek: number; searches: number };
type Snapshot = { asOf: string; sold: ItemCount[]; searches: ItemCount[]; trends: Trend[] };

const categories = MARKET_CATEGORIES.filter(category => category !== 'All' && category !== 'Services')
  .map(category => ({ category, keywords: marketCategoryKeywords(category) }));

function categoryBucket(kind: string, label: string) {
  if (kind === 'service') return 'Services';
  const text = label.toLowerCase();
  return categories.find(group => group.keywords.some(word => text.includes(word)))?.category ?? 'Other items';
}

export function summarizeCategoryDemand(sales: CategoryCount[], searches: SearchCount[]) {
  const groups = new Map<string, Trend>();
  const bin = (kind: string, label: string) => {
    const category = categoryBucket(kind, label);
    const entry = groups.get(category) ?? { category, week: 0, priorWeek: 0, searches: 0 };
    groups.set(category, entry);
    return entry;
  };
  for (const row of sales) {
    const entry = bin(row.kind, row.category);
    entry.week += row.week;
    entry.priorWeek += row.priorWeek;
  }
  for (const row of searches) bin(row.kind, row.category).searches += row.count;
  return [...groups.values()].sort((a, b) => b.week - a.week || b.searches - a.searches || a.category.localeCompare(b.category));
}

async function loadDemand(c: PoolClient): Promise<Snapshot> {
  const { rows: [sales] } = await c.query<{ sold: ItemCount[]; categories: CategoryCount[] }>(`with completed as materialized (
    select l.id,l.title,l.kind,l.category,o.quantity,o.buyer_context_id,o.handover_verified_at
    from public.market_orders o join private.listing_catalog l on l.id=o.listing_id
    where o.status='completed' and o.handover_verified_at>now()-interval '30 days'
  ), sold as (
    select id,title,sum(quantity)::float8 as count from completed group by id,title
    having count(distinct buyer_context_id)>=$1 order by count desc,id limit 8
  ), categories as (
    select kind,category,
      case when count(distinct buyer_context_id) filter(where handover_verified_at>now()-interval '7 days')>=$1
        then sum(quantity) filter(where handover_verified_at>now()-interval '7 days')::float8 else 0 end as week,
      case when count(distinct buyer_context_id) filter(where handover_verified_at<=now()-interval '7 days')>=$1
        then sum(quantity) filter(where handover_verified_at<=now()-interval '7 days')::float8 else 0 end as "priorWeek"
    from completed where handover_verified_at>now()-interval '14 days' group by kind,category
  ) select coalesce((select json_agg(s order by s.count desc,s.id) from sold s),'[]'::json) as sold,
    coalesce((select json_agg(t) from categories t where t.week>0 or t."priorWeek">0),'[]'::json) as categories`, [sampleSize]);
  const { rows: searches } = await c.query<SearchCount>(`select l.id,l.title,l.kind,l.category,sum(s.hits)::float8 as count
    from private.market_search_counts s join private.listing_catalog l on l.id=s.listing_id
    where s.day>=timezone('UTC',now())::date-29 group by l.id,l.title,l.kind,l.category
    having sum(s.hits)>=$1 order by count desc,l.id limit 32`, [sampleSize]);
  return { asOf: new Date().toISOString(), sold: sales.sold,
    searches: searches.slice(0, 8).map(({ id, title, count }) => ({ id, title, count })),
    trends: summarizeCategoryDemand(sales.categories, searches) };
}

async function requireInsights(c: PoolClient, actor: AuthRequest['actor']) {
  const store = await sellerStore(c, actor);
  if (await storePlan(c, store.id) === 'default' || !(await c.query('select private.store_is_public($1) as active', [store.id])).rows[0]?.active)
    throw new ApiError(403, 'Market Insights requires an active Pine Star or Pine Pro store.', 'market_insights_plan');
}

export function installMarketInsights(app: Express, auth: SupabaseAuth) {
  const { db } = auth;
  const budgets = new AttemptBudgets(), jobs = new WorkPool(1, 3);
  let snapshot: { data: Snapshot; until: number } | undefined;
  let analysis: { key: string; text: string; until: number } | undefined;
  const read = (req: AuthRequest) => db.authorizedRead(req.actor, seller, async c => {
    await requireInsights(c, req.actor);
    if (!snapshot || Date.now() >= snapshot.until) {
      snapshot = { data: await loadDemand(c), until: Date.now() + 5 * minute };
      return snapshot.data;
    }
    const report = snapshot.data;
    const ids = [...new Set([...report.sold, ...report.searches].map(item => item.id))];
    if (!ids.length) return report;
    const { rows } = await c.query<{ id: string }>('select id from private.listing_catalog where id=any($1::uuid[])', [ids]);
    const visible = new Set(rows.map(item => item.id));
    return { ...report, sold: report.sold.filter(item => visible.has(item.id)), searches: report.searches.filter(item => visible.has(item.id)) };
  });

  app.post(`${base}/search`, auth.require(primary), route(async (req, res) => {
    marketBodyFields(req.body, ['listingId', 'analyticsConsent']);
    if (req.body.analyticsConsent !== true) throw new ApiError(400, 'Analytics consent is required for search counts.');
    const id = uuid(req.body.listingId);
    budgets.reserve([{ scope: 'market-search-count', identity: req.actor.contextId, maximum: 24, windowMs: 60 * minute }]);
    await db.authorizedSystem(req.actor, primary, async c => {
      await buyer(c, req.actor);
      await c.query(`insert into private.market_search_counts(listing_id,day,slot,hits)
        select l.id,d.day,(d.day-date '2020-01-01') % 31,1 from private.listing_catalog l
        cross join (select timezone('UTC',now())::date as day) d where l.id=$1
        on conflict(listing_id,slot) do update set day=excluded.day,
          hits=case when market_search_counts.day=excluded.day then least(1000000,market_search_counts.hits+1) else 1 end`, [id]);
    });
    res.status(204).end();
  }));

  app.get(base, auth.require(seller), route(async (req, res) => res.json(await read(req))));

  app.post(`${base}/analyze`, auth.require(seller), route(async (req, res) => {
    marketBodyFields(req.body, []);
    const data = await read(req);
    if (!data.trends.length) throw new ApiError(409, 'There is not enough recent activity for an AI analysis yet.', 'market_insights_sparse');
    budgets.reserve([{ scope: 'market-demand-summary', identity: req.actor.contextId, maximum: 6, windowMs: 60 * minute }]);
    const key = createHash('sha256').update(JSON.stringify(data.trends)).digest('hex');
    const text = await jobs.run(async () => {
      if (analysis?.key === key && Date.now() < analysis.until) return analysis.text;
      const result = await callCompanionInference([
        { role: 'system', content: 'Analyze these anonymous PineMarket category counts for a merchant. Write up to 120 words in plain text. Give two practical stocking or listing suggestions grounded in the numbers. Week and priorWeek are the last seven days and the preceding seven days of verified units or bookings. A zero can mean too few buyers to show a figure. Searches counts opt-in catalogue matches over 30 days, not purchases. Only cite the supplied figures. Avoid predictions, invented trends or promises. Do not use personal information.' },
        { role: 'user', content: JSON.stringify(data.trends) },
      ]);
      const reply = result?.choices?.[0];
      const content = reply?.message?.content?.trim();
      if (reply?.finish_reason !== 'stop' || typeof content !== 'string' || !content || content.length > 1600)
        throw new ApiError(502, 'The AI could not finish its market analysis. Please try again.');
      analysis = { key, text: content, until: Date.now() + 60 * minute };
      return content;
    });
    // Renewal reversal, expiry or logout can happen while the model runs.
    await db.authorizedRead(req.actor, seller, c => requireInsights(c, req.actor));
    res.json({ analysis: text, asOf: data.asOf });
  }));
}
