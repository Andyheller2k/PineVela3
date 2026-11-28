import type { MarketPlan } from '../../marketPlans';

export const SELLER_PLAN_NAMES: Record<MarketPlan, string> = { default: 'Default', star: 'Star', pro: 'Pro' };
export type SellerPlanPrices = Readonly<Partial<Record<MarketPlan, number>>>;

export function sellerPlanPrice(prices: SellerPlanPrices | undefined, plan: MarketPlan): number | undefined {
  const price = prices?.[plan];
  return typeof price === 'number' && Number.isFinite(price) && price >= 0 ? price : undefined;
}

/** Display only loaded admin settings, never the code-default preview rates. */
export function formatSellerPlanPrice(prices: SellerPlanPrices | undefined, plan: MarketPlan): string {
  const price = sellerPlanPrice(prices, plan);
  return price === undefined ? prices ? 'Price unavailable' : 'Loading prices…' : `GH₵${price.toFixed(2)}`;
}
