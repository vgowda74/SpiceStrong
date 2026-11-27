import { accountId, assertAccount, saveRecords } from './accountData';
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

import { fetchRecipesByProtein } from './recipeService';
import { getDietaryRestrictions } from './dietaryService';
import { getPantryIngredientNames } from './pantryService';
import { addToMealPlan, getMealsForRange, type MealPlanEntry, type MealSlot } from './mealPlanService';
import { assertMealPlanStartDate, getMealPlanDates } from '@/src/utils/mealPlanDates';
import { supabase } from './supabase';
import { getCompletionStats, type SavedRecipe } from '../src/store/recipes';
import { BUILTIN_RECIPES } from '../src/data/builtInRecipes';
import { generateAllRecipeImages, saveRecipeImages } from './imageGenerationService';
import { filterRecipesForPreference, getDietPreference, resolveDietPreference, type DietPreference } from '../src/utils/dietPreference';
import { filterMealPlanRecipes, hasKnownMealPlanNutrition, normalizeMealPlanRestrictions, resolveMealPlanProteinIds } from './mealPlanPreferencesService';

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
  /** Selected primary proteins; omitted only for legacy callers. Empty selections fail. */
  proteinIds?: string[];
}

export interface AutoPlanResult {
  totalFilled: number;
  fromLibrary: number;
  aiGenerated: number;
  errors: string[];
}

export interface AutoPlanGenerationOptions {
  /** Exact existing entry IDs covered by the user's replacement confirmation. */
  replacementConfirmedIds?: string[];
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

function recipeMatchesPantry(recipe: SavedRecipe, pantryNames: string[]): boolean {
  const ingredients = recipe.ingredients?.['2-3 servings'] ?? [];
  const names = pantryNames.map(name => name.toLowerCase().trim()).filter(Boolean);
  return ingredients.length > 0 && ingredients.filter(ingredient => names.some(name =>
    ingredient.name.toLowerCase().includes(name) || name.includes(ingredient.name.toLowerCase()))).length / ingredients.length >= 0.5;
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

async function getAllRecipes(proteinIds: readonly string[], dietPreference: DietPreference | null): Promise<SavedRecipe[]> {
  const all: SavedRecipe[] = [];
  const seen = new Set<string>();
  const allowedProteinIds = new Set(proteinIds);

  // Built-in first (instant)
  for (const r of filterRecipesForPreference(BUILTIN_RECIPES, dietPreference).filter(recipe => allowedProteinIds.has(recipe.proteinId))) {
    if (!seen.has(r.id)) { all.push(r); seen.add(r.id); }
  }

  // Fetch only primary proteins revalidated against the current saved choices.
  const fetches = proteinIds.map(async (pid) => {
    try {
      const { recipes } = await fetchRecipesByProtein(pid);
      return recipes;
    } catch { return []; }
  });

  const results = await Promise.all(fetches);
  for (const recipes of results) {
    for (const r of recipes) {
      if (allowedProteinIds.has(r.proteinId) && !seen.has(r.id)) { all.push(r); seen.add(r.id); }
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
    mealType: slot === 'lunch' || slot === 'dinner' ? 'lunch_dinner' : slot === 'others' ? 'snack_dessert' : slot,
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

async function removeDatedMeal(owner: string, entry: Pick<MealPlanEntry, 'id' | 'date'>) {
  await assertAccount(owner);
  assertMealPlanStartDate(entry.date);
  // An approved ID moved to another day must not be removed from its new date.
  const { error } = await supabase.from('account_records').delete()
    .eq('user_id', owner).eq('kind', 'meal').eq('id', entry.id).eq('day', entry.date);
  if (error) throw new Error(error.message);
}

export async function generateAutoMealPlan(
  prefs: AutoPlanPreferences,
  onProgress?: (msg: string) => void,
  options: AutoPlanGenerationOptions = {},
): Promise<AutoPlanResult> {
  const result: AutoPlanResult = { totalFilled: 0, fromLibrary: 0, aiGenerated: 0, errors: [] };
  const created: { id: string; date: string; placeholder: boolean }[] = [];
  let owner: string | undefined;
  let replacementStarted = false;
  let uncertainAddition = false;

  const refreshWidget = () => {
    void import('./nutritionWidgetService').then(m => m.scheduleNutritionWidgetRefresh()).catch(() => {});
  };

  try {
    assertMealPlanStartDate(prefs.startDate);
    if (!prefs.slots.length) throw new Error('Choose at least one meal slot. Your existing plan has not been changed.');
    const dates = getMealPlanDates(prefs.startDate);
    const targetDates = new Set(dates);
    const approvedIds = new Set(options.replacementConfirmedIds ?? []);
    owner = await accountId();
    const planningOwner = owner;
    const checkDateAndAccount = async () => {
      await assertAccount(planningOwner);
      // Long recipe/image work must not turn yesterday into a replacement target.
      assertMealPlanStartDate(prefs.startDate);
    };
    const readApprovedEntries = async () => {
      await checkDateAndAccount();
      const latest = await getMealsForRange(dates[0], dates[6], { includePhotos: false });
      await checkDateAndAccount();
      const entries = latest.filter(entry => targetDates.has(entry.date));
      const newIds = new Set(created.map(entry => entry.id));
      if (entries.some(entry => !approvedIds.has(entry.id) && !newIds.has(entry.id))) {
        throw new Error('Meals in these dates have changed. Review the selected week and confirm replacement again.');
      }
      return entries.filter(entry => !newIds.has(entry.id));
    };
    // Refuse a replacement before recipe/image preparation unless it was approved.
    await readApprovedEntries();
    onProgress?.('Loading your recipes...');
    const [savedDietary, savedDietPreference, pantryNames] = await Promise.all([
      getDietaryRestrictions(),
      getDietPreference(),
      getPantryIngredientNames(),
    ]);
    const dietary = normalizeMealPlanRestrictions(savedDietary);
    const dietPreference = resolveDietPreference(savedDietPreference, dietary);
    const proteinIds = resolveMealPlanProteinIds(prefs.proteinIds, dietPreference, dietary);
    const constraintsActive = prefs.proteinIds !== undefined || dietPreference === 'veg' || dietary.dietaryTags.length > 0
      || dietary.allergenTags.length > 0 || !!prefs.mealPrepOnly || prefs.pantryOnly;
    const allRecipes = await getAllRecipes(proteinIds, dietPreference);
    await checkDateAndAccount();

    // Planning requires ALL saved dietary goals. Ingredient safety still uses
    // the central filter; its general browsing ANY-goal semantics are unchanged.
    const eligible = filterMealPlanRecipes(allRecipes, dietPreference, dietary, proteinIds)
      .filter(recipe => (!prefs.mealPrepOnly || !!recipe.mealPrep)
        && (!constraintsActive || (recipe.status !== 'building' && recipe.steps.length > 0
          && recipe.ingredients['2-3 servings'].length > 0 && hasKnownMealPlanNutrition(recipe)))
        && (!constraintsActive || !prefs.pantryOnly || recipeMatchesPantry(recipe, pantryNames)));
    console.log(`[SpiceStrong] Auto plan: ${eligible.length} eligible recipes`);

    const slotTargets = getSlotTargets(prefs);

    const findBestMatch = (
      { slot, targetCal, targetProtein, targetCarbs, targetFat }: ReturnType<typeof getSlotTargets>[number],
      usedIds: Set<string>,
    ) => {
      const slotPool = eligible
        .filter((r) => {
          if (constraintsActive) {
            const type = slot === 'lunch' || slot === 'dinner' ? 'lunch_dinner' : slot === 'others' ? 'snack_dessert' : slot;
            return r.mealType === type;
          }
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
      const candidatePool = constraintsActive ? cookTimePool : cookTimePool.length > 0 ? cookTimePool : cuisinePool;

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
        .filter((r) => constraintsActive || r.score > 0) // Hard pantry filtering already ran above.
        .sort((a, b) => b.score - a.score);

      return slotRecipes[0];
    };

    // Validate every selected meal before replacing any existing entries.
    // Batch recipes may be reused for lunch and dinner when choices are limited.
    if (constraintsActive) {
      const missingSlots = slotTargets.filter(target => {
        const match = findBestMatch(target, new Set());
        return !match;
      });
      if (missingSlots.length > 0) {
        const labels = [...new Set(missingSlots.map(({ slot }) => slot === 'breakfast' ? 'breakfast'
          : slot === 'snack_dessert' ? 'snack / dessert' : slot === 'others' ? 'other meals' : 'lunch / dinner'))];
        result.errors.push(`No complete recipes with known nutrition match ${labels.join(', ')} for your selected proteins and dietary preferences. Choose different meal slots or filters, or add matching recipes. Your existing plan has not been changed.`);
        return result;
      }
    }

    type PreparedPick = { slot: MealSlot; recipe: SavedRecipe; isPlaceholder: boolean };
    const prepared: { date: string; picks: PreparedPick[] }[] = [];
    let day1Picks: PreparedPick[] = [];

    // Choose the entire week before any existing meal can be removed.
    for (const [dayOffset, date] of dates.entries()) {
      onProgress?.(`Preparing day ${dayOffset + 1} of 7...`);
      if (prefs.samePlanEveryDay && dayOffset > 0) {
        prepared.push({ date, picks: day1Picks });
        continue;
      }
      const usedToday = new Set<string>();
      const picks: PreparedPick[] = [];
      for (const target of slotTargets) {
        let match = findBestMatch(target, usedToday);
        if (constraintsActive && !match) match = findBestMatch(target, new Set());
        if (match && (constraintsActive || match.score > 0.4)) {
          picks.push({ slot: target.slot, recipe: match.recipe, isPlaceholder: false });
          usedToday.add(match.recipe.id);
        } else {
          if (constraintsActive) throw new Error('Could not match every meal to your selected proteins and dietary preferences. Your existing plan has not been changed.');
          picks.push({ slot: target.slot, isPlaceholder: true,
            recipe: createPlaceholderRecipe(target.slot, target.targetCal, target.targetProtein, target.targetCarbs, target.targetFat, dietPreference, prefs) });
        }
      }
      if (picks.length !== slotTargets.length) throw new Error('Could not prepare a complete week. Your existing plan has not been changed.');
      if (dayOffset === 0) day1Picks = picks;
      prepared.push({ date, picks });
    }

    const preferenceSignature = (preference: DietPreference | null, restrictions: typeof dietary) =>
      JSON.stringify([resolveDietPreference(preference, restrictions), [...restrictions.dietaryTags].sort(), [...restrictions.allergenTags].sort()]);
    const originalPreferences = preferenceSignature(dietPreference, dietary);
    const assertFoodPreferencesUnchanged = async () => {
      await checkDateAndAccount();
      const [currentRestrictions, currentPreference] = await Promise.all([getDietaryRestrictions(), getDietPreference()]);
      const normalized = normalizeMealPlanRestrictions(currentRestrictions);
      resolveMealPlanProteinIds(prefs.proteinIds, currentPreference, normalized);
      if (preferenceSignature(currentPreference, normalized) !== originalPreferences) {
        throw new Error('Your dietary preferences changed while the plan was being prepared. Generate a new plan with your current preferences. Your existing meals have not been changed.');
      }
      await checkDateAndAccount();
    };
    await assertFoodPreferencesUnchanged();

    // Resolve each unique placeholder first. A recipe/image failure cannot erase
    // a day that was already planned. Image failure still allows a recipe card.
    const placeholders = new Map<string, SavedRecipe>();
    for (const day of prepared) for (const pick of day.picks) {
      if (pick.isPlaceholder) placeholders.set(pick.recipe.id, pick.recipe);
    }
    for (const placeholder of placeholders.values()) {
      await checkDateAndAccount();
      await saveRecords(planningOwner, [{ kind: 'recipe', id: placeholder.id, value: placeholder }]);
      await checkDateAndAccount();
      try {
        onProgress?.(`Creating image for ${placeholder.name}...`);
        const images = await generateAllRecipeImages({ id: placeholder.id, name: placeholder.name,
          ingredients: placeholder.ingredients, steps: [] });
        await checkDateAndAccount();
        await saveRecipeImages(placeholder.id, { dishImage: images.dishImage, ingredientImages: {}, stepImages: {} }, planningOwner);
      } catch (imageError) {
        console.warn('[SpiceStrong] Auto plan image generation failed:', imageError);
      }
      await checkDateAndAccount();
    }

    // Check the actual current entries again after preparation, not just the
    // snapshot shown by the confirmation dialog.
    await assertFoodPreferencesUnchanged();
    await readApprovedEntries();
    for (const [index, day] of prepared.entries()) {
      onProgress?.(`Saving day ${index + 1} of 7...`);
      for (const pick of day.picks) {
        await checkDateAndAccount();
        const recipe = pick.recipe;
        const added = await addToMealPlan(day.date, pick.slot, { id: recipe.id, name: recipe.name,
          proteinName: recipe.proteinName, proteinEmoji: recipe.proteinEmoji,
          mealType: recipe.mealType, servingCount: prefs.servingCount }, { owner: planningOwner, sourceRecipe: recipe });
        if (!added.success || !added.entryId) {
          uncertainAddition = true;
          throw new Error(added.error || 'Could not save every meal in the new week.');
        }
        created.push({ id: added.entryId, date: day.date, placeholder: pick.isPlaceholder });
      }
    }

    // Keep the original entries until the replacement week has been fully added.
    // Only IDs in the explicit confirmation can be deleted, and never past days.
    await assertFoodPreferencesUnchanged();
    for (const date of dates) {
      const latest = await readApprovedEntries();
      const entries: MealPlanEntry[] = latest.filter(entry => entry.date === date);
      for (const entry of entries) {
        await checkDateAndAccount();
        assertMealPlanStartDate(entry.date);
        // A transport failure can hide a successful delete. Once any delete is
        // attempted, keep the complete replacement rather than risking an empty day.
        replacementStarted = true;
        await removeDatedMeal(planningOwner, entry);
      }
    }
    result.totalFilled = created.length;
    result.aiGenerated = created.filter(entry => entry.placeholder).length;
    result.fromLibrary = result.totalFilled - result.aiGenerated;
    refreshWidget();
    onProgress?.('Meal plan ready!');
    console.log(`[SpiceStrong] Auto plan complete: ${result.totalFilled} filled (${result.fromLibrary} library, ${result.aiGenerated} AI)`);
  } catch (err: any) {
    console.error('[SpiceStrong] Auto plan failed:', err);
    result.errors.push(err?.message ?? 'Unknown error');
    if (created.length && !replacementStarted) {
      // Before replacement starts, try to remove only this attempt's additions.
      // A failed request is not a transaction: cleanup can also fail offline.
      let remaining = created.length;
      try {
        await assertAccount(owner);
        const current = await getMealsForRange(created[0].date, created[created.length - 1].date, { includePhotos: false });
        for (const addition of created) {
          const entry = current.find(value => value.id === addition.id);
          if (!entry) { remaining--; continue; }
          if (entry.consumptionStatus === 'consumed') continue;
          try {
            await assertAccount(owner);
            assertMealPlanStartDate(entry.date);
            await removeDatedMeal(owner!, entry);
            remaining--;
          } catch { /* Keep an unconfirmed, consumed, past, or unreachable entry. */ }
        }
      } catch { /* The original plan is retained when cleanup is unavailable. */ }
      result.errors.push(remaining || uncertainAddition
        ? 'Your original meals were kept. Some new meals could not be removed after the interrupted save; review the selected dates before trying again.'
        : 'Your original meals were kept, and the incomplete new week was removed.');
      refreshWidget();
    } else if (replacementStarted) {
      // All new meals were added before the first old entry was removed. Retain
      // that complete week if a later delete fails; never erase it as rollback.
      result.totalFilled = created.length;
      result.aiGenerated = created.filter(entry => entry.placeholder).length;
      result.fromLibrary = result.totalFilled - result.aiGenerated;
      result.errors.push('The new week was saved, but replacing the previous meals stopped partway through. Some old meals may still appear; review the selected dates before trying again.');
      refreshWidget();
    } else if (uncertainAddition) {
      result.errors.push('Your original meals were kept. The save response was incomplete, so check the selected dates for an added meal before trying again.');
      refreshWidget();
    }
  }

  return result;
}
