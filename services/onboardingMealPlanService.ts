import { BUILTIN_RECIPES } from '@/src/data/builtInRecipes';
import { getCompletionStats, type SavedRecipe } from '@/src/store/recipes';
import type { DietPreference } from '@/src/utils/dietPreference';
import type { AutoPlanPreferences } from './autoMealPlanService';
import type { DietaryRestrictions } from './dietaryService';
import { filterMealPlanRecipes, hasKnownMealPlanNutrition, matchesMealPlanDietaryGoals,
  registerMealPlanNutritionFields, resolveMealPlanProteinIds } from './mealPlanPreferencesService';
import type { MealSlot } from './mealPlanService';
import { getOnboardingDraft, onboardingMealInputKey, type OnboardingMealPlan } from './onboardingDraftService';
import { generateOnboardingRecipe } from './onboardingRecipeGenerationService';
import { normalizeOnboardingMealRestrictions } from './onboardingMealPreferencesService';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './supabase';

export interface OnboardingMealPlanResult {
  mealPlan: OnboardingMealPlan | null;
  totalFilled: number;
  fromLibrary: number;
  aiGenerated: number;
  errors: string[];
}

const SPLIT: Record<MealSlot, number> = { breakfast: 0.25, lunch: 0.3, dinner: 0.3, lunch_dinner: 0.3, snack_dessert: 0.15, others: 0.15 };
const TIME_RANGES = { under15: [0, 14], '15to30': [15, 30], '30to60': [31, 60], '60plus': [61, Infinity] } as const;
const normalize = (value: string | undefined) => (value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const text = (value: unknown) => typeof value === 'string' ? value : '';
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
const publicKnownMicros = new WeakMap<SavedRecipe, Set<string>>();
const microValues = (value: unknown) => Object.fromEntries(['fiberG', 'sugarG', 'sodiumMg']
  .flatMap(key => number(object(value)[key]) !== undefined ? [[key, number(object(value)[key])!]] : []));

function macros(value: unknown) {
  const item = object(value);
  const values = { calories: number(item.calories), proteinG: number(item.proteinG), carbsG: number(item.carbsG), fatG: number(item.fatG) };
  if (!values.calories || values.proteinG === undefined || values.carbsG === undefined || values.fatG === undefined) return null;
  return { calories: values.calories, proteinG: values.proteinG, carbsG: values.carbsG, fatG: values.fatG };
}

function publicRecipe(value: unknown): SavedRecipe | null {
  const row = object(value);
  if (!text(row.id) || !text(row.name) || row.status === 'building') return null;
  const rawIngredients = object(row.ingredients);
  const ingredientList = (value: unknown) => Array.isArray(value) ? value.map(object)
    .filter(item => text(item.name)).map(item => ({ name: text(item.name), quantity: text(item.quantity) })) : [];
  const ingredients = { '2-3 servings': ingredientList(rawIngredients['2-3 servings']), '4-6 servings': ingredientList(rawIngredients['4-6 servings']) };
  const steps = Array.isArray(row.steps) ? row.steps.map(object).filter(item => text(item.description))
    .map(item => ({ title: text(item.title), description: text(item.description) })) : [];
  if (!ingredients['2-3 servings'].length || !steps.length) return null;
  const n = object(row.nutrition);
  const nutrition = macros(n);
  const aiRaw = object(row.ai_nutrition);
  const aiMacros = macros(aiRaw);
  const ai = aiMacros && ['fiberG', 'sugarG', 'sodiumMg'].every(key => number(aiRaw[key]) !== undefined)
    ? { ...aiMacros, fiberG: number(aiRaw.fiberG)!, sugarG: number(aiRaw.sugarG)!, sodiumMg: number(aiRaw.sodiumMg)! } : null;
  const manual = macros(rawIngredients._manualNutritionPerServing);
  const pipeline = macros({ calories: row.calories, proteinG: row.protein_g, carbsG: row.carbs_g, fatG: row.fat_g });
  const prep = object(rawIngredients._mealPrep);
  const prepNutrition = macros(prep.nutritionEstimate);
  if (!nutrition && !ai && !manual && !pipeline && !prepNutrition) return null;
  const basis = object(rawIngredients._servingBasis);
  const images = Array.isArray(row.recipe_images) ? row.recipe_images.map(object) : [];
  const hero = images.find(image => image.image_type === 'hero' && /^https:\/\//i.test(text(image.storage_url)));
  const mealType = row.meal_type === 'breakfast' || row.meal_type === 'lunch_dinner' || row.meal_type === 'snack_dessert' ? row.meal_type : undefined;
  const recipe: SavedRecipe & { nutrition?: Record<string, number> } = {
    id: text(row.id), name: text(row.name), proteinId: text(row.protein_id), proteinName: text(row.protein_name), proteinEmoji: text(row.protein_emoji),
    description: text(row.description), chefTip: text(row.chef_tip), ingredients, steps, mealType,
    createdAt: Number.isFinite(Date.parse(text(row.created_at))) ? Date.parse(text(row.created_at)) : 0,
    source: 'curated', status: 'ready', cuisine: text(row.cuisine), cuisineType: text(row.cuisine_type),
    timeMinutes: number(row.time_minutes), cookTimeBucket: text(row.cook_time_bucket), sourceImageUrl: hero ? text(hero.storage_url) : undefined,
  };
  if (nutrition) recipe.nutrition = { ...nutrition, ...Object.fromEntries(['fiberG', 'sugarG', 'sodiumMg'].flatMap(key => number(n[key]) !== undefined ? [[key, number(n[key])!]] : [])) };
  if (ai) recipe.aiNutrition = ai;
  if (manual) recipe.manualNutritionPerServing = { ...manual, ...microValues(rawIngredients._manualNutritionPerServing) };
  if (pipeline) { recipe.pipelineCalories = pipeline.calories; recipe.pipelineProteinG = pipeline.proteinG; recipe.pipelineCarbsG = pipeline.carbsG; recipe.pipelineFatG = pipeline.fatG; }
  if (number(basis.ingredients) && number(basis.nutrition)) recipe.servingBasis = { ingredients: number(basis.ingredients)!, nutrition: number(basis.nutrition)! };
  if (prep.portions === 5 && prepNutrition) recipe.mealPrep = { portions: 5, coldServing: prep.coldServing === true, storage: text(prep.storage), reheating: text(prep.reheating), nutritionEstimate: { ...prepNutrition, ...microValues(prep.nutritionEstimate) } };
  if (object(rawIngredients._nutritionCalculation).status === 'unavailable') return null;
  const nutrientSource = manual ? rawIngredients._manualNutritionPerServing
    : recipe.mealPrep && !pipeline ? prep.nutritionEstimate : nutrition ? n : ai ? aiRaw : undefined;
  publicKnownMicros.set(recipe, new Set(Object.keys(microValues(nutrientSource))));
  registerMealPlanNutritionFields(recipe, ['calories', 'proteinG', 'carbsG', 'fatG', ...publicKnownMicros.get(recipe)!]);
  return recipe;
}

// Public curated rows only. The anonymous request never reads account recipes,
// creates recipe placeholders, generates images, or writes a meal schedule.
async function publicLibrary(): Promise<SavedRecipe[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const query = 'select=*,recipe_images(image_type,storage_url)&source=eq.curated&is_active=eq.true&order=id.asc&limit=400';
    const response = await fetch(`${SUPABASE_URL}/rest/v1/recipes?${query}`, {
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` }, signal: controller.signal,
    });
    if (!response.ok) return [];
    const rows: unknown = await response.json();
    return Array.isArray(rows) ? rows.map(publicRecipe).filter((recipe): recipe is SavedRecipe => recipe !== null) : [];
  } catch { return []; }
  finally { clearTimeout(timeout); }
}

function recipeMealType(slot: MealSlot) {
  return slot === 'lunch' || slot === 'dinner' ? 'lunch_dinner' : slot === 'others' ? 'snack_dessert' : slot;
}

function matchesSlot(recipe: SavedRecipe, slot: MealSlot) {
  return recipe.mealType === recipeMealType(slot);
}

function matchesDietaryGoals(recipe: SavedRecipe, restrictions: DietaryRestrictions) {
  return matchesMealPlanDietaryGoals(recipe, restrictions, publicKnownMicros.get(recipe));
}

function matchesPreferences(recipe: SavedRecipe, prefs: AutoPlanPreferences, pantryNames: string[]) {
  if (prefs.mealPrepOnly && !recipe.mealPrep) return false;
  if (prefs.cuisineStyle) {
    const selected = normalize(prefs.cuisineStyle);
    const cuisines = [normalize(recipe.cuisine), normalize(recipe.cuisineType)];
    if (!cuisines.some(cuisine => selected === 'indian' ? cuisine.endsWith('indian') : cuisine === selected)) return false;
  }
  if (prefs.cookTimeOption) {
    const [min, max] = TIME_RANGES[prefs.cookTimeOption];
    if (typeof recipe.timeMinutes !== 'number' || recipe.timeMinutes < min || recipe.timeMinutes > max) return false;
  }
  if (prefs.pantryOnly) {
    const ingredients = recipe.ingredients['2-3 servings'];
    const matched = ingredients.filter(ingredient => pantryNames.some(name => normalize(ingredient.name).includes(normalize(name)) || normalize(name).includes(normalize(ingredient.name))));
    if (!ingredients.length || matched.length / ingredients.length < 0.5) return false;
  }
  const stats = getCompletionStats(recipe);
  return hasKnownMealPlanNutrition(recipe) && stats.calories > 0
    && [stats.calories, stats.proteinG, stats.carbsG, stats.fatG].every(value => Number.isFinite(value) && value >= 0);
}

function score(recipe: SavedRecipe, slot: MealSlot, prefs: AutoPlanPreferences) {
  const n = getCompletionStats(recipe);
  const split = SPLIT[slot] / prefs.slots.reduce((total, selected) => total + SPLIT[selected], 0);
  const proximity = (actual: number, target: number) => Math.max(0, 1 - Math.abs(actual - target) / Math.max(target, 1));
  return proximity(n.calories, prefs.dailyCalories * split) * 0.22
    + proximity(n.proteinG, prefs.dailyProteinG * split) * 0.31
    + proximity(n.carbsG, prefs.dailyCarbsG * split) * 0.13
    + proximity(n.fatG, prefs.dailyFatG * split) * 0.09;
}

/** Build a local preview from library recipes, generating complete recipes for missing meal types. */
export async function generateOnboardingMealPlan(prefs: AutoPlanPreferences, onProgress?: (message: string) => void): Promise<OnboardingMealPlanResult> {
  const empty = (message: string): OnboardingMealPlanResult => ({ mealPlan: null, totalFilled: 0, fromLibrary: 0, aiGenerated: 0, errors: [message] });
  if (!prefs.slots.length) return empty('Choose at least one meal to preview.');
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(prefs.startDate);
  const start = date ? new Date(Number(date[1]), Number(date[2]) - 1, Number(date[3]), 12) : null;
  if (!start || !date || !Number.isFinite(start.getTime()) || start.getFullYear() !== Number(date[1]) || start.getMonth() !== Number(date[2]) - 1 || start.getDate() !== Number(date[3])) return empty('Choose a valid start date.');
  onProgress?.('Finding recipes for your preview…');
  const draft = await getOnboardingDraft();
  if (!draft?.profile) return empty('Complete your daily targets before previewing meals.');
  const inputKey = onboardingMealInputKey(draft);
  const assertDraftUnchanged = async () => {
    const latest = await getOnboardingDraft();
    if (!latest || latest.id !== draft.id || onboardingMealInputKey(latest) !== inputKey) {
      throw new Error('Your meal preferences changed while the preview was being prepared. Please build it again with your current choices.');
    }
  };
  // Pre-signup preferences are optional and local. Old saved draft values must
  // not silently restrict the demo after the user chooses Skip.
  const localPreferencesEnabled = draft.onboardingDietaryPreferencesEnabled === true;
  const preference: DietPreference = localPreferencesEnabled ? draft.dietPreference ?? 'nonveg' : 'nonveg';
  const restrictions = normalizeOnboardingMealRestrictions(localPreferencesEnabled
    ? draft.dietaryRestrictions ?? { dietaryTags: [], allergenTags: [] } : { dietaryTags: [], allergenTags: [] });
  let proteinIds: string[];
  try { proteinIds = resolveMealPlanProteinIds(prefs.proteinIds, preference, restrictions); }
  catch (error) { return empty(error instanceof Error ? error.message : 'Review your protein choices and try again.'); }
  const pantryNames = (draft.pantryNames ?? []).filter(name => name.trim());
  if (prefs.pantryOnly && !pantryNames.length) return empty('Add pantry ingredients before using the pantry-only filter, or turn that filter off.');
  const recipes = new Map(BUILTIN_RECIPES.map(recipe => [recipe.id, recipe as SavedRecipe]));
  for (const recipe of await publicLibrary()) if (!recipes.has(recipe.id)) recipes.set(recipe.id, recipe);
  const acceptsRecipe = (recipe: SavedRecipe) => recipe.status !== 'building' && recipe.steps.length > 0
    && filterMealPlanRecipes([recipe], preference, restrictions, proteinIds).length === 1
    && matchesPreferences(recipe, prefs, pantryNames) && matchesDietaryGoals(recipe, restrictions);
  const eligible = [...recipes.values()].filter(acceptsRecipe);
  const pools = prefs.slots.map(slot => eligible.filter(recipe => matchesSlot(recipe, slot)).sort((a, b) => score(b, slot, prefs) - score(a, slot, prefs)));
  const generatedIds = new Set<string>();
  // Lunch and dinner share a recipe type, so one fallback serves both pools.
  const missing = [...new Set(prefs.slots.filter((_slot, index) => !pools[index].length).map(recipeMealType))];
  const labels = { breakfast: 'breakfast', lunch_dinner: 'lunch and dinner', snack_dessert: 'snack' };
  const cacheKey = JSON.stringify([draft.id, inputKey, prefs, proteinIds]);
  try {
    for (const mealType of missing) {
      await assertDraftUnchanged();
      onProgress?.(`Creating a ${labels[mealType]} recipe for your food preferences…`);
      const recipe = await generateOnboardingRecipe({ cacheKey, mealType, prefs, proteinIds, preference, restrictions, pantryNames,
        beforeRequest: assertDraftUnchanged },
        candidate => candidate.mealType === mealType && acceptsRecipe(candidate));
      await assertDraftUnchanged();
      generatedIds.add(recipe.id);
      prefs.slots.forEach((slot, index) => {
        if (!pools[index].length && recipeMealType(slot) === mealType) pools[index] = [recipe];
      });
    }
  } catch (error) {
    return empty(error instanceof Error ? error.message : 'Your recipes could not be prepared right now. Please try again.');
  }
  const plan: OnboardingMealPlan = { startDate: prefs.startDate, days: [] };
  for (let offset = 0; offset < 7; offset++) {
    const day = new Date(start); day.setDate(start.getDate() + offset);
    const dayKey = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
    onProgress?.(`Matching meals for ${day.toLocaleDateString(undefined, { weekday: 'long' })}…`);
    const used = new Set<string>();
    const meals = prefs.slots.map((slot, index) => {
      const pool = pools[index];
      const available = pool.filter(recipe => !used.has(recipe.id));
      const choices = available.length ? available : pool;
      const recipe = choices[prefs.samePlanEveryDay ? 0 : offset % Math.min(choices.length, 7)];
      used.add(recipe.id);
      return { slot, recipe, servingCount: prefs.servingCount };
    });
    plan.days.push({ date: dayKey, meals });
  }
  const totalFilled = plan.days.reduce((count, day) => count + day.meals.length, 0);
  try { await assertDraftUnchanged(); }
  catch (error) { return empty(error instanceof Error ? error.message : 'Please rebuild the preview with your current food choices.'); }
  const aiGenerated = plan.days.reduce((count, day) => count + day.meals.filter(meal => generatedIds.has(meal.recipe.id)).length, 0);
  return { mealPlan: plan, totalFilled, fromLibrary: totalFilled - aiGenerated, aiGenerated, errors: [] };
}
