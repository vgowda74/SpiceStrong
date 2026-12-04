// Editable discovery preferences, shared by the app and nearby-search function.
// Priority is a browsing preference, not certification of a restaurant's menu.
export const RESTAURANT_PREFERENCES = [
  { id: 'subway', searchName: 'Subway', aliases: ['subway'], tier: 0, sourceUrl: '', basis: 'User preference' },
  { id: 'panda-express', searchName: 'Panda Express', aliases: ['panda express'], tier: 0, sourceUrl: '', basis: 'User preference' },
  { id: 'chipotle', searchName: 'Chipotle', aliases: ['chipotle'], tier: 0, sourceUrl: '', basis: 'User preference' },
  { id: 'teriyaki', searchName: 'Teriyaki', aliases: ['teriyaki'], tier: 0, sourceUrl: '', basis: 'User preference; category rather than a chain' },
  { id: 'mod-pizza', searchName: 'MOD Pizza', aliases: ['mod pizza'], tier: 0, sourceUrl: '', basis: 'User preference' },
  { id: 'taco-bell', searchName: 'Taco Bell', aliases: ['taco bell'], tier: 1, sourceUrl: '', basis: 'User preference; evaluate supported customizations, not a guarantee of qualifying dishes' },
  { id: 'mcdonalds', searchName: "McDonald's", aliases: ['mcdonalds', 'mc donalds', 'mcdonald s'], tier: 1, sourceUrl: '', basis: 'User preference; use the local menu and evaluate supported customizations' },
  { id: 'chick-fil-a', searchName: 'Chick-fil-A', aliases: ['chick fil a', 'chickfila'], tier: 1,
    sourceUrl: 'https://www.chick-fil-a.com/stories/high-protein-meals', basis: 'Official high-protein menu guide includes grilled chicken and nuggets' },
  { id: 'qdoba', searchName: 'QDOBA', aliases: ['qdoba'], tier: 1,
    sourceUrl: 'https://www.qdoba.com/dietary-preferences', basis: 'Official menu highlights a Chicken Protein Bowl and customizable protein choices' },
  { id: 'cava', searchName: 'CAVA', aliases: ['cava'], tier: 1,
    sourceUrl: 'https://cava.com/nutrition', basis: 'Published ingredient nutrition supports evaluating customized chicken and steak bowls' },
  { id: 'el-pollo-loco', searchName: 'El Pollo Loco', aliases: ['el pollo loco'], tier: 1,
    sourceUrl: 'https://www.elpolloloco.com/proteinmenu', basis: 'Official protein menu includes double-chicken bowls' },
] as const;
export const RESTAURANT_PREFERENCES_REVIEWED_ON = '2026-11-13';

function normalizedName(name: string): string {
  return name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function isPreferredRestaurant(name: string): boolean {
  return restaurantPreferenceTier(name) < 2;
}

function restaurantPreferenceTier(name: string): number {
  const normalized = normalizedName(name);
  if (normalized === 'mod') return 0;
  return RESTAURANT_PREFERENCES.find(preference => preference.aliases.some(alias =>
    ` ${normalized} `.includes(` ${alias} `)))?.tier ?? 2;
}

export function compareRestaurantPreference(
  a: { name: string; distanceMiles: number }, b: { name: string; distanceMiles: number },
): number {
  return restaurantPreferenceTier(a.name) - restaurantPreferenceTier(b.name)
    || a.distanceMiles - b.distanceMiles || a.name.localeCompare(b.name);
}
