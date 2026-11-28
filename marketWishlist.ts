export const WISHLIST_LIMIT = 5;
export const WISHLIST_API = '/api/digital-market/wishlist';
export const WISHLIST_NOTICE = 'market_wishlist';
const uid = '[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
const wishId = new RegExp(`^${uid}$`);
const noticePath = new RegExp(`^/user/dashboard\\?tab=home&wishlist=${uid}$`);
export const validWishId = (id: string | null): id is string => id !== null && wishId.test(id);
export const wishlistLink = (id: string) => `/user/dashboard?tab=home&wishlist=${id}`;
export const isWishlistLink = (link: unknown): link is string => typeof link === 'string' && noticePath.test(link);

export type Wish = { id: string; name: string; size: string; createdAt: string; hasPhoto: boolean };
export type BuyerWish = Wish & { foundBy: string | null };
export type SellerWish = Wish & { offerId: string | null; offerPrice: number | null };
export type WishOffer = { id: string; storeId: string; storeName: string; price: number; details: string; hasPhoto: boolean; createdAt: string };
export type WishlistPage<T> = { items: T[]; next: string | null };
