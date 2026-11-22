import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { listingPage, storePage, relatedListings } from '../src/lib/marketPages';
import type { MarketProductItem } from '../src/components/MarketItemCard';

const item = (id: string, patch: Partial<MarketProductItem> = {}): MarketProductItem => ({
  id, storeName: 'Campus store', title: id, description: '', category: 'Electronics',
  imageUrl: '/icons/pinevela-192.png', price: 25, status: 'Available', stockQuantity: 1, ...patch,
});
test('marketplace routes encode IDs and distinguish a buyer from a guest', () => {
  assert.equal(listingPage('id/other', true), '/user/dashboard/items/id%2Fother');
  assert.equal(listingPage('id', false), '/pinemarket/items/id');
  assert.equal(storePage('store', true), '/user/dashboard/stores/store');
  assert.equal(storePage('store', false), '/pinemarket/stores/store');
});
test('related listings exclude the current item, duplicate IDs, unavailable stock and other kinds', () => {
  const source = item('current');
  assert.deepEqual(relatedListings(source, [source, item('sold', { stockQuantity: 0 }), item('service', { isService: true }), item('next'), item('next')]).map(row => row.id), ['next']);
});
test('related listings prefer the same category while preserving stable ties', () => {
  const source = item('current', { sellerUniversity: 'KNUST' });
  assert.deepEqual(relatedListings(source, [item('fashion', { category: 'Fashion' }), item('second'), item('campus', { sellerUniversity: 'KNUST' }), item('third')]).map(row => row.id), ['campus', 'second', 'third', 'fashion']);
});
test('services recommend other available services without injecting paid placement or the current service', () => {
  const source = item('service', { isService: true, category: 'Services', serviceCategory: 'Design' });
  const other = item('tutoring', { isService: true, category: 'Services', serviceCategory: 'Tutoring' });
  const design = item('design', { isService: true, category: 'Services', serviceCategory: 'Design' });
  assert.deepEqual(relatedListings(source, [source, item('goods'), other, design]).map(row => row.id), ['design', 'tutoring']);
});
