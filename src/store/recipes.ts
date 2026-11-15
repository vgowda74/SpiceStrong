import { accountId, listRecords, readRecord, saveRecords } from '../../services/accountData';
import { recipePhotos } from '../../services/accountFoodImages';
import { filterRecipesForPreference, getDietPreference } from '../utils/dietPreference';
import { nutritionBasis, servingCount } from '../utils/recipeServings';

// Re-export built-in data from the dedicated module.
import {
  BUILTIN_RECIPES,
  BUILTIN_INGREDIENT_GROUPS as _BUILTIN_GROUPS,
  getBuiltInRecipeById as _getBuiltIn,
  getBuiltInRecipesForProtein,
  type NutritionInfo,
} from '../data/builtInRecipes';

export const QUANTITY_TIERS = ['2-3 servings', '4-6 servings'] as const;
export type QuantityTier = (typeof QUANTITY_TIERS)[number];

/**
 * Default servings per tier.
 * Nutrition is stored as the whole "2-3 servings" batch.
 * "4-6 servings" = 2× the batch (double ingredients = double nutrition).
 * To get per-serving: batchNutrition × tierFactor ÷ SERVINGS_PER_TIER[tier]
 */
export const SERVINGS_PER_TIER: Record<QuantityTier, number> = {
  '2-3 servings': 2.5,
  '4-6 servings': 5,
};

/** Tier multiplier: how many batches of the base "2-3" recipe. */
export const TIER_FACTOR: Record<QuantityTier, number> = {
  '2-3 servings': 1,
  '4-6 servings': 2,
};

/** Meal type for serving logic — desserts use single-serving mode. */
export type MealType = 'breakfast' | 'lunch_dinner' | 'snack_dessert';

/** Dessert/snack meal types that use single-serving (no tier selector). */
export function isDessertRecipe(mealType?: string): boolean {
  return mealType === 'snack_dessert';
}

export type IngredientsByTier = Record<QuantityTier, { name: string; quantity: string }[]>;

/** Grouped ingredients for built-in recipe display. */
export interface IngredientGroup {
  emoji: string;
  category: string;
  items: { name: string; quantity: string }[];
}

/** Optional per-step fields for cooking mode (emoji, timer, tip). */
export interface CookingStep {
  title: string;
  description: string;
  emoji?: string;
  timerMinutes?: number;
  tip?: string;
  ingredientsUsed?: string;
  imagePrompt?: string;
  cookingMethod?: string;
  /** Local file URI for user-uploaded step photo. */
  photoUri?: string;
  /** Supabase Storage URL after upload. */
  photoStorageUrl?: string;
}

export type ManualNutrition = { calories: number; proteinG: number; carbsG: number; fatG: number; sodiumMg?: number; fiberG?: number; sugarG?: number };
export interface SavedRecipe {
  /** A fixed batch divided into five containers; tracker logging remains per portion. */
  mealPrep?: {
    portions: 5;
    coldServing: boolean;
    storage: string;
    reheating: string;
    nutritionEstimate: { calories: number; proteinG: number; carbsG: number; fatG: number };
  };
  /** User-entered nutrition for ONE serving; authoritative over estimates. */
  manualNutritionPerServing?: ManualNutrition;
  nutritionCalculation?: { key: string; status: 'ready' | 'unavailable'; updatedAt: number; message?: string };
  /** Exact ingredient yield and denominator for legacy batch nutrition. Persisted with recipe JSON. */
  servingBasis?: { ingredients: number; nutrition: number };
  id: string;
  name: string;
  proteinId: string;
  proteinName: string;
  proteinEmoji: string;
  description?: string;
  ingredients: IngredientsByTier;
  steps: CookingStep[];
  chefTip: string;
  createdAt: number;
  /** Attribution and review retained for private social-media imports. */
  sourceUrl?: string;
  sourceLabel?: string;
  sourceImageUrl?: string;
  sourceServings?: number;
  importWarnings?: string[];
  certification?: {
    status: 'certified' | 'not_certified' | 'unverified';
    issues: string[];
    checkedAt: number;
    nutritionSource?: 'source' | 'edamam';
  };
  mealType?: MealType;
  /** Recipe generation/review status. */
  status?: 'building' | 'ready' | 'pending_review' | 'rejected';
  /** Recipe source: curated (onboarded), ai (AI builder), user (user-submitted). */
  source?: 'curated' | 'ai' | 'user';
  /** Difficulty level. */
  difficulty?: 'Easy' | 'Medium' | 'Hard';
  /** Cuisine type (Indian, Thai, etc.). */
  cuisine?: string;
  /** Cook time in minutes. */
  timeMinutes?: number;
  /** Review result from Claude review engine (for user-submitted recipes). */
  reviewResult?: {
    approved?: boolean;
    score: number;
    issues: string[];
    suggestions: string[];
  };
  /** Community-wide cook count from Supabase. */
  communityCookCount?: number;
  /** AI-generated nutrition data (optional). */
  aiNutrition?: {
    calories: number;
    proteinG: number;
    fatG: number;
    carbsG: number;
    fiberG: number;
    sugarG: number;
    sodiumMg: number;
  };
  // ── Classification fields (from Supabase pipeline) ──
  /** Spice level: Mild, Medium, Hot, Extra hot */
  spiceLevel?: string;
  /** Detailed cuisine type from classification pipeline */
  cuisineType?: string;
  /** Time bucket: "Under 15 min", "15-30 min", "30-60 min", "1-2 hours", "2+ hours" */
  cookTimeBucket?: string;
  /** Dietary tags: "High protein", "Low fat", "Low carb", "Keto", etc. */
  dietaryTags?: string[];
  /** Allergen-free tags: "Gluten free", "Dairy free", "Nut free", etc. */
  allergenTags?: string[];
  /** Cooking method: "Grilled", "Baked", "Stovetop", "Air fryer", etc. */
  cookingMethod?: string;
  /** Fitness goal tags: "Muscle gain", "Fat loss", "Maintenance", etc. */
  fitnessGoal?: string[];
  /** Storage/lifestyle tags: "Meal prep ready", "Kid friendly", etc. */
  storageTags?: string[];
  /** Per-serving calories from Edamam pipeline */
  pipelineCalories?: number;
  /** Per-serving protein from Edamam pipeline */
  pipelineProteinG?: number;
  /** Per-serving carbs from Edamam pipeline */
  pipelineCarbsG?: number;
  /** Per-serving fat from Edamam pipeline */
  pipelineFatG?: number;
}

function defaultIngredientsByTier(): IngredientsByTier {
  return { '2-3 servings': [], '4-6 servings': [] };
}

function normalizeIngredients(ingredients: unknown): IngredientsByTier {
  const def = defaultIngredientsByTier();
  if (ingredients && typeof ingredients === 'object' && !Array.isArray(ingredients)) {
    const obj = ingredients as Record<string, unknown>;
    // Handle new tier keys
    (QUANTITY_TIERS as readonly string[]).forEach((tier) => {
      if (Array.isArray(obj[tier])) {
        def[tier as QuantityTier] = (obj[tier] as { name: string; quantity: string }[]).map(
          (item) =>
            item && typeof item === 'object' && 'name' in item
              ? { name: String(item.name ?? ''), quantity: String(item.quantity ?? '') }
              : { name: '', quantity: '' }
        );
      }
    });
    // Migrate legacy '1lb' data to '2-3 servings' if new tier is empty
    if (def['2-3 servings'].length === 0 && Array.isArray(obj['1lb'])) {
      def['2-3 servings'] = (obj['1lb'] as { name: string; quantity: string }[]).map(
        (item) =>
          item && typeof item === 'object' && 'name' in item
            ? { name: String(item.name ?? ''), quantity: String(item.quantity ?? '') }
            : { name: '', quantity: '' }
      );
    }
    return def;
  }
  if (Array.isArray(ingredients)) {
    def['2-3 servings'] = ingredients.map((item: unknown) =>
      item && typeof item === 'object' && item !== null && 'name' in (item as object)
        ? {
            name: String((item as { name?: string }).name ?? ''),
            quantity: String((item as { quantity?: string }).quantity ?? ''),
          }
        : { name: '', quantity: '' }
    );
    return def;
  }
  return def;
}

export async function getRecipes(proteinId?: string): Promise<SavedRecipe[]> {
  const owner = await accountId();
  const rows = await listRecords<SavedRecipe>(owner, 'recipe', { proteinId: proteinId === 'all' ? undefined : proteinId });
  return Promise.all(rows.map(({ value }) => recipePhotos(owner, { ...value, ingredients: normalizeIngredients(value.ingredients) }, false)));
}

export async function getPersonalRecipe(id: string): Promise<SavedRecipe | null> {
  const owner = await accountId();
  const recipe = await readRecord<SavedRecipe>(owner, 'recipe', id);
  return recipe ? recipePhotos(owner, { ...recipe, ingredients: normalizeIngredients(recipe.ingredients) }, false) : null;
}

export async function saveRecipe(recipe: SavedRecipe): Promise<void> {
  const owner = await accountId();
  await saveRecords(owner, [{ kind: 'recipe', id: recipe.id, value: await recipePhotos(owner, recipe, true) }]);
}

export const BUILTIN_INGREDIENT_GROUPS = _BUILTIN_GROUPS;
export { getBuiltInRecipesForProtein };

export function getBuiltInRecipeById(recipeId: string): SavedRecipe | null {
  return _getBuiltIn(recipeId);
}

/** Get all recipes for a given protein.
 *  Delegates to recipeService for Supabase-backed stale-while-revalidate fetching.
 *  Returns cached/built-in data immediately; Supabase refresh happens in background.
 */
export async function getAllRecipesForProtein(proteinId: string): Promise<SavedRecipe[]> {
  try {
    const { fetchRecipesByProtein } = await import('../../services/recipeService');
    const { recipes } = await fetchRecipesByProtein(proteinId);
    return recipes;
  } catch {
    // Fallback to local-only if recipeService fails to load
    const dietPreference = await getDietPreference();
    const saved = await getRecipes(proteinId).catch(() => [] as SavedRecipe[]);
    const savedForProtein = filterRecipesForPreference(saved.filter((r) => proteinId === 'all' || r.proteinId === proteinId), dietPreference);
    const builtIn = filterRecipesForPreference(proteinId === 'all' ? BUILTIN_RECIPES : getBuiltInRecipesForProtein(proteinId), dietPreference);
    const ids = new Set(builtIn.map((r) => r.id));
    const userOnly = savedForProtein.filter((r) => !ids.has(r.id));
    const personal = new Map(savedForProtein.map(r => [r.id, r]));
    return [...builtIn.map(r => personal.get(r.id) ?? r), ...userOnly];
  }
}

/**
 * Get all recipes for a protein with stale-while-revalidate support.
 * Returns cached data + a refresh promise that resolves when Supabase data is ready.
 */
async function loadProteinRecipes(proteinId: string): Promise<{
  recipes: SavedRecipe[];
  refresh: Promise<SavedRecipe[] | null>;
}> {
  try {
    const { fetchRecipesByProtein } = await import('../../services/recipeService');
    return await fetchRecipesByProtein(proteinId);
  } catch {
    const recipes = await getAllRecipesForProtein(proteinId);
    return { recipes, refresh: Promise.resolve(null) };
  }
}

// Hand a single in-flight category load from the pressed tile to its destination.
// A different category, account, or dietary revision always starts its own load.
type ProteinLoad = { owner: string; proteinId: string; generation: number; startedAt: number; result: ReturnType<typeof loadProteinRecipes> };
let pressedProtein: ProteinLoad | null = null;

export function preloadProteinRecipes(owner: string, proteinId: string, generation: number) {
  const result = loadProteinRecipes(proteinId);
  pressedProtein = { owner, proteinId, generation, startedAt: Date.now(), result };
  // A cancelled gesture may never mount the list to consume this request.
  void result.catch(() => { if (pressedProtein?.result === result) pressedProtein = null; });
}

export function getAllRecipesForProteinWithRefresh(proteinId: string, owner: string | undefined, generation: number) {
  const preload = pressedProtein;
  pressedProtein = null;
  if (preload && preload.owner === owner && preload.proteinId === proteinId &&
    preload.generation === generation && Date.now() - preload.startedAt < 5000) return preload.result;
  return loadProteinRecipes(proteinId);
}

export async function getRecipeById(recipeId: string): Promise<SavedRecipe | null> {
  try {
    const { fetchRecipeById } = await import('../../services/recipeService');
    return await fetchRecipeById(recipeId);
  } catch {
    // Fallback to local-only
    const dietPreference = await getDietPreference();
    const builtIn = getBuiltInRecipeById(recipeId);
    if (builtIn) return filterRecipesForPreference([builtIn], dietPreference)[0] ?? null;
    const saved = await getRecipes();
    const found = saved.find((r) => r.id === recipeId);
    return found ? filterRecipesForPreference([found], dietPreference)[0] ?? null : null;
  }
}

/**
 * Completion stats helper — used by CookingModeScreen.
 *
 * Always returns PER-SERVING nutrition, independent of the number prepared.
 * Stored batches retain their original denominator for compatibility. Numeric
 * serving counts affect batch metadata only, never the displayed serving macros.
 *
 * @param recipe   The recipe with nutrition data
 * @param tier     Exact number prepared (legacy tier strings remain readable).
 */
export function getCompletionStats(recipe: SavedRecipe, servings: QuantityTier | number = 1) {
  const stats = getStoredCompletionStats(recipe, recipe.mealPrep ? 5 : servings);
  if (recipe.mealPrep && !recipe.manualNutritionPerServing && !recipe.pipelineCalories) {
    const estimate = recipe.mealPrep.nutritionEstimate;
    return { ...stats, ...estimate, batchCalories: estimate.calories * 5, batchProteinG: estimate.proteinG * 5 };
  }
  if (recipe.manualNutritionPerServing) {
    const manual = recipe.manualNutritionPerServing;
    return { ...stats, ...manual, fiberG: manual.fiberG ?? 0, sugarG: manual.sugarG ?? 0, sodiumMg: manual.sodiumMg ?? 0, cholesterolMg: 0, saturatedFatG: 0, ironMg: 0, calciumMg: 0, batchCalories: manual.calories * stats.servings, batchProteinG: manual.proteinG * stats.servings };
  }
  if (recipe.nutritionCalculation?.status === 'unavailable') return { ...stats, calories: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0, sugarG: 0, sodiumMg: 0, cholesterolMg: 0, saturatedFatG: 0, ironMg: 0, calciumMg: 0, batchCalories: 0, batchProteinG: 0 };
  if (recipe.pipelineCalories || recipe.pipelineProteinG) {
    stats.calories = Math.round(recipe.pipelineCalories ?? stats.calories);
    stats.proteinG = Math.round(recipe.pipelineProteinG ?? stats.proteinG);
    stats.carbsG = Math.round(recipe.pipelineCarbsG ?? stats.carbsG);
    stats.fatG = Math.round(recipe.pipelineFatG ?? stats.fatG);
    stats.batchCalories = stats.calories * stats.servings;
    stats.batchProteinG = stats.proteinG * stats.servings;
  }
  return stats;
}

function getStoredCompletionStats(recipe: SavedRecipe, tier: QuantityTier | number = 1): {
  proteinG: number;
  calories: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  sugarG: number;
  sodiumMg: number;
  cholesterolMg: number;
  saturatedFatG: number;
  ironMg: number;
  calciumMg: number;
  servings: number;
  batchCalories: number;
  batchProteinG: number;
} {
  const servings = typeof tier === 'number' ? servingCount(tier) : SERVINGS_PER_TIER[tier];
  const factor = servings / nutritionBasis(recipe);

  // Helper: convert batch nutrition to per-serving for the selected tier
  const perServing = (batchVal: number) => Math.round((Number.isFinite(batchVal) ? batchVal : 0) / nutritionBasis(recipe));

  // Try to get full nutrition from built-in recipe (stored as batch totals)
  const builtIn = BUILTIN_RECIPES.find((r) => r.id === recipe.id);
  if (builtIn?.nutrition) {
    const n = builtIn.nutrition;
    return {
      proteinG: perServing(n.proteinG),
      calories: perServing(n.calories),
      carbsG: perServing(n.carbsG),
      fatG: perServing(n.fatG),
      fiberG: perServing(n.fiberG),
      sugarG: perServing(n.sugarG),
      sodiumMg: perServing(n.sodiumMg),
      cholesterolMg: perServing(n.cholesterolMg ?? 0),
      saturatedFatG: perServing(n.saturatedFatG ?? 0),
      ironMg: perServing(n.ironMg ?? 0),
      calciumMg: perServing(n.calciumMg ?? 0),
      servings,
      batchCalories: n.calories * factor,
      batchProteinG: n.proteinG * factor,
    };
  }
  // Try Supabase-loaded nutrition (stored as per-serving values)
  const supabaseNutrition = (recipe as unknown as { nutrition?: NutritionInfo }).nutrition;
  if (supabaseNutrition && supabaseNutrition.calories > 0) {
    const n = supabaseNutrition;
    return {
      proteinG: Math.round(n.proteinG),
      calories: Math.round(n.calories),
      carbsG: Math.round(n.carbsG),
      fatG: Math.round(n.fatG),
      fiberG: Math.round(n.fiberG),
      sugarG: Math.round(n.sugarG),
      sodiumMg: Math.round(n.sodiumMg),
      cholesterolMg: Math.round(n.cholesterolMg ?? 0),
      saturatedFatG: Math.round(n.saturatedFatG ?? 0),
      ironMg: Math.round(n.ironMg ?? 0),
      calciumMg: Math.round(n.calciumMg ?? 0),
      servings,
      batchCalories: Math.round(n.calories * servings),
      batchProteinG: Math.round(n.proteinG * servings),
    };
  }
  // Try AI-generated nutrition data
  if (recipe.aiNutrition) {
    const a = recipe.aiNutrition;
    return {
      proteinG: perServing(a.proteinG),
      calories: perServing(a.calories),
      carbsG: perServing(a.carbsG),
      fatG: perServing(a.fatG),
      fiberG: perServing(a.fiberG),
      sugarG: perServing(a.sugarG),
      sodiumMg: perServing(a.sodiumMg),
      cholesterolMg: 0,
      saturatedFatG: 0,
      ironMg: 0,
      calciumMg: 0,
      servings,
      batchCalories: a.calories * factor,
      batchProteinG: a.proteinG * factor,
    };
  }
  // Fallback: parse from description text (treat as batch values)
  const desc = recipe.chefTip || recipe.description || '';
  const proteinMatch = desc.match(/(\d+)g?\s*protein/i);
  const calMatch = desc.match(/(\d+)\s*kcal/i);
  const batchProtein = proteinMatch ? parseInt(proteinMatch[1], 10) : 0;
  const batchCal = calMatch ? parseInt(calMatch[1], 10) : 0;
  return {
    proteinG: perServing(batchProtein),
    calories: perServing(batchCal),
    carbsG: 0,
    fatG: 0,
    fiberG: 0,
    sugarG: 0,
    sodiumMg: 0,
    cholesterolMg: 0,
    saturatedFatG: 0,
    ironMg: 0,
    calciumMg: 0,
    servings,
    batchCalories: batchCal * factor,
    batchProteinG: batchProtein * factor,
  };
}
