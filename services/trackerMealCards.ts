import { getRecipeCardImage } from '@/src/data/recipeImages';
import { getRecipeById, getCompletionStats, type SavedRecipe } from '@/src/store/recipes';
import { loggedMealMicronutrients, type Micronutrients } from '@/src/utils/micronutrients';
import { loadRecipeImages } from './imageGenerationService';
import type { MealPlanEntry } from './mealPlanService';
import { getRecipeImageUrls } from './recipeService';

export interface MacroOverride {
  imageKind?: 'illustration' | 'official_photo';
  imageSourceUrl?: string;
  micronutrients?: Micronutrients;
  loggedServings?: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  description?: string;
  components?: string[];
  photoUri: string;
  photoUris?: string[];
}

async function recipeDetails(id: string, includeImages: boolean) {
  const recipe = await getRecipeById(id);
  if (!includeImages) return { recipe, imageUri: null };
  const ai = await loadRecipeImages(id).catch(() => null);
  const imageUri = ai?.dishImage || (await getRecipeImageUrls(id).catch(() => null))?.heroUrl || null;
  return { recipe, imageUri };
}

/** Repeated meals share recipe lookups, while keeping their own portions and edits.
 * Nutrition-only callers can skip image enrichment; stored snapshots stay intact.
 */
export function createMealCardLoader({ includeImages = true, snapshotMacrosOnly = false }: { includeImages?: boolean; snapshotMacrosOnly?: boolean } = {}) {
  const recipes = new Map<string, ReturnType<typeof recipeDetails>>();
  return async (entry: MealPlanEntry) => {
    let saved: MacroOverride | undefined;
    if (entry.nutritionSnapshot) {
      try { saved = JSON.parse(entry.nutritionSnapshot); } catch { /* Use recipe nutrition for older entries. */ }
    }
    const hasSavedMacros = saved && [saved.calories, saved.proteinG, saved.carbsG, saved.fatG]
      .every(value => typeof value === 'number' && Number.isFinite(value));
    const isQuickAdd = entry.recipeId.startsWith('quick_');
    const autoplan = entry.recipeId.startsWith('autoplan_');
    let recipe: SavedRecipe | null = null;
    let imageUri: string | null = null;
    // Only explicit macro-only consumers can omit recipe details. Normal card
    // and micronutrient consumers keep the full recipe fallback behavior.
    if (!isQuickAdd && (includeImages || !snapshotMacrosOnly || !hasSavedMacros)) {
      const details = recipes.get(entry.recipeId) ?? recipeDetails(entry.recipeId, includeImages);
      recipes.set(entry.recipeId, details);
      ({ recipe, imageUri } = await details);
    }
    const loggedServings = saved?.loggedServings ?? entry.loggedServings;
    const readyAutoplan = recipe?.status === 'ready' && (recipe.aiNutrition || ('nutrition' in recipe && recipe.nutrition));
    const stats = recipe && (!autoplan || readyAutoplan || recipe.aiNutrition)
      ? getCompletionStats(recipe, autoplan && readyAutoplan ? '2-3 servings' : 1) : null;
    let calories = stats?.calories ?? 0;
    let proteinG = stats?.proteinG ?? 0;
    if (autoplan && !calories && !saved) {
      const description = entry.recipeName + ' ' + (recipe?.description ?? '');
      calories = Number(description.match(/~?(\d+)\s*cal/i)?.[1] ?? 0);
      proteinG = Number(description.match(/~?(\d+)g?\s*protein/i)?.[1] ?? proteinG);
    }
    imageUri = saved?.photoUri || imageUri;
    return {
      ...entry, recipe, isQuickAdd, loggedServings, imageUri,
      photoUris: saved?.photoUris ?? (imageUri ? [imageUri] : []),
      builtinImage: includeImages && recipe && !autoplan ? getRecipeCardImage(recipe.id) : undefined,
      imageKind: saved?.imageKind,
      imageSourceUrl: saved?.imageSourceUrl,
      calories: saved?.calories ?? calories, proteinG: saved?.proteinG ?? proteinG,
      carbsG: saved?.carbsG ?? stats?.carbsG ?? 0, fatG: saved?.fatG ?? stats?.fatG ?? 0,
      micronutrients: loggedMealMicronutrients(recipe, loggedServings, saved),
    };
  };
}

export type EnrichedEntry = Awaited<ReturnType<ReturnType<typeof createMealCardLoader>>>;

export function mealCardDetails(entry: EnrichedEntry) {
  const servings = entry.loggedServings ?? 1;
  const portion = entry.isQuickAdd ? 'Meal entry' : entry.servingCount && !entry.loggedServings
    ? 'Preparing ' + entry.servingCount + ' servings · nutrition per serving'
    : servings + (servings === 1 ? ' serving' : ' servings');
  return {
    name: entry.recipeName, emoji: entry.proteinEmoji, illustrated: entry.imageKind === 'illustration',
    image: entry.imageUri ? { uri: entry.imageUri } : entry.builtinImage, portion,
    calories: entry.calories, proteinG: entry.proteinG, carbsG: entry.carbsG, fatG: entry.fatG,
  };
}

export function fallbackMealSnapshot(entry: EnrichedEntry) {
  if (entry.recipe?.status === 'building') return undefined;
  return JSON.stringify({
    calories: entry.calories, proteinG: entry.proteinG, carbsG: entry.carbsG, fatG: entry.fatG,
    micronutrients: entry.micronutrients, loggedServings: entry.loggedServings,
    photoUri: entry.imageUri ?? '', photoUris: entry.photoUris, imageKind: entry.imageKind, imageSourceUrl: entry.imageSourceUrl,
  });
}
