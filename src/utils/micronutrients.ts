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

export function ingredientMicronutrients(component: string): Micronutrients {
  const result: Micronutrients = {};
  for (const [key, label, unit] of [['sodiumMg', 'sodium', 'mg'], ['fiberG', 'fiber', 'g'], ['sugarG', 'sugar', 'g']] as const) {
    const match = component.match(new RegExp(`(?:^|\\|)\\s*(\\d+(?:\\.\\d+)?)${unit}\\s+${label}\\b`, 'i'));
    if (match) result[key] = Number(match[1]);
  }
  return result;
}

export function ingredientNutritionText(value: unknown): string[] {
  const micro = sanitizeMicronutrients(value);
  return MICRO_FIELDS.filter(field => micro[field.key] !== undefined).map(field => `${micro[field.key]}${field.unit} ${field.label.toLowerCase()}`);
}

/** Never retain an old whole-meal total when an ingredient's contribution is unknown. */
export function updateIngredientMicronutrients(totals: Micronutrients | undefined, previous: string, next: string, count: number): Micronutrients {
  const before = ingredientMicronutrients(previous), after = ingredientMicronutrients(next);
  const result = sanitizeMicronutrients(totals);
  for (const key of ['sodiumMg', 'fiberG', 'sugarG'] as const) {
    if (before[key] === after[key]) continue;
    if (count === 1 && after[key] !== undefined) result[key] = after[key];
    else if (result[key] !== undefined && before[key] !== undefined && after[key] !== undefined) result[key] = Math.max(0, result[key]! - before[key]! + after[key]!);
    else delete result[key];
  }
  return result;
}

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
  if (recipe.manualNutritionPerServing) {
    const result = sanitizeMicronutrients(recipe.manualNutritionPerServing);
    for (const { key } of MICRO_FIELDS) if (result[key] !== undefined) result[key] = result[key]! * servingCount(portions);
    return result;
  }
  if (recipe.nutritionCalculation?.status === 'unavailable') return {};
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

export function loggedMealMicronutrients(
  recipe: SavedRecipe | null | undefined,
  portions: unknown,
  override?: { micronutrients?: Micronutrients; source?: string; loggedServings?: number; perServing?: unknown; components?: string[] } | null,
): Micronutrients {
  // An explicitly saved set may be empty when someone cleared optional fields.
  const recorded = sanitizeMicronutrients(override?.micronutrients);
  if (override?.micronutrients != null && override.source !== 'recipe_servings') return recorded;
  const count = servingCount(override?.loggedServings ?? portions);
  if (override?.source !== 'recipe_servings' && override?.components?.length) {
    const ingredients = override.components.map(component => ({
      micronutrients: typeof component === 'string' ? ingredientMicronutrients(component) : {},
    }));
    return Object.fromEntries(aggregateMicronutrients(ingredients)
      .filter(field => field.known === ingredients.length).map(field => [field.key, field.amount]));
  }
  const result = recipe ? recipeMicronutrients(recipe, count) : {};
  if (override?.source === 'recipe_servings') {
    // Older serving snapshots stored completion stats, including zero placeholders
    // for unknown nutrients. Only positive snapshot values establish coverage.
    const snapshot = sanitizeMicronutrients(override.perServing);
    for (const { key } of MICRO_FIELDS) {
      const amount = snapshot[key];
      if (amount !== undefined && amount > 0) result[key] = amount * count;
    }
  }
  return { ...result, ...recorded };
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
