import type { MarketProductItem } from '../components/MarketItemCard';
import { compareMarketPriority } from '../../marketPlans';
import { marketCategoryKeywords } from '../../catalogFilters';
import {isMarketService as savedServiceKind} from '../../marketListingAvailability';

export const matchesMarketCategory = (productCategory: string = '', selectedCat: string = '') => {
  if (!selectedCat || selectedCat === 'All') return true;
  const pCat = (productCategory || '').toLowerCase().trim();
  const sCat = selectedCat.toLowerCase().trim();

  if (!pCat) return true;
  if (pCat === sCat || pCat.includes(sCat) || sCat.includes(pCat)) return true;

  return marketCategoryKeywords(sCat).some(word => pCat.includes(word));
};
export function isMarketService(product: MarketProductItem) {
  return savedServiceKind(product);
}
export function filterMarketCatalog(products: MarketProductItem[], query: string, category: string, min: number, max: number, sort: string) {
  const search = query.toLowerCase().trim();
  return products.filter(product => {
    if (category !== 'All' && (category === 'Services' ? !isMarketService(product) : isMarketService(product) || !matchesMarketCategory(product.category, category))) return false;
    if (search && ![product.title, product.description, product.storeName, product.category].some(value => value?.toLowerCase().includes(search))) return false;
    const price = Number(product.price) || 0;
    return price >= min && (max >= 5000 || price <= max);
  }).sort((a, b) => {
    if (sort === 'price-asc') return a.price - b.price;
    if (sort === 'price-desc') return b.price - a.price;
    if (sort === 'newest') return (b.id || '').localeCompare(a.id || '');
    return compareMarketPriority(a, b);
  });
}
