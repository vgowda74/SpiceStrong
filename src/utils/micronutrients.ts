import { BUILTIN_RECIPES } from '@/src/data/builtInRecipes';
import type { SavedRecipe } from '@/src/store/recipes';
import { nutritionBasis, servingCount } from './recipeServings';

export const MICRO_FIELDS = [
  { key: 'fiberG', label: 'Fiber', unit: 'g' },
  { key: 'sugarG', label: 'Sugar', unit: 'g' },
  { key: 'saturatedFatG', label: 'Saturated fat', unit: 'g' },
  { key: 'cholesterolMg', label: 'Cholesterol', unit: 'mg' },
  { key: 'sodiumMg', label: 'Sodium', unit: 'mg' },
  { key: 'ironMg', label: 'Iron', unit: 'mg' },
  { key: 'calciumMg', label: 'Calcium', unit: 'mg' },
] as const;
export type MicroKey = typeof MICRO_FIELDS[number]['key'];
export type Micronutrients = Partial<Record<MicroKey, number>>;

export function sanitizeMicronutrients(value: unknown): Micronutrients {
  const result: Micronutrients = {};
  if (!value || typeof value !== 'object') return result;
  for (const { key } of MICRO_FIELDS) {
    const amount = (value as Record<string, unknown>)[key];
    if (typeof amount === 'number' && Number.isFinite(amount) && amount >= 0) result[key] = amount;
  }
  return result;
}

/** Read raw fields: completion stats use zero defaults that cannot prove nutrient coverage. */
export function recipeMicronutrients(recipe: SavedRecipe, portions: unknown = 1): Micronutrients {
  if (recipe.manualNutritionPerServing || recipe.nutritionCalculation?.status === 'unavailable') return {};
  const builtIn = BUILTIN_RECIPES.find(item => item.id === recipe.id);
  const remote = (recipe as SavedRecipe & { nutrition?: unknown }).nutrition;
  const source = builtIn?.nutrition ?? remote ?? recipe.aiNutrition;
  const divisor = builtIn?.nutrition || !remote ? nutritionBasis(recipe) : 1;
  const result = sanitizeMicronutrients(source);
  for (const { key } of MICRO_FIELDS) {
    if (result[key] !== undefined) result[key] = result[key]! * servingCount(portions) / divisor;
  }
  return result;
}

export function aggregateMicronutrients(entries: { micronutrients?: Micronutrients }[]) {
  return MICRO_FIELDS.map(field => {
    let amount = 0, known = 0;
    for (const entry of entries) {
      const value = sanitizeMicronutrients(entry.micronutrients)[field.key];
      if (value !== undefined) { amount += value; known++; }
    }
    return { ...field, amount: known || !entries.length ? amount : null, known, total: entries.length };
  });
}
