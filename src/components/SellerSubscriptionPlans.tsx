import { useId, useState } from 'react';
import { ArrowRight, BadgeCheck, CheckCircle2, Star, Store, TrendingUp } from 'lucide-react';
import { MARKET_PLANS, PLAN_LIMITS, type MarketPlan } from '../../marketPlans';
import { SELLER_PLAN_NAMES, formatSellerPlanPrice, sellerPlanPrice, type SellerPlanPrices } from '../lib/sellerPlanPricing';
import '../sellerSubscriptions.css';

const marketInsightsBenefit = 'AI market analysis with tips on what to stock and when to list';

const planDetails = {
  default: {
    icon: Store,
    description: 'Everything needed to begin selling.',
    benefits: ['Four PineVela store covers and the standard logo'],
  },
  star: {
    icon: Star,
    description: 'A brighter presence for growing stores.',
    benefits: ['Glowing PineVela badges on your listings', 'Custom store logo and cover uploads', marketInsightsBenefit],
  },
  pro: {
    icon: TrendingUp,
    description: 'More publishing capacity for established stores.',
    benefits: ['Glowing badges and golden listing frames', 'Custom store logo and cover uploads', 'Priority in featured searches', marketInsightsBenefit],
  },
};

export default function SellerSubscriptionPlans({ currentPlan, prices, busy, error, onChoose, onKeep, accountOnly = false }: {
  currentPlan: MarketPlan;
  prices?: SellerPlanPrices;
  busy: boolean;
  error?: string;
  onChoose: (plan: MarketPlan) => void;
  onKeep: () => void;
  accountOnly?: boolean;
}) {
  const id = useId();
  const [pickedPlan, setPickedPlan] = useState<MarketPlan>();
  const selectedPlan = pickedPlan ?? currentPlan;
  const plans = accountOnly ? [currentPlan] : MARKET_PLANS;

  return (
    <div data-seller-subscriptions data-current-plan={currentPlan} data-account-only={accountOnly || undefined} aria-busy={busy}>
      <header className="seller-plans-banner">
        <div>
          <p className="seller-plans-brand"><Star size={14} fill="currentColor" aria-hidden="true" /> PineVela seller plans</p>
          <h2>{accountOnly ? 'Your seller subscription' : 'Make your store stand out.'}</h2>
        </div>
        <div className="seller-plans-current">
          <span>Current plan</span>
          <strong><BadgeCheck size={19} aria-hidden="true" /> Pine {SELLER_PLAN_NAMES[currentPlan]}</strong>
        </div>
      </header>

      {!accountOnly && (
        <div className="seller-plans-picker" role="group" aria-label="Choose a seller plan">
          {MARKET_PLANS.map(plan => (
            <button key={plan} type="button" aria-pressed={plan === selectedPlan} aria-controls={`${id}-${plan}`}
              data-seller-plan-select={plan} disabled={busy} onClick={() => setPickedPlan(plan)}>
              Pine {SELLER_PLAN_NAMES[plan]}
            </button>
          ))}
        </div>
      )}

      <div className="seller-plan-grid">
        {plans.map(plan => {
          const { icon: Icon, description, benefits } = planDetails[plan];
          const limits = PLAN_LIMITS[plan];
          const isCurrent = plan === currentPlan;
          const priceAvailable = sellerPlanPrice(prices, plan) !== undefined;
          const cardId = `${id}-${plan}`;
          return (
            <article key={plan} id={cardId} className="seller-plan-card" data-plan-id={plan}
              data-selected-plan={(accountOnly || plan === selectedPlan) || undefined} data-is-current={isCurrent || undefined}
              aria-labelledby={`${cardId}-name`}>
              <div className="seller-plan-card-heading">
                <span className="seller-plan-icon"><Icon size={25} fill={plan === 'star' ? 'currentColor' : undefined} aria-hidden="true" /></span>
                {isCurrent && <span className="seller-plan-current-tag"><BadgeCheck size={16} aria-hidden="true" /> Current plan</span>}
              </div>
              <h3 id={`${cardId}-name`}>Pine {SELLER_PLAN_NAMES[plan]}</h3>
              <p className="seller-plan-description">{description}</p>
              <dl className="seller-plan-capacity" aria-label="Plan limits">
                <div><dt>Items</dt><dd>{limits.items}</dd></div>
                <div><dt>Services</dt><dd>{limits.services}</dd></div>
                <div><dt>Stock units</dt><dd>{limits.inventory}</dd></div>
              </dl>
              <ul className="seller-plan-benefits">
                {benefits.map(benefit => <li key={benefit}><CheckCircle2 size={16} aria-hidden="true" />{benefit}</li>)}
              </ul>
              {!accountOnly && (
                <div className="seller-plan-purchase">
                  <p aria-live="polite" className="seller-plan-price">
                    <strong data-subscription-price={plan}>{formatSellerPlanPrice(prices, plan)}</strong>
                    {priceAvailable && <span> / month</span>}
                  </p>
                  <button className="seller-plan-upgrade" type="button" data-subscription-checkout={plan}
                    disabled={busy || !priceAvailable} onClick={() => onChoose(plan)}>
                    {busy ? 'Opening checkout…' : `${isCurrent ? 'Renew' : 'Choose'} Pine ${SELLER_PLAN_NAMES[plan]}`}
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </div>

      {error && <p role="alert" className="seller-plan-payment-error">{error}</p>}
      <footer className="seller-plans-footer">
        <p>{accountOnly ? 'Plan purchases and renewals are not available in this Android app.' : 'Review the total in secure checkout. Plans do not debit automatically.'}</p>
        <button className="seller-plan-keep" type="button" disabled={busy} onClick={onKeep}>Back to my store</button>
      </footer>
    </div>
  );
}
