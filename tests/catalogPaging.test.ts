import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isMarketCategory, MARKET_CATEGORIES, STUDENT_MARKET_CATEGORIES } from '../catalogFilters.js';
import { matchesMarketCategory } from '../src/lib/marketCatalog.js';
import { catalogCursor, catalogPage, catalogPrice } from '../supabase/catalogPaging.js';

test('catalog cursors preserve database precision and the order tie-breaker', () => {
  const row = { id: '330e96a9-18f7-4df5-8d0a-eafc5ffc9611', cursor_time: '2026-11-10T11:20:31.234567Z', cursor_rank: '-24.80' };
  const page = catalogPage({ after: catalogCursor(row), q: '  School Books ', limit: '12' });
  assert.deepEqual(page, { size: 12, search: 'school books', after: { id: row.id, time: row.cursor_time, rank: '-24.80' } });
});

test('catalog paging rejects invalid limits, timestamp cursors, and price bounds', () => {
  const id = '330e96a9-18f7-4df5-8d0a-eafc5ffc9611';
  const invalidDate = catalogCursor({ id, cursor_time: '2026-02-31T11:20:31.234567Z' });
  for (const query of [{ limit: '0' }, { limit: '33' }, { limit: ['24'] }, { q: '\0' }, { after: invalidDate }]) {
    assert.throws(() => catalogPage(query), { status: 400 });
  }
  assert.equal(catalogPrice('25.70'), 25.7);
  assert.throws(() => catalogPrice('1e7'), { status: 400 });
});

test('student categories find existing merchant listings and retain the original filters', () => {
  for (const category of [...MARKET_CATEGORIES, ...STUDENT_MARKET_CATEGORIES]) {
    assert(category.length <= 20 && isMarketCategory(category));
  }
  assert.equal(isMarketCategory('Unknown category'), false);
  const pairs = [
    ['Laptops, Phones & Computing Gear', 'Phones & Tech'],
    ['Textbooks, Handouts & Study Materials', 'Books & Study'],
    ['Stationery, Printing, Binding & Graphic Design', 'Books & Study'],
    ['Hostel Furniture & Room Appliances', 'Room & Kitchen'],
    ['Beddings, Mattresses, Curtains & Room Decor', 'Room & Kitchen'],
    ['Student Fashion, Footwear & Thrift Boutique', 'Fashion & Thrift'],
    ['Beauty, Skincare, Haircare & Grooming', 'Beauty & Care'],
    ['Groceries, Packed Foods, Snacks & Drinks', 'Food & Drink'],
    ['Sports, Fitness, Gym Wear & Supplements', 'Sports & Fitness'],
    ['Handmade Crafts, Art & Campus Merchandise', 'Campus Finds'],
    ['General Campus Essentials', 'Campus Finds'],
  ];
  for (const [saved, filter] of pairs) assert(matchesMarketCategory(saved, filter), `${saved} matches ${filter}`);
  assert.equal(matchesMarketCategory('Beauty, Skincare, Haircare & Grooming', 'Fashion & Thrift'), false);
  assert(matchesMarketCategory('Beauty, Skincare, Haircare & Grooming', 'Fashion'));
});
