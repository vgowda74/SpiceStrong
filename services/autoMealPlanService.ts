import { accountId, assertAccount } from './accountData';
/**
 * autoMealPlanService.ts — SpiceStrong
 * Auto-generates a 7-day meal plan using library-first matching.
 *
 * Strategy:
 * 1. Score existing recipes against user's calorie/macro targets per meal slot
 * 2. Fill slots from library (free, instant, already has images)
 * 3. For unfilled slots, create placeholder entries with AI-generated hero image
 * 4. Full recipe is generated lazily when user taps the card
 */

import { fetchRecipesByProtein, saveAIRecipe } from './recipeService';
import { applyDietaryFilter, getDietaryRestrictions } from './dietaryService';
import { getPantryIngredientNames } from './pantryService';
import { addToMealPlan, getMealPlanForDate, removeFromMealPlan, type MealSlot } from './mealPlanService';
import { getCompletionStats, type SavedRecipe } from '../src/store/recipes';
import { BUILTIN_RECIPES } from '../src/data/builtInRecipes';
import { generateAllRecipeImages, saveRecipeImages } from './imageGenerationService';
import { filterRecipesForPreference, getAllowedProteinIds, getDietPreference } from '../src/utils/dietPreference';

// ═══════════════════════════════════════
// TYPES
// ═══════════════════════════════════════

export interface AutoPlanPreferences {
  dailyCalories: number;       // e.g. 2000
  dailyProteinG: number;       // e.g. 150
  dailyCarbsG: number;         // e.g. 200
  dailyFatG: number;           // e.g. 65
  slots: MealSlot[];           // which slots to fill per day
  startDate: string;           // YYYY-MM-DD
  samePlanEveryDay: boolean;   // replicate day 1 across all 7 days
  pantryOnly: boolean;         // only use recipes matching pantry items
  mealPrepOnly?: boolean;      // only use recipes with structured meal-prep metadata
  servingCount: number;        // exact number of servings (1-6)
  cuisineStyle?: string | null;
  cookTimeOption?: 'under15' | '15to30' | '30to60' | '60plus' | null;
}

export interface AutoPlanResult {
  totalFilled: number;
  fromLibrary: number;
  aiGenerated: number;
  errors: string[];
}

// ═══════════════════════════════════════
// CALORIE SPLIT PER SLOT
// ═══════════════════════════════════════

const SLOT_CALORIE_SPLIT: Record<MealSlot, number> = {
  breakfast: 0.25,
  lunch: 0.30,
  dinner: 0.30,
  lunch_dinner: 0.30,      // each lunch/dinner gets 30%
  snack_dessert: 0.15,
  others: 0.15,
};

const COOK_TIME_OPTIONS: Record<NonNullable<AutoPlanPreferences['cookTimeOption']>, { label: string; min: number; max: number }> = {
  under15: { label: 'Under 15 min', min: 0, max: 14 },
  '15to30': { label: '15-30 min', min: 15, max: 30 },
  '30to60': { label: '30-60 min', min: 31, max: 60 },
  '60plus': { label: '1 hour+', min: 61, max: Infinity },
};

function getSlotTargets(prefs: AutoPlanPreferences) {
  return prefs.slots.map((slot) => {
    const split = SLOT_CALORIE_SPLIT[slot] || 0.25;
    return {
      slot,
      targetCal: Math.round(prefs.dailyCalories * split),
      targetProtein: Math.round(prefs.dailyProteinG * split),
      targetCarbs: Math.round(prefs.dailyCarbsG * split),
      targetFat: Math.round(prefs.dailyFatG * split),
    };
  });
}

function normalizeTag(value?: string | null): string {
  return (value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function recipeMatchesCuisine(recipe: SavedRecipe, cuisineStyle?: string | null): boolean {
  if (!cuisineStyle) return true;
  const selected = normalizeTag(cuisineStyle);
  const cuisine = normalizeTag(recipe.cuisine);
  const cuisineType = normalizeTag(recipe.cuisineType);
  if (selected === 'indian') {
    return cuisine.endsWith('indian') || cuisineType.endsWith('indian');
  }
  return cuisine === selected || cuisineType === selected;
}

function recipeMatchesCookTime(recipe: SavedRecipe, cookTimeOption?: AutoPlanPreferences['cookTimeOption']): boolean {
  if (!cookTimeOption) return true;
  const option = COOK_TIME_OPTIONS[cookTimeOption];
  const bucket = normalizeTag(recipe.cookTimeBucket);
  if (bucket && normalizeTag(option.label) === bucket) return true;
  if (typeof recipe.timeMinutes === 'number') {
    return recipe.timeMinutes >= option.min && recipe.timeMinutes <= option.max;
  }
  return false;
}

// ═══════════════════════════════════════
// RECIPE SCORING
// ═══════════════════════════════════════

function scoreRecipeForSlot(
  recipe: SavedRecipe,
  targetCal: number,
  targetProtein: number,
  targetCarbs: number,
  targetFat: number,
  pantryNames: string[],
  pantryOnly: boolean,
  cuisineStyle?: string | null,
  cookTimeOption?: AutoPlanPreferences['cookTimeOption'],
): number {
  const stats = getCompletionStats(recipe, '2-3 servings');
  if (stats.calories === 0) return 0;

  // Pantry ingredient match
  let pantryScore = 0;
  const recipeIngs = (recipe.ingredients?.['2-3 servings'] ?? []).map((i) => i.name.toLowerCase());
  if (pantryNames.length > 0 && recipeIngs.length > 0) {
    const matched = recipeIngs.filter((ing) =>
      pantryNames.some((pn) => ing.includes(pn) || pn.includes(ing))
    );
    pantryScore = matched.length / recipeIngs.length;
  }

  // If pantryOnly and less than 50% match, reject
  if (pantryOnly && pantryScore < 0.5) return 0;

  // Calorie proximity (±20% is ideal)
  const calDiff = Math.abs(stats.calories - targetCal) / Math.max(targetCal, 1);
  const calScore = Math.max(0, 1 - calDiff);

  // Protein proximity
  const protDiff = Math.abs(stats.proteinG - targetProtein) / Math.max(targetProtein, 1);
  const protScore = Math.max(0, 1 - protDiff);

  // Carbs proximity
  const carbDiff = Math.abs(stats.carbsG - targetCarbs) / Math.max(targetCarbs, 1);
  const carbScore = Math.max(0, 1 - carbDiff);

  // Fat proximity
  const fatDiff = Math.abs(stats.fatG - targetFat) / Math.max(targetFat, 1);
  const fatScore = Math.max(0, 1 - fatDiff);

  const cuisineScore = cuisineStyle ? (recipeMatchesCuisine(recipe, cuisineStyle) ? 1 : 0) : 0;
  const cookTimeScore = cookTimeOption ? (recipeMatchesCookTime(recipe, cookTimeOption) ? 1 : 0) : 0;

  // Weighted: macros first, then pantry/preference boosts.
  return (
    calScore * 0.22 +
    protScore * 0.31 +
    carbScore * 0.13 +
    fatScore * 0.09 +
    pantryScore * 0.10 +
    cuisineScore * 0.08 +
    cookTimeScore * 0.07
  );
}

// ═══════════════════════════════════════
// LIBRARY RECIPE FETCHING
// ═══════════════════════════════════════

async function getAllRecipes(): Promise<SavedRecipe[]> {
  const all: SavedRecipe[] = [];
  const seen = new Set<string>();
  const dietPreference = await getDietPreference();
  const allowedProteinIds = getAllowedProteinIds(dietPreference);

  // Built-in first (instant)
  for (const r of filterRecipesForPreference(BUILTIN_RECIPES, dietPreference)) {
    if (!seen.has(r.id)) { all.push(r); seen.add(r.id); }
  }

  // Fetch from Supabase for all proteins
  const fetches = allowedProteinIds.map(async (pid) => {
    try {
      const { recipes } = await fetchRecipesByProtein(pid);
      return recipes;
    } catch { return []; }
  });

  const results = await Promise.all(fetches);
  for (const recipes of results) {
    for (const r of recipes) {
      if (!seen.has(r.id)) { all.push(r); seen.add(r.id); }
    }
  }

  return all;
}

// ═══════════════════════════════════════
// PLACEHOLDER RECIPE FOR AI GENERATION
// ═══════════════════════════════════════

function createPlaceholderRecipe(
  slot: MealSlot,
  targetCal: number,
  targetProtein: number,
  targetCarbs: number,
  targetFat: number,
  dietPreference: Awaited<ReturnType<typeof getDietPreference>>,
  prefs: AutoPlanPreferences,
): SavedRecipe {
  const cuisinePrefix = prefs.cuisineStyle ? `${prefs.cuisineStyle} ` : '';
  const slotNames: Record<MealSlot, string> = {
    breakfast: `${cuisinePrefix}High-Protein Breakfast`,
    lunch: `${cuisinePrefix}High-Protein Lunch`,
    dinner: `${cuisinePrefix}High-Protein Dinner`,
    lunch_dinner: `${cuisinePrefix}High-Protein Meal`,
    snack_dessert: `${cuisinePrefix}Protein Snack`,
    others: `${cuisinePrefix}High-Protein Meal`,
  };
  const cookTime = prefs.cookTimeOption ? COOK_TIME_OPTIONS[prefs.cookTimeOption] : null;
  const placeholderIngredients = getPlaceholderIngredients(slot, dietPreference, prefs.cuisineStyle);

  const id = `autoplan_${slot}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  return {
    id,
    name: slotNames[slot],
    proteinId: dietPreference === 'veg' ? 'paneer' : 'chicken',
    proteinName: 'Auto Plan',
    proteinEmoji: '🍽',
    description: `Auto-planned ${prefs.cuisineStyle ? `${prefs.cuisineStyle} ` : ''}meal (~${targetCal} cal, ~${targetProtein}g protein${cookTime ? `, ${cookTime.label}` : ''}). Tap to generate full recipe.`,
    ingredients: {
      '2-3 servings': placeholderIngredients,
      '4-6 servings': placeholderIngredients.map((i) => ({ ...i, quantity: `2x ${i.quantity}` })),
    },
    servingBasis: { ingredients: 2.5, nutrition: 2.5 },
    steps: [],
    chefTip: '',
    createdAt: Date.now(),
    mealType: slot,
    status: 'building',
    source: 'ai',
    cuisine: prefs.cuisineStyle ?? undefined,
    cuisineType: prefs.cuisineStyle ?? undefined,
    cookTimeBucket: cookTime?.label,
    timeMinutes: cookTime && Number.isFinite(cookTime.max) ? cookTime.max : undefined,
    // Store target macros as batch values (×2.5 so getCompletionStats divides back to per-serving)
    aiNutrition: {
      calories: Math.round(targetCal * 2.5),
      proteinG: Math.round(targetProtein * 2.5),
      carbsG: Math.round(targetCarbs * 2.5),
      fatG: Math.round(targetFat * 2.5),
      fiberG: 0,
      sugarG: 0,
      sodiumMg: 0,
    },
  };
}

function getPlaceholderIngredients(
  slot: MealSlot,
  dietPreference: Awaited<ReturnType<typeof getDietPreference>>,
  cuisineStyle?: string | null,
): { name: string; quantity: string }[] {
  const protein = dietPreference === 'veg' ? 'paneer' : slot === 'snack_dessert' ? 'Greek yogurt' : 'eggs';
  const cuisine = normalizeTag(cuisineStyle);
  if (cuisine.endsWith('indian')) {
    if (slot === 'breakfast') {
      return [
        { name: protein, quantity: '150g' },
        { name: 'spinach', quantity: '1 cup' },
        { name: 'tomato', quantity: '1 medium' },
        { name: 'Indian spices', quantity: '2 tsp' },
      ];
    }
    return [
      { name: dietPreference === 'veg' ? 'paneer' : 'chicken', quantity: '180g' },
      { name: 'basmati rice', quantity: '1 cup' },
      { name: 'onion', quantity: '1 medium' },
      { name: 'Indian spices', quantity: '2 tsp' },
    ];
  }
  return [
    { name: protein, quantity: '150g' },
    { name: 'vegetables', quantity: '1 cup' },
    { name: 'whole grains', quantity: '1 serving' },
    { name: 'fresh herbs', quantity: '1 tbsp' },
  ];
}

// ═══════════════════════════════════════
// MAIN: GENERATE AUTO MEAL PLAN
// ═══════════════════════════════════════

export async function generateAutoMealPlan(
  prefs: AutoPlanPreferences,
  onProgress?: (msg: string) => void,
): Promise<AutoPlanResult> {
  const result: AutoPlanResult = { totalFilled: 0, fromLibrary: 0, aiGenerated: 0, errors: [] };

  try {
    const owner = await accountId();
    onProgress?.('Loading your recipes...');
    const [allRecipes, dietary, pantryNames] = await Promise.all([
      getAllRecipes(),
      getDietaryRestrictions(),
      getPantryIngredientNames(),
    ]);
    const dietPreference = await getDietPreference();

    // Apply dietary filter
    const eligible = applyDietaryFilter(allRecipes, dietary)
      .filter(recipe => !prefs.mealPrepOnly || !!recipe.mealPrep);
    console.log(`[SpiceStrong] Auto plan: ${eligible.length} eligible recipes`);

    const slotTargets = getSlotTargets(prefs);

    const findBestMatch = (
      { slot, targetCal, targetProtein, targetCarbs, targetFat }: ReturnType<typeof getSlotTargets>[number],
      usedIds: Set<string>,
    ) => {
      const slotPool = eligible
        .filter((r) => {
          if (prefs.mealPrepOnly && r.mealType && r.mealType !== slot) return false;
          if (slot === 'breakfast' && r.mealType && r.mealType !== 'breakfast') return false;
          if (slot === 'snack_dessert' && r.mealType && r.mealType !== 'snack_dessert') return false;
          return true;
        })
        .filter((r) => !usedIds.has(r.id));

      const cuisinePool = prefs.cuisineStyle
        ? slotPool.filter((r) => recipeMatchesCuisine(r, prefs.cuisineStyle))
        : slotPool;
      const cookTimePool = prefs.cookTimeOption
        ? cuisinePool.filter((r) => recipeMatchesCookTime(r, prefs.cookTimeOption))
        : cuisinePool;
      const candidatePool = cookTimePool.length > 0 ? cookTimePool : cuisinePool;

      const slotRecipes = candidatePool
        .map((r) => ({
          recipe: r,
          score: scoreRecipeForSlot(
            r,
            targetCal,
            targetProtein,
            targetCarbs,
            targetFat,
            pantryNames,
            prefs.pantryOnly,
            prefs.cuisineStyle,
            prefs.cookTimeOption,
          ),
        }))
        .filter((r) => r.score > 0) // Remove zero-scored (pantryOnly rejects)
        .sort((a, b) => b.score - a.score);

      return slotRecipes[0];
    };

    // Validate every selected meal before replacing any existing entries.
    // Batch recipes may be reused for lunch and dinner when choices are limited.
    if (prefs.mealPrepOnly) {
      const missingSlots = slotTargets.filter(target => {
        const match = findBestMatch(target, new Set());
        return !match || match.score <= 0.4;
      });
      if (missingSlots.length > 0) {
        const labels = [...new Set(missingSlots.map(({ slot }) => slot === 'breakfast' ? 'breakfast' : slot === 'snack_dessert' ? 'snack / dessert' : 'lunch / dinner'))];
        result.errors.push(`No matching meal-prep recipes were found for ${labels.join(', ')} with your selected preferences. Choose different meal slots or add more meal-prep recipes. Your existing plan has not been changed.`);
        return result;
      }
    }

    // Day 1 picks — reused for all 7 days when samePlanEveryDay is true
    let day1Picks: { slot: MealSlot; recipeId: string; recipeName: string; proteinName: string; proteinEmoji: string; mealType?: string; isPlaceholder: boolean }[] = [];

    // Generate for 7 days
    for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
      const d = new Date(prefs.startDate);
      d.setDate(d.getDate() + dayOffset);
      const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const dayName = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()];

      onProgress?.(`Planning ${dayName}...`);

      // Clear existing entries for this day
      await assertAccount(owner);
      const existing = await getMealPlanForDate(dateStr);
      for (const entry of existing) {
        await assertAccount(owner);
        await removeFromMealPlan(entry.id, entry.date);
      }

      // If same plan every day and we already have day 1 picks, replicate
      if (prefs.samePlanEveryDay && dayOffset > 0 && day1Picks.length > 0) {
        for (const pick of day1Picks) {
          await assertAccount(owner);
          const addResult = await addToMealPlan(dateStr, pick.slot, {
            id: pick.recipeId,
            name: pick.recipeName,
            proteinName: pick.proteinName,
            proteinEmoji: pick.proteinEmoji,
            mealType: pick.mealType,
            servingCount: prefs.servingCount,
          });
          if (addResult.success) {
            result.totalFilled++;
            if (pick.isPlaceholder) result.aiGenerated++;
            else result.fromLibrary++;
          }
        }
        continue;
      }

      // Track used recipe IDs this week to avoid repeats (only when different each day)
      const usedThisWeek = new Set<string>();

      for (const { slot, targetCal, targetProtein, targetCarbs, targetFat } of slotTargets) {
        let bestMatch = findBestMatch({ slot, targetCal, targetProtein, targetCarbs, targetFat }, usedThisWeek);
        if (prefs.mealPrepOnly && (!bestMatch || bestMatch.score <= 0.4)) {
          bestMatch = findBestMatch({ slot, targetCal, targetProtein, targetCarbs, targetFat }, new Set());
        }

        if (bestMatch && bestMatch.score > 0.4) {
          const r = bestMatch.recipe;
          await assertAccount(owner);
          const addResult = await addToMealPlan(dateStr, slot, {
            id: r.id,
            name: r.name,
            proteinName: r.proteinName,
            proteinEmoji: r.proteinEmoji,
            mealType: r.mealType,
            servingCount: prefs.servingCount,
          });
          if (addResult.success) {
            result.fromLibrary++;
            result.totalFilled++;
            usedThisWeek.add(r.id);
            if (dayOffset === 0) day1Picks.push({ slot, recipeId: r.id, recipeName: r.name, proteinName: r.proteinName, proteinEmoji: r.proteinEmoji, mealType: r.mealType, isPlaceholder: false });
          }
        } else {
          // Never substitute an ordinary AI placeholder in strict meal-prep mode.
          if (prefs.mealPrepOnly) continue;
          // Create placeholder — hero image only, full recipe generated on tap
          const placeholder = createPlaceholderRecipe(slot, targetCal, targetProtein, targetCarbs, targetFat, dietPreference, prefs);

          // Save placeholder first so the tracker can resolve the recipe even if image generation is slow.
          await assertAccount(owner);
          await saveAIRecipe(placeholder);

          try {
            // Generate hero image only
            onProgress?.(`Creating image for ${dayName} ${slot === 'breakfast' ? 'breakfast' : slot === 'snack_dessert' ? 'snack' : 'meal'}...`);
            const images = await generateAllRecipeImages({
              id: placeholder.id,
              name: placeholder.name,
              ingredients: placeholder.ingredients,
              steps: [], // No steps yet — hero only
            });
            await assertAccount(owner);
            await saveRecipeImages(placeholder.id, { dishImage: images.dishImage, ingredientImages: {}, stepImages: {} });
          } catch (imgErr) {
            console.warn('[SpiceStrong] Auto plan image generation failed:', imgErr);
          }

          await assertAccount(owner);
          const addResult = await addToMealPlan(dateStr, slot, {
            id: placeholder.id,
            name: placeholder.name,
            proteinName: placeholder.proteinName,
            proteinEmoji: placeholder.proteinEmoji,
            mealType: placeholder.mealType,
            servingCount: prefs.servingCount,
          });
          if (addResult.success) {
            result.aiGenerated++;
            result.totalFilled++;
            if (dayOffset === 0) day1Picks.push({ slot, recipeId: placeholder.id, recipeName: placeholder.name, proteinName: placeholder.proteinName, proteinEmoji: placeholder.proteinEmoji, mealType: placeholder.mealType, isPlaceholder: true });
          }
        }
      }
    }

    onProgress?.('Meal plan ready!');
    console.log(`[SpiceStrong] Auto plan complete: ${result.totalFilled} filled (${result.fromLibrary} library, ${result.aiGenerated} AI)`);
  } catch (err: any) {
    console.error('[SpiceStrong] Auto plan failed:', err);
    result.errors.push(err?.message ?? 'Unknown error');
  }

  return result;
}
