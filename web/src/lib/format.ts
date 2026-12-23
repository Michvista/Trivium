import type { Price } from './types.ts';

/** Works on the string, so big amounts never pass through a float. */
export function money({ amount, currency }: Price): string {
  const [whole = '0', fraction] = amount.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ',');
  if (currency === 'XTR') return `${grouped} Stars`;
  return `₦${grouped}${fraction && fraction !== '00' ? `.${fraction}` : ''}`;
}
export const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Lagos' });
export const size = (bytes: number) =>
  bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

export const CATEGORIES: Record<string, string> = {
  EBOOK: 'Ebooks', TEMPLATE: 'Templates', COURSE: 'Courses', PRESET: 'Presets and samples', GUIDE: 'Guides',
  MEAL_PLAN: 'Meal plans', RECIPE_PACK: 'Recipe packs', OTHER: 'Other',
};
export const REGIONS = ['West Africa', 'East Africa', 'North Africa', 'Central Africa', 'Southern Africa', 'All Africa'];
export const CUISINES = ['Yoruba', 'Igbo', 'Hausa', 'Ghanaian', 'Senegalese', 'Ethiopian', 'Somali', 'East African', 'North African', 'Other'];
export const MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snacks', 'Drinks'];
export const DIETS = ['Vegetarian', 'Vegan', 'Halal', 'Gluten-free'];
