export const MARKET_CATEGORIES = ['All', 'Services', 'Electronics', 'Textbooks', 'Appliances', 'Fashion', 'Furniture'] as const;
export const STUDENT_MARKET_CATEGORIES = [
  'All', 'Services', 'Phones & Tech', 'Books & Study', 'Room & Kitchen', 'Fashion & Thrift',
  'Beauty & Care', 'Food & Drink', 'Sports & Fitness', 'Campus Finds',
] as const;
export type StudentMarketCategory = typeof STUDENT_MARKET_CATEGORIES[number];
export type MarketCategory = typeof MARKET_CATEGORIES[number] | StudentMarketCategory;

export function isMarketCategory(value: string): value is MarketCategory {
  return MARKET_CATEGORIES.some(category => category === value) || STUDENT_MARKET_CATEGORIES.some(category => category === value);
}

export const MARKET_SORTS = ['featured', 'price-asc', 'price-desc', 'newest'] as const;
export const CATALOG_SEARCH_LENGTH = 100;
export const CATALOG_PAGE_SIZE = 24;
export const CATALOG_MAX_PAGE_SIZE = 32;
export const CATALOG_PREVIEW_SIZE = 8;

const categoryAliases: Record<string, string[]> = {
  electronics: ['electronic', 'gadget', 'laptop', 'phone', 'computing', 'gear', 'accessory', 'accessories', 'tech', 'audio', 'instrument', 'device', 'charger', 'headphone', 'macbook', 'iphone', 'android', 'powerbank'],
  textbooks: ['textbook', 'book', 'study', 'handout', 'material', 'stationery', 'print', 'binding', 'paper', 'note'],
  appliances: ['appliance', 'hostel', 'cookware', 'kitchen', 'utensil', 'fridge', 'iron', 'provision', 'microwave', 'kettle', 'blender'],
  fashion: ['fashion', 'footwear', 'thrift', 'boutique', 'apparel', 'clothing', 'beauty', 'skincare', 'haircare', 'grooming', 'shoe', 'shirt', 'dress'],
  furniture: ['furniture', 'bedding', 'mattress', 'curtain', 'decor', 'desk', 'chair', 'table', 'pillow'],
  services: ['service', 'tutoring', 'repair', 'graphic', 'printing', 'laundry', 'cleaning'],
};

// Match the categories merchants already save when publishing a listing.
const studentAliases = new Map<string, string[]>([
  ['phones & tech', ['electronic', 'gadget', 'laptop', 'phone', 'tech', 'computing', 'computer', 'tablet', 'charger', 'headphone', 'audio', 'powerbank', 'power bank']],
  ['books & study', ['textbook', 'book', 'study', 'handout', 'stationery', 'printing', 'binding', 'school supplies', 'notebook']],
  ['room & kitchen', ['furniture', 'bedding', 'mattress', 'curtain', 'room decor', 'appliance', 'cookware', 'utensil', 'kitchen', 'desk', 'chair', 'fridge', 'kettle', 'blender', 'microwave', 'pillow']],
  ['fashion & thrift', ['fashion', 'footwear', 'thrift', 'boutique', 'apparel', 'clothing', 'shoe', 'shirt', 'dress', 'jewelry', 'jewellery']],
  ['beauty & care', ['beauty', 'skincare', 'haircare', 'grooming', 'cosmetic', 'hair care', 'skin care', 'personal care']],
  ['food & drink', ['food', 'snack', 'drink', 'grocer', 'beverage', 'meal']],
  ['sports & fitness', ['sport', 'fitness', 'gym', 'exercise']],
  ['campus finds', ['craft', 'handmade', 'campus merch', 'campus essential', 'musical instrument', 'art supplies', 'collectible', 'hobby', 'hobbies']],
]);

export function marketCategoryKeywords(category: string): string[] {
  const selected = category.toLowerCase().trim();
  const studentGroup = studentAliases.get(selected);
  if (studentGroup) return [selected, ...studentGroup];
  const words = selected.split(/[\s,&/]+/).filter(word => word.length > 2 && !['and', 'the', 'for'].includes(word));
  return [...new Set([selected, ...words, ...Object.values(categoryAliases).filter(aliases => aliases.some(alias => selected.includes(alias))).flat()])];
}
