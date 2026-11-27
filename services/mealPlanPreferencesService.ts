import { BUILTIN_RECIPES } from '@/src/data/builtInRecipes';
import { getCompletionStats, type SavedRecipe } from '@/src/store/recipes';
import { PROTEINS } from '@/src/theme';
import { filterRecipesForPreference, resolveDietPreference, type DietPreference } from '@/src/utils/dietPreference';
import { applyDietaryFilter, type DietaryRestrictions } from './dietaryService';

const normalizeTag = (value: string) => value.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
const RULE_NAMES = ['High protein', 'Low fat', 'Low carb', 'Keto', 'Low calorie', 'Low sodium', 'Low sugar', 'High fiber',
  'Vegetarian', 'Vegan', 'Egg free', 'Gluten free', 'Dairy free', 'Nut free', 'Soy free', 'Shellfish free', 'Paleo', 'Whole30'];
const CANONICAL_RULES = new Map(RULE_NAMES.map(name => [normalizeTag(name), name]));
const INGREDIENT_RULES = new Set(['Vegetarian', 'Vegan', 'Egg free', 'Gluten free', 'Dairy free', 'Nut free', 'Soy free', 'Shellfish free', 'Paleo', 'Whole30']);
const MACROS = ['calories', 'proteinG', 'carbsG', 'fatG'] as const;
const MICROS = ['sodiumMg', 'sugarG', 'fiberG'] as const;
const knownFields = new WeakMap<SavedRecipe, ReadonlySet<string>>();
const builtIns = new Map(BUILTIN_RECIPES.map(recipe => [recipe.id, recipe]));
const PROTEIN_INGREDIENTS: Record<string, string[]> = {
  chicken: ['chicken'], fish: ['fish'], lamb: ['lamb'], goat: ['goat'], pork: ['pork'], beef: ['beef'],
  prawns: ['prawn', 'shrimp'], eggs: ['egg', 'eggs'], paneer: ['paneer'], tofu: ['tofu'],
  soy: ['soybean', 'bean'], beans: ['bean', 'beans', 'lentil', 'lentils'], milk: ['milk'], whey: ['whey protein powder', 'milk'],
};

/** Keep canonical spelling local to planning; other recipe filters retain their existing semantics. */
export function normalizeMealPlanRestrictions(restrictions: DietaryRestrictions): DietaryRestrictions {
  const tags = (items: string[] | undefined) => [...new Set((items ?? []).filter(item => typeof item === 'string' && item.trim())
    .map(item => CANONICAL_RULES.get(normalizeTag(item)) ?? item.trim()))];
  return { dietaryTags: tags(restrictions?.dietaryTags), allergenTags: tags(restrictions?.allergenTags) };
}

function ingredientRestrictions(restrictions: DietaryRestrictions): DietaryRestrictions {
  return { dietaryTags: [], allergenTags: [...new Set([...restrictions.dietaryTags, ...restrictions.allergenTags].filter(tag => INGREDIENT_RULES.has(tag)))] };
}

/** Use real ingredient names, rather than marketing labels such as Dairy / Protein Powder. */
function ingredientNamesForSafety(recipe: Pick<SavedRecipe, 'proteinId' | 'ingredients'>): string[] {
  const names = [...(recipe.ingredients?.['2-3 servings'] ?? []), ...(recipe.ingredients?.['4-6 servings'] ?? [])].map(item => item.name);
  const aliases = names.flatMap(name => {
    const normalized = name.toLowerCase();
    return [name.replace(/\b([a-z]{3,})s\b/gi, '$1'),
      ...(/\b(soy|soya|soybeans?)\b/.test(normalized) ? ['soybean', 'bean'] : []),
      ...(/\bwhey\b/.test(normalized) ? ['whey protein powder', 'milk'] : []),
      ...(/\b(beans?|lentils?)\b/.test(normalized) ? ['bean', 'lentil'] : [])];
  });
  return [...names, ...aliases, ...(PROTEIN_INGREDIENTS[recipe.proteinId] ?? [])];
}

function passesIngredientRules(recipe: Pick<SavedRecipe, 'proteinId' | 'ingredients'>, restrictions: DietaryRestrictions): boolean {
  const ingredients = ingredientNamesForSafety(recipe).map(name => ({ name, quantity: '' }));
  return applyDietaryFilter([{ ingredients: { '2-3 servings': ingredients } }], ingredientRestrictions(restrictions)).length === 1;
}

/** Signed-in callers pass their saved preference; guests may pass only their local form choices. */
export function getMealPlanProteinOptions(preference: DietPreference | null | undefined, restrictions: DietaryRestrictions) {
  const normalized = normalizeMealPlanRestrictions(restrictions);
  const effective = resolveDietPreference(preference, normalized);
  return PROTEINS.filter(protein => (effective !== 'veg' || protein.category === 'VEG')
    && passesIngredientRules({ proteinId: protein.id, ingredients: { '2-3 servings': [], '4-6 servings': [] } }, normalized));
}

/** Omitted IDs preserve legacy defaults; an explicit empty, stale, or incompatible selection fails. */
export function resolveMealPlanProteinIds(ids: readonly string[] | undefined, preference: DietPreference | null | undefined,
  restrictions: DietaryRestrictions): string[] {
  const options = getMealPlanProteinOptions(preference, restrictions);
  if (ids === undefined) return options.map(protein => protein.id);
  if (!Array.isArray(ids) || !ids.length) throw new Error('Choose at least one protein for your meal plan. Your existing meals have not been changed.');
  const selected = [...new Set(ids.map(id => typeof id === 'string' ? id.trim().toLowerCase() : ''))];
  const allowed = new Set(options.map(protein => protein.id));
  if (selected.some(id => !allowed.has(id))) throw new Error('Some selected proteins do not match your current dietary preferences. Review your protein choices and try again. Your existing meals have not been changed.');
  return selected;
}

/** Raw parsers can preserve genuine zero values before a display layer fills missing nutrients with zero. */
export function registerMealPlanNutritionFields(recipe: SavedRecipe, fields: readonly string[]): void {
  knownFields.set(recipe, new Set(fields));
}

function finiteNutrition(value: unknown): value is number { return typeof value === 'number' && Number.isFinite(value) && value >= 0; }
function recipeKnownFields(recipe: SavedRecipe): Set<string> {
  if (knownFields.has(recipe)) return new Set(knownFields.get(recipe));
  const known = new Set<string>();
  const manual = recipe.manualNutritionPerServing;
  const prep = recipe.mealPrep && !manual && !recipe.pipelineCalories ? recipe.mealPrep.nutritionEstimate : undefined;
  if (!manual && !prep && recipe.nutritionCalculation?.status === 'unavailable') return known;
  const builtIn = builtIns.get(recipe.id);
  const source = (manual ?? prep ?? builtIn?.nutrition
    ?? (recipe as SavedRecipe & { nutrition?: Record<string, number> }).nutrition ?? recipe.aiNutrition) as Record<string, unknown> | undefined;
  const trusted = !!manual || !!prep || !!builtIn?.nutrition;
  for (const field of [...MACROS, ...MICROS]) {
    const value = source?.[field];
    // The signed-in recipe loader zero-fills absent external fields. Without raw
    // knownness metadata, reject those ambiguous zeros rather than infer compliance.
    if (finiteNutrition(value) && (trusted || value > 0)) known.add(field);
  }
  if (!manual && !prep && (recipe.pipelineCalories || recipe.pipelineProteinG)) {
    for (const [key, value] of [['calories', recipe.pipelineCalories], ['proteinG', recipe.pipelineProteinG],
      ['carbsG', recipe.pipelineCarbsG], ['fatG', recipe.pipelineFatG]] as const) {
      if (finiteNutrition(value)) known.add(key);
    }
  }
  return known;
}

export function hasKnownMealPlanNutrition(recipe: SavedRecipe): boolean {
  const known = recipeKnownFields(recipe);
  const stats = getCompletionStats(recipe);
  return MACROS.every(key => known.has(key) && finiteNutrition(stats[key])) && stats.calories > 0;
}

/** All selected known goals are required, using the existing per-serving thresholds. */
export function matchesMealPlanDietaryGoals(recipe: SavedRecipe, restrictions: DietaryRestrictions, knownMicros?: ReadonlySet<string>): boolean {
  const normalized = normalizeMealPlanRestrictions(restrictions);
  const n = getCompletionStats(recipe);
  const known = recipeKnownFields(recipe);
  if (knownMicros) for (const field of MICROS) { if (knownMicros.has(field)) known.add(field); else known.delete(field); }
  const check = (key: typeof MACROS[number] | typeof MICROS[number], threshold: (value: number) => boolean) =>
    known.has(key) && finiteNutrition(n[key]) && threshold(n[key]);
  const checks: Record<string, () => boolean> = {
    'High protein': () => check('proteinG', value => value >= 25), 'Low fat': () => check('fatG', value => value < 12),
    'Low carb': () => check('carbsG', value => value < 25), Keto: () => check('carbsG', value => value < 20),
    'Low calorie': () => check('calories', value => value > 0 && value < 450),
    'Low sodium': () => check('sodiumMg', value => value < 600), 'Low sugar': () => check('sugarG', value => value < 6),
    'High fiber': () => check('fiberG', value => value >= 4),
  };
  return [...normalized.dietaryTags, ...normalized.allergenTags].every(tag => checks[tag]?.() ?? true);
}

export function filterMealPlanRecipes(recipes: readonly SavedRecipe[], preference: DietPreference | null | undefined,
  restrictions: DietaryRestrictions, selectedProteinIds: readonly string[]): SavedRecipe[] {
  const normalized = normalizeMealPlanRestrictions(restrictions);
  const effective = resolveDietPreference(preference, normalized);
  const selected = new Set(selectedProteinIds);
  return filterRecipesForPreference([...recipes], effective).filter(recipe => selected.has(recipe.proteinId)
    && passesIngredientRules(recipe, normalized) && matchesMealPlanDietaryGoals(recipe, normalized));
}
