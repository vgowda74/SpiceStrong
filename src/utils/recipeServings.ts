import type { SavedRecipe } from '../store/recipes';

export const SERVING_COUNTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
export function servingCount(value: unknown, fallback = 1): number {
  const count = Number(value);
  return Number.isFinite(count) && count >= 1 && count <= 10 ? Math.round(count) : fallback;
}
export function servingLabel(value: number): string { return `${value} serving${value === 1 ? '' : 's'}`; }
export function servingsFromParams(count?: unknown, legacyTier?: unknown): number {
  return servingCount(count, legacyTier === '4-6 servings' ? 5 : 1);
}

// Retain the original recipe basis: rounding a legacy 2.5-serving batch to 2 or 3
// would silently change both portions and nutrition. New recipes record an exact basis.
export function ingredientBasis(recipe: SavedRecipe): number {
  const explicit = recipe.servingBasis?.ingredients;
  if (typeof explicit === 'number' && Number.isFinite(explicit) && explicit > 0) return explicit;
  return recipe.mealType === 'snack_dessert' && !recipe.id.startsWith('autoplan_') && !recipe.ingredients['4-6 servings']?.length ? 1 : 2.5;
}
export function nutritionBasis(recipe: SavedRecipe): number {
  const explicit = recipe.servingBasis?.nutrition;
  return typeof explicit === 'number' && Number.isFinite(explicit) && explicit > 0 ? explicit : 2.5;
}

const fractions: Record<string, string> = { '¼': '1/4', '½': '1/2', '¾': '3/4', '⅓': '1/3', '⅔': '2/3', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8', '⅙': '1/6', '⅚': '5/6' };
const numberPattern = String.raw`(?:\d+\s+\d+\s*\/\s*\d+|\d+\s*\/\s*\d+|\d*\.\d+|\d+)`;
function readAmount(text: string): number {
  const parts = text.trim().split(/\s+(?=\d+\s*\/)/);
  return parts.reduce((sum, part) => {
    const pair = part.split('/').map(Number);
    return sum + (pair.length === 2 ? pair[0] / pair[1] : Number(part));
  }, 0);
}
function formatAmount(value: number): string {
  return String(Number(value < 0.1 ? value.toPrecision(3) : value.toFixed(2)));
}
/** Scale only the leading amount/range, preserving units, package sizes and instructions. */
export function scaleIngredientQuantity(quantity: string, factor: number): string {
  if (factor === 1 || !quantity.trim() || /^Amount not stated in source$/i.test(quantity.trim())) return quantity;
  const normalized = quantity.replace(/(\d)([¼½¾⅓⅔⅛⅜⅝⅞⅙⅚])/g, '$1 $2').replace(/[¼½¾⅓⅔⅛⅜⅝⅞⅙⅚]/g, value => fractions[value]);
  const match = normalized.match(new RegExp(`^(\\s*(?:~|≈|about\\s+|approximately\\s+)?)(` + numberPattern + `)(?:\\s*([-–—]|to)\\s*(` + numberPattern + `))?(.*)$`, 'i'));
  if (!match) {
    // Preserve qualitative measures such as "to taste"; make unparsed amounts explicit.
    return /to taste|as needed|optional|for garnish|for serving/i.test(quantity) ? quantity : `${formatAmount(factor)} × (${quantity})`;
  }
  // A unit before the separator ("300 g–400 g") hides the second endpoint
  // from the compact-range pattern. Never scale only the first endpoint.
  if (!match[4] && new RegExp(`^[^\\d]*?(?:[-–—]|\\bto\\b)\\s*${numberPattern}`, 'i').test(match[5])) {
    return `${formatAmount(factor)} × (${quantity})`;
  }
  const first = readAmount(match[2]);
  const second = match[4] ? readAmount(match[4]) : undefined;
  if (!Number.isFinite(first) || (second !== undefined && !Number.isFinite(second))) return `${formatAmount(factor)} × (${quantity})`;
  return `${match[1]}${formatAmount(first * factor)}${second === undefined ? '' : `–${formatAmount(second * factor)}`}${match[5]}`;
}
export function recipeIngredients(recipe: SavedRecipe, servings: number) {
  if (recipe.mealPrep) servings = 5;
  const small = recipe.ingredients['2-3 servings']?.filter(item => item.name.trim()) ?? [];
  const source = small.length ? small : recipe.ingredients['4-6 servings']?.filter(item => item.name.trim()) ?? [];
  const basis = ingredientBasis(recipe) * (small.length ? 1 : 2);
  return source.map(item => ({ ...item, quantity: scaleIngredientQuantity(item.quantity, servings / basis) }));
}
/** Scale food measurements in directions without changing times or temperatures. */
export function scaleRecipeInstruction(text: string, factor: number): string {
  if (factor === 1) return text;
  const normalized = text.replace(/(\d)([¼½¾⅓⅔⅛⅜⅝⅞⅙⅚])/g, '$1 $2').replace(/[¼½¾⅓⅔⅛⅜⅝⅞⅙⅚]/g, value => fractions[value]);
  const units = 'kg|g|mg|ml|l|oz|lbs?|grams?|kilograms?|millilit(?:er|re)s?|lit(?:er|re)s?|cups?|tsp|tbsp|teaspoons?|tablespoons?|cloves?|eggs?|slices?';
  return normalized.replace(new RegExp(`(^|[^\\w./])(${numberPattern}(?:\\s*[-–—]\\s*${numberPattern})?\\s*(?:${units}))\\b`, 'gi'), (_, prefix: string, quantity: string) => prefix + scaleIngredientQuantity(quantity, factor));
}
export function recipeSteps(recipe: SavedRecipe, servings: number) {
  if (recipe.mealPrep) servings = 5;
  const factor = servings / ingredientBasis(recipe);
  return recipe.steps.map(step => ({ ...step, description: scaleRecipeInstruction(step.description, factor), ingredientsUsed: step.ingredientsUsed ? scaleRecipeInstruction(step.ingredientsUsed, factor) : step.ingredientsUsed }));
}
/** Legacy chef notes sometimes begin with batch macros; nutrition belongs in the serving panel. */
export function recipeNote(text: string): string {
  return text.split('|').filter(part => !/^\s*\d+(?:\.\d+)?\s*(?:g\s*protein|k?cal\b)/i.test(part)).join(' · ').trim();
}
/** Tracker totals are per-serving recipe macros × the explicitly logged portion count. */
export function macrosForServings<T extends { calories: number; proteinG: number; carbsG: number; fatG: number }>(macros: T, count: unknown) {
  const multiplier = servingCount(count);
  return { calories: Math.round(macros.calories * multiplier), proteinG: Math.round(macros.proteinG * multiplier), carbsG: Math.round(macros.carbsG * multiplier), fatG: Math.round(macros.fatG * multiplier) };
}
