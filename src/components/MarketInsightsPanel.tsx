import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { marketRequest } from '../lib/marketRequests';
import '../marketWishlist.css';

const endpoint = '/api/digital-market/insights';
type ResultCount = { id: string; title: string; count: number };
type Trend = { category: string; week: number; priorWeek: number; searches: number };
type Insights = { asOf: string; sold: ResultCount[]; searches: ResultCount[]; trends: Trend[] };

function RankedListings({ title, empty, items, unit }: { title: string; empty: string; items: ResultCount[]; unit: string }) {
  return <article className="wishlist-card"><h3>{title}</h3>
    {items.length ? <ol className="wishlist-insights-list">{items.map(item => <li key={item.id}><span>{item.title}</span><strong>{item.count.toLocaleString()} {unit}</strong></li>)}</ol>
      : <p className="wishlist-caption">{empty}</p>}
  </article>;
}

export default function MarketInsightsPanel({ account, eligible, onPlans }: { account: string; eligible: boolean; onPlans: () => void }) {
  const report = useQuery({ queryKey: ['market-insights', account], enabled: eligible, retry: false, gcTime: 0, staleTime: 60_000,
    queryFn: ({ signal }) => marketRequest<Insights>(account, endpoint, { signal }) });
  const [analysis, setAnalysis] = useState('');
  const [analyzing, setAnalyzing] = useState(false), [error, setError] = useState('');
  const analyze = async () => {
    if (analyzing || !eligible) return;
    setAnalyzing(true); setError('');
    try {
      const result = await marketRequest<{ analysis: string }>(account, `${endpoint}/analyze`, { method: 'POST', body: '{}' });
      setAnalysis(result.analysis);
    } catch {
      setError('The AI analysis is unavailable right now. Try again shortly.');
    } finally { setAnalyzing(false); }
  };
  return <section className="wishlist-workspace" data-market-insights>
    <header><h2>Market insights</h2><p className="wishlist-caption">See what sells and what shoppers are looking for on PineMarket.</p></header>
    {!eligible ? <article className="wishlist-card">
      <h3>Available with Pine Star and Pine Pro</h3>
      <p className="wishlist-caption">See popular listings and get AI suggestions based on recent demand.</p>
      <button type="button" className="wishlist-action pv-primary-action" onClick={onPlans}>View seller plans</button>
    </article> : report.isPending ? <p role="status">Loading market insights…</p> : report.isError ? <p role="alert">
      {report.error.message} <button type="button" className="wishlist-action" onClick={() => void report.refetch()}>Try again</button>
    </p> : <>
      <p className="wishlist-caption">Updated {new Date(report.data.asOf).toLocaleString('en-GH', { dateStyle: 'medium', timeStyle: 'short' })}</p>
      <div className="wishlist-insights-grid">
        <RankedListings title="Top sellers · 30 days" empty="There aren’t enough verified sales to rank listings yet." items={report.data.sold} unit="units" />
        <RankedListings title="Popular search matches · 30 days" empty="There aren’t enough opt-in search matches yet." items={report.data.searches} unit="matches" />
      </div>
      <article className="wishlist-card"><h3>Weekly category trends</h3>
        {report.data.trends.length ? <ul className="wishlist-insights-list">{report.data.trends.map(trend => <li key={trend.category}>
          <span>{trend.category}</span><span>Last 7 days <b>{trend.week || '—'}</b> · Prior 7 days <b>{trend.priorWeek || '—'}</b></span>
        </li>)}</ul> : <p className="wishlist-caption">Weekly trends will appear once enough activity is recorded.</p>}
        <p className="wishlist-caption">Sales count verified handovers. Small samples are hidden. A search match means a shopper’s query matched a listing title.</p>
      </article>
      <article className="wishlist-card"><h3>AI market analysis</h3>
        <p className="wishlist-caption">Get suggestions for what to stock and when to list, based on the category totals above.</p>
        <button type="button" className="wishlist-action pv-primary-action" disabled={analyzing || !report.data.trends.length} onClick={() => void analyze()}>
          <Sparkles size={16} aria-hidden="true" />{analyzing ? 'Analyzing demand…' : 'Analyze demand'}
        </button>
        {error && <p className="wishlist-error" role="alert">{error}</p>}
        {analysis && <div className="whitespace-pre-line" role="status">{analysis}</div>}
      </article>
    </>}
  </section>;
}
