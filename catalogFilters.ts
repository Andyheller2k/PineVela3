export const MARKET_CATEGORIES = ['All', 'Services', 'Electronics', 'Textbooks', 'Appliances', 'Fashion', 'Furniture'] as const;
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

export function marketCategoryKeywords(category: string): string[] {
  const selected = category.toLowerCase().trim();
  const words = selected.split(/[\s,&/]+/).filter(word => word.length > 2 && !['and', 'the', 'for'].includes(word));
  return [...new Set([selected, ...words, ...Object.values(categoryAliases).filter(aliases => aliases.some(alias => selected.includes(alias))).flat()])];
}
