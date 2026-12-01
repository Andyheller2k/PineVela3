export const MARKET_OFFER_KINDS = ['discount', 'special', 'spotlight'] as const;
export const MARKET_OFFER_DAYS = [7, 14, 30] as const;
export const MAX_OPEN_MARKET_OFFERS = 3;
export type MarketOfferKind = typeof MARKET_OFFER_KINDS[number];

export const marketOfferLabels: Record<MarketOfferKind, string> = {
  discount: 'Discount', special: 'Special offer', spotlight: 'Premium spotlight',
};

export function formatMarketOfferPrice(price: number, currency: string) {
  return `${currency} ${price.toLocaleString('en-GH', { maximumFractionDigits: 2 })}`;
}

export function marketDiscountPercent(price: number, regularPrice: number | null) {
  const priceCents = Math.round(price * 100);
  const regularCents = Math.round((regularPrice ?? 0) * 100);
  if (!Number.isSafeInteger(priceCents) || !Number.isSafeInteger(regularCents) || priceCents < 0 || regularCents <= priceCents) return null;
  return Math.floor(100 * (regularCents - priceCents) / regularCents);
}

export type MarketOffer = {
  id: string;
  listingId: string;
  photoUrl: string;
  kind: MarketOfferKind;
  title: string;
  details: string;
  price: number;
  regularPrice: number | null;
  currency: string;
  optionId: string | null;
  optionLabel: string | null;
  storeName: string;
  isService: boolean;
  expiresAt: string | null;
};

export type ReviewedMarketOffer = MarketOffer & {
  status: 'pending' | 'approved' | 'rejected' | 'withdrawn';
  days: number;
  visible: boolean;
  listingTitle: string;
  reviewNote: string | null;
};
