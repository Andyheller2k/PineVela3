import { isMarketService, marketListingAvailable } from '../../marketListingAvailability';
import type { MarketProductItem } from '../components/MarketItemCard';

export function listingPage(id: string, signedInBuyer: boolean) {
  return `${signedInBuyer ? '/user/dashboard' : '/pinemarket'}/items/${encodeURIComponent(id)}`;
}

export function storePage(id: string, signedInBuyer: boolean) {
  return `${signedInBuyer ? '/user/dashboard' : '/pinemarket'}/stores/${encodeURIComponent(id)}`;
}

/** Rank locally from the existing public catalogue; never include the current listing. */
export function relatedListings(product: MarketProductItem, catalog: readonly MarketProductItem[]) {
  const seen = new Set([product.id]);
  return catalog.filter(item => {
    if (seen.has(item.id) || !marketListingAvailable(item)) return false;
    seen.add(item.id);
    return isMarketService(item) === isMarketService(product);
  }).map((item, index) => ({ item, index, score:
    (item.category === product.category ? 4 : 0) +
    (product.serviceCategory && item.serviceCategory === product.serviceCategory ? 3 : 0) +
    (product.sellerUniversity && item.sellerUniversity === product.sellerUniversity ? 1 : 0),
  })).sort((a, b) => b.score - a.score || a.index - b.index).map(row => row.item);
}
