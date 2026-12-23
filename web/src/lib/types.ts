export interface Price { amount: string; currency: 'NGN' | 'XTR' }
export interface User { id: string; name: string; email: string | null; role: 'BUYER' | 'CREATOR' | 'ADMIN'; telegramLinked: boolean }
export interface Card {
  id: string;
  title: string;
  coverUrl: string;
  price: Price;
  creator: { id: string; displayName: string };
  category?: string;
  cuisine?: string;
  recipeCount?: number;
}
export interface Page { items: Card[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } }
export interface Listing extends Card { description: string; region: string | null; tags: string[] }
export interface Sample { title: string; serves: number; minutes: number; ingredients: string[]; steps: string[] }
export interface Recipe { cuisine: string; mealTypes: string[]; diets: string[]; recipeCount: number; sample: Sample }
export type OrderState = 'PENDING' | 'EXPIRED' | 'PAID' | 'FULFILLED' | 'REFUNDED';
export interface Order { id: string; productId: string; title: string; price: Price; state: OrderState; payUrl: string | null }
export interface LibraryItem {
  productId: string; title: string; creator: string; coverUrl: string; boughtAt: string;
  file: { filename: string; sizeBytes: number } | null;
}
export interface CreatorProfile { id: string; displayName: string; bio: string; payoutAccount: string | null }
export interface Dashboard {
  balances: { currency: string; payable: Price; onHold: Price }[];
  days: { day: string; naira: Price; stars: Price }[];
  topProducts: { productId: string; title: string; sales: number; naira: Price; stars: Price }[];
  sales: { id: string; title: string; buyer: string; earned: Price; refunded: boolean; at: string }[];
  payouts: { id: string; amount: Price; state: string; failureReason: string | null; at: string }[];
}
export interface MyProduct {
  id: string; category: string; title: string; description: string; price: Price; priceStars: number; region: string | null;
  tags: string[]; status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'; hasCover: boolean;
  file: { filename: string; sizeBytes: number } | null; recipe: Recipe | null;
}
