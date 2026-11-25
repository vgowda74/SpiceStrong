import { accountId, accountPreferences, assertAccount } from '@/services/accountData';
import { clearRecipeNavigationCache } from '@/services/recipeNavigationCache';
import { PROTEINS, type ProteinCategory } from '../theme';
import type { SavedRecipe } from '../store/recipes';

export type DietPreference = 'veg' | 'nonveg';

export const DIET_PREFERENCE_KEY = 'spicestrong_diet_preference';
const DIETARY_RESTRICTIONS_KEY = 'spicestrong_dietary_restrictions';

/** A saved lifestyle restriction always takes precedence over the broader food choice. */
export function resolveDietPreference(
  preference: DietPreference | null | undefined,
  restrictions?: { dietaryTags?: string[]; allergenTags?: string[] } | null,
): DietPreference | null {
  const tags = [...(restrictions?.dietaryTags ?? []), ...(restrictions?.allergenTags ?? [])];
  if (tags.some(tag => ['vegetarian', 'vegan'].includes(tag.trim().toLowerCase()))) return 'veg';
  return preference === 'veg' || preference === 'nonveg' ? preference : null;
}

export const NON_VEG_PROTEIN_IDS = [
  'chicken',
  'fish',
  'lamb',
  'goat',
  'pork',
  'beef',
  'prawns',
  'eggs',
] as const;

export const VEG_PROTEIN_IDS = [
  'paneer',
  'tofu',
  'soy',
  'beans',
  'milk',
  'whey',
] as const;

const NON_VEG_KEYWORDS = [
  'chicken',
  'turkey',
  'duck',
  'fish',
  'seafood',
  'salmon',
  'tuna',
  'cod',
  'tilapia',
  'prawn',
  'shrimp',
  'crab',
  'lobster',
  'lamb',
  'mutton',
  'goat',
  'pork',
  'bacon',
  'beef',
  'steak',
  'meat',
  'meatball',
  'meatloaf',
  'crabmeat',
  'egg',
  'gelatin',
  'gelatine',
  'anchovy',
  'anchovies',
  'sardine',
  'clam',
  'mussel',
  'oyster',
  'scallop',
  'squid',
  'octopus',
  'lard',
  'tallow',
  'veal',
  'venison',
  'ham',
  'sausage',
  'pepperoni',
  'salami',
  'chorizo',
];

/**
 * Diet classification for a packaged product / scanned label.
 * `unknown` is used when ingredients are ambiguous (e.g. "natural flavors",
 * mono- & diglycerides) — we never guess "vegan" without evidence.
 */
export type DietType = 'vegan' | 'vegetarian' | 'non-vegetarian' | 'unknown';

/**
 * Phrases that CONTAIN a non-veg keyword but are actually vegetarian/vegan.
 * Checked before keyword matching so the hard block never rejects a legit veg item
 * (e.g. "eggplant" contains "egg", "goat cheese" contains "goat").
 */
const VEG_OVERRIDE_TERMS = [
  'eggplant', 'egg plant',
  'meatless', 'meat-free', 'meat free', 'meat substitute', 'meat alternative',
  'mock meat', 'soy meat', 'plant meat', 'plant-based meat', 'plant based meat',
  'beyond meat', 'impossible meat', 'wheat meat',
  'vegan', 'vegetarian', 'veggie',
  'crabapple', 'crab apple',
  'beefsteak tomato', 'beef tomato',
  'goat cheese', 'goat milk', 'goat curd', 'goat yogurt', 'goat butter',
  "lamb's lettuce", 'lambs lettuce', "lamb's quarter", 'lambs quarter',
  'fishless', 'fish-free', 'fish free',
  'oyster mushroom', 'oyster mushrooms', 'lobster mushroom', 'lobster mushrooms', 'chicken of the woods',
];
const escapeDietText = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const meatWords = NON_VEG_KEYWORDS.map(escapeDietText).join('|');
const NON_VEG_PATTERN = new RegExp(`\\b(?:${meatWords})(?:s)?\\b`);
const VEG_PHRASE_PATTERN = new RegExp(`\\b(?:${VEG_OVERRIDE_TERMS
  .filter(term => !['vegan', 'vegetarian', 'veggie'].includes(term)).map(escapeDietText).join('|')})\\b`, 'g');
const PLANT_MEAT_PATTERN = new RegExp(`\\b(?:vegan|vegetarian|veggie|mock|plant[- ]based)\\s+(?:${meatWords})(?:s)?\\b`, 'g');

/**
 * Whether a SINGLE ingredient/product name looks non-vegetarian.
 * Used for the hard block when adding to pantry/grocery as a veg user.
 * Errs toward catching non-veg items, but protects known veg false-positives above.
 */
export function isNonVegIngredientName(name?: string | null): boolean {
  return name ? hasNonVegText(name) : false;
}

/** Normalize a raw diet string (e.g. from the label scanner AI) into a DietType. */
export function normalizeDietType(raw?: string | null): DietType {
  const v = (raw ?? '').toLowerCase().trim();
  if (v === 'vegan') return 'vegan';
  if (v === 'vegetarian' || v === 'veg') return 'vegetarian';
  if (v === 'non-vegetarian' || v === 'nonveg' || v === 'non-veg' || v === 'non vegetarian') {
    return 'non-vegetarian';
  }
  return 'unknown';
}

export function isNonVegProteinId(proteinId?: string | null): boolean {
  return !!proteinId && NON_VEG_PROTEIN_IDS.includes(proteinId as typeof NON_VEG_PROTEIN_IDS[number]);
}

export function isVegProteinId(proteinId?: string | null): boolean {
  return !!proteinId && VEG_PROTEIN_IDS.includes(proteinId as typeof VEG_PROTEIN_IDS[number]);
}

export function getProteinCategory(proteinId?: string | null): ProteinCategory | null {
  if (!proteinId) return null;
  return PROTEINS.find((p) => p.id === proteinId)?.category ?? null;
}

export function getAllowedProteinIds(preference: DietPreference | null | undefined): string[] {
  return PROTEINS
    .filter((protein) => preference !== 'veg' || protein.category === 'VEG')
    .map((protein) => protein.id);
}

export function filterProteinsForPreference<T extends { category: ProteinCategory }>(
  proteins: T[],
  preference: DietPreference | null | undefined,
): T[] {
  if (preference !== 'veg') return proteins;
  return proteins.filter((protein) => protein.category === 'VEG');
}

export function hasNonVegText(text: string): boolean {
  // Remove only the plant/dairy phrase itself, not unrelated meat elsewhere.
  const lower = text.toLowerCase().replace(PLANT_MEAT_PATTERN, ' ').replace(VEG_PHRASE_PATTERN, ' ');
  return NON_VEG_PATTERN.test(lower);
}

export function isNonVegRecipe(recipe: Pick<SavedRecipe, 'proteinId' | 'name' | 'proteinName' | 'ingredients'>): boolean {
  if (isNonVegProteinId(recipe.proteinId)) return true;
  if (hasNonVegText(`${recipe.name} ${recipe.proteinName}`)) return true;

  const ingredientNames = [
    ...(recipe.ingredients?.['2-3 servings'] ?? []),
    ...(recipe.ingredients?.['4-6 servings'] ?? []),
  ];

  return ingredientNames.some(ingredient => hasNonVegText(ingredient.name));
}

export function filterRecipesForPreference<T extends SavedRecipe>(
  recipes: T[],
  preference: DietPreference | null | undefined,
): T[] {
  if (preference !== 'veg') return recipes;
  return recipes.filter((recipe) => !isNonVegRecipe(recipe));
}

export async function getDietPreference(): Promise<DietPreference | null> {
  try {
    const owner = await accountId();
    const [value, rawRestrictions] = await Promise.all([
      accountPreferences.getItem(DIET_PREFERENCE_KEY),
      accountPreferences.getItem(DIETARY_RESTRICTIONS_KEY),
    ]);
    await assertAccount(owner);
    const raw: unknown = rawRestrictions ? JSON.parse(rawRestrictions) : null;
    const data = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
    const tags = (list: unknown) => Array.isArray(list) ? list.filter((tag): tag is string => typeof tag === 'string') : [];
    return resolveDietPreference(value === 'veg' || value === 'nonveg' ? value : null,
      { dietaryTags: tags(data.dietaryTags), allergenTags: tags(data.allergenTags) });
  } catch {
    // A failed settings read must not unlock meat choices for a vegetarian user.
    return 'veg';
  }
}

export async function setDietPreference(preference: DietPreference): Promise<void> {
  await accountPreferences.setItem(DIET_PREFERENCE_KEY, preference);
  clearRecipeNavigationCache();
}

export async function shouldHideNonVeg(): Promise<boolean> {
  return (await getDietPreference()) === 'veg';
}
