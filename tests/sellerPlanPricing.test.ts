import assert from 'node:assert/strict';
import test from 'node:test';
import { formatSellerPlanPrice, sellerPlanPrice } from '../src/lib/sellerPlanPricing';

test('prices follow changed admin values, including decimal and zero rates', () => {
  assert.equal(formatSellerPlanPrice({ default: 7.25, star: 127.35, pro: 211.5 }, 'star'), 'GH₵127.35');
  assert.equal(formatSellerPlanPrice({ default: 7.25, star: 163.8, pro: 299.99 }, 'star'), 'GH₵163.80');
  assert.equal(formatSellerPlanPrice({ default: 0, star: 0, pro: 0 }, 'star'), 'GH₵0.00');
  assert.equal(formatSellerPlanPrice({ pro: 211.5 }, 'pro'), 'GH₵211.50');
});

test('missing or invalid rates never fall back to preview prices or become checkout-ready', () => {
  assert.equal(formatSellerPlanPrice(undefined, 'star'), 'Loading prices…');
  for (const value of [undefined, NaN, Infinity, -1]) {
    const rates = { star: value };
    assert.equal(sellerPlanPrice(rates, 'star'), undefined);
    assert.equal(formatSellerPlanPrice(rates, 'star'), 'Price unavailable');
  }
});
