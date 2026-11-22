import { useLocation, useNavigate } from 'react-router-dom';
import type { MarketPriceOption } from '../components/MarketPriceOptions';

/** Keep each listing's choice when returning through browser history. */
export function useListingPrice(options?: readonly MarketPriceOption[]) {
  const { pathname, search, hash, state } = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(search);
  const saved = params.get('price');
  const idIndex = options?.findIndex(option => option.id === saved) ?? -1;
  // Existing sign-in and notification links can carry a numeric price index.
  const linkIndex = saved && /^\d+$/.test(saved) ? Number(saved) : -1;
  const requestedIndex = idIndex >= 0 ? idIndex : linkIndex;
  const explicit = Boolean(options?.[requestedIndex]);
  const index = explicit ? requestedIndex : options?.length ? 0 : -1;

  const select = (nextIndex: number) => {
    const option = options?.[nextIndex];
    if (!option) return;
    const value = option.id || String(nextIndex);
    if (saved === value) return;
    params.set('price', value);
    navigate({ pathname, search: `?${params}`, hash }, { replace: true, state, preventScrollReset: true });
  };

  return { index, option: options?.[index], explicit, select };
}
