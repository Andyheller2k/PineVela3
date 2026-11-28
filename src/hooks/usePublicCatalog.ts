import { useEffect, useMemo, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { CATALOG_PAGE_SIZE, CATALOG_SEARCH_LENGTH } from '../../catalogFilters';
import { marketListingAvailable } from '../../marketListingAvailability';
import type { MarketProductItem } from '../components/MarketItemCard';
import { filterMarketCatalog, isMarketService } from '../lib/marketCatalog';
import { relatedListings } from '../lib/marketPages';
import { filterResidences, type Residence } from '../lib/residenceCatalog';

type CatalogResult<T> = { items: T[]; nextCursor: string | null };
type Listing = MarketProductItem & { sellerPhone?: string; sellerName?: string };
type MarketFilters = {
  search?: string; category?: string; sort?: string; min?: number; max?: number;
  size?: number; storeId?: string; available?: boolean; map?: boolean; related?: Listing;
};

function useSearchText(value: string) {
  const normalized = value.trim().toLowerCase().replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, CATALOG_SEARCH_LENGTH);
  const [text, setText] = useState(normalized);
  useEffect(() => {
    const timer = setTimeout(() => setText(normalized), 250);
    return () => clearTimeout(timer);
  }, [normalized]);
  return text;
}

async function readPage<T>(url: string, signal: AbortSignal, legacy: (items: T[]) => T[]): Promise<CatalogResult<T>> {
  const response = await fetch(url, { signal, credentials: 'omit' });
  if (!response.ok) throw new Error('Could not load the catalog.');
  const data = await response.json();
  if (Array.isArray(data)) return { items: legacy(data), nextCursor: null };
  if (!Array.isArray(data?.items) || (data.nextCursor !== null && typeof data.nextCursor !== 'string'))
    throw new Error('The catalog returned an invalid page.');
  return data;
}

function mergePages<T extends {id:string}>(pages: readonly {items:T[]}[] | undefined): T[] {
  const unique = new Map<string, T>();
  for (const page of pages || []) for (const item of page.items) if (!unique.has(item.id)) unique.set(item.id,item);
  return [...unique.values()];
}

function useCatalogPages<T extends {id:string}>(url: string, enabled: boolean, legacy: (items: T[]) => T[]) {
  const query = useInfiniteQuery({
    queryKey: ['public-catalog', url], enabled, initialPageParam: null as string | null,
    queryFn: ({ signal, pageParam }) => readPage<T>(pageParam ? `${url}&after=${encodeURIComponent(pageParam)}` : url, signal, legacy),
    getNextPageParam: page => page.nextCursor ?? undefined,
    staleTime: 30_000, gcTime: 120_000, refetchOnWindowFocus: true,
  });
  const items = useMemo(() => mergePages(query.data?.pages), [query.data]);
  return { query, items };
}

export function usePublicMarket(filters: MarketFilters, enabled = true) {
  const { search = '', category = 'All', sort = 'featured', min = 0, max = 5000, size = CATALOG_PAGE_SIZE,
    storeId, available, map, related } = filters;
  const text = useSearchText(search);
  const params = new URLSearchParams({ paged: '1', limit: String(size) });
  if (text) params.set('q',text);
  if (category !== 'All') params.set('category',category);
  if (sort !== 'featured') params.set('sort',sort);
  if (min > 0) params.set('min',String(min));
  if (max < 5000) params.set('max',String(max));
  if (storeId) params.set('storeId',storeId);
  if (available) params.set('available','1');
  if (map) params.set('map','1');
  if (related) params.set('related',related.id);
  const result = useCatalogPages<Listing>(`/api/digital-market/products?${params}`, enabled, listings => {
    const scoped = storeId ? listings.filter(item => item.storeId === storeId) : listings;
    if (related) return relatedListings(related, scoped);
    if (map) return scoped.filter(item => isMarketService(item) && marketListingAvailable(item));
    return filterMarketCatalog(available ? scoped.filter(marketListingAvailable) : scoped, text, category, min, max, sort);
  });
  return { ...result, searchText: text };
}

export function usePublicResidences(search = '', size = CATALOG_PAGE_SIZE, enabled = true) {
  const text = useSearchText(search);
  const params = new URLSearchParams({ paged: '1', limit: String(size) });
  if (text) params.set('q',text);
  return useCatalogPages<Residence>(`/api/hostels?${params}`, enabled, homes => filterResidences(homes, text));
}

function readListings(ids: string[], signal: AbortSignal) {
  const params = new URLSearchParams({ paged: '1', limit: String(ids.length), ids: ids.join(',') });
  return readPage<Listing>(`/api/digital-market/products?${params}`, signal, listings => listings.filter(item => ids.includes(item.id)));
}

export function usePublicListing(id: string | undefined) {
  return useQuery({
    queryKey: ['public-catalog-detail', 'listing', id], enabled: Boolean(id),
    queryFn: async ({ signal }) => (await readListings([id!],signal)).items.find(item => item.id === id) ?? null,
    staleTime: 0,
  });
}

export function usePublicResidence(id: string | null, enabled = true) {
  return useQuery<Residence | null>({
    queryKey: ['public-catalog-detail', 'residence', id], enabled: Boolean(id) && enabled,
    queryFn: async ({ signal }) => {
      const response = await fetch(`/api/hostels/${encodeURIComponent(id!)}`, { signal, credentials: 'omit' });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error('This residence could not load.');
      const data = await response.json();
      return data?.id === id ? data : null;
    },
  });
}

export function useSavedListings(accountId: string | undefined, ids: string[], enabled: boolean) {
  const query = useInfiniteQuery({
    queryKey: ['saved-listings', accountId, ids], enabled: enabled && ids.length > 0, initialPageParam: 0,
    queryFn: async ({ signal, pageParam }) => {
      const next = pageParam + CATALOG_PAGE_SIZE;
      const page = await readListings(ids.slice(pageParam,next), signal);
      return { items: page.items, next };
    },
    getNextPageParam: page => page.next < ids.length ? page.next : undefined,
    staleTime: 30_000, gcTime: 120_000,
  });
  const items = useMemo(() => mergePages(query.data?.pages), [query.data]);
  return { query, items };
}
