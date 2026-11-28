import { useEffect, useRef } from 'react';
import { CATALOG_SEARCH_LENGTH } from '../../catalogFilters';
import { marketRequest } from '../lib/marketRequests';

/** Only send the ID of a matched listing once per dashboard visit. A buyer's
 * typed search remains in the catalogue and is never copied to the counters. */
export function useMarketSearchCount(account: string | undefined, input: string, resolved: string,
  items: readonly { id: string; title: string }[], enabled: boolean) {
  const seen = useRef<{ account?: string; ids: Set<string> }>({ ids: new Set() });
  const search = input.trim().toLowerCase().slice(0, CATALOG_SEARCH_LENGTH);
  const matched = enabled && search.length >= 3 && search === resolved
    ? items.find(item => item.title.toLowerCase().includes(search))?.id : undefined;
  useEffect(() => {
    if (seen.current.account !== account) seen.current = { account, ids: new Set() };
    if (!account || !matched || seen.current.ids.has(matched) || seen.current.ids.size >= 24) return;
    const timer = window.setTimeout(() => {
      if (window.PineVelaAnalytics?.choice() !== 'granted') return;
      seen.current.ids.add(matched);
      void marketRequest(account, '/api/digital-market/insights/search', { method: 'POST',
        body: JSON.stringify({ listingId: matched, analyticsConsent: true }) }).catch(() => {});
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [account, matched, search]);
}
