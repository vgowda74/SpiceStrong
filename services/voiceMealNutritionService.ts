import type { Micronutrients } from '@/src/utils/micronutrients';

export type VoiceNutritionIngredient = { name: string; quantity: string; brand?: string };
export type VoiceNutritionMatch = {
  foodId: string; description: string; requestedPortion: string; matchedPortion: string; weightG: number;
};
export type VoiceDatabaseNutrition = {
  calories: number; proteinG: number; carbsG: number; fatG: number;
  micronutrients: Micronutrients;
  nutritionMatches: VoiceNutritionMatch[];
};

const APP_ID = process.env.EXPO_PUBLIC_EDAMAM_APP_ID;
const APP_KEY = process.env.EXPO_PUBLIC_EDAMAM_APP_KEY;
const MACROS = { calories: 'ENERC_KCAL', proteinG: 'PROCNT', carbsG: 'CHOCDF', fatG: 'FAT' } as const;
const EXTRAS = { fiberG: 'FIBTG', sugarG: 'SUGAR', sodiumMg: 'NA', saturatedFatG: 'FASAT', cholesterolMg: 'CHOLE', ironMg: 'FE', calciumMg: 'CA' } as const;

const words = (value: string) => value.toLowerCase().replace(/[^a-z0-9.]+/g, ' ').trim().replace(/\s+/g, ' ');
const MEASURES: Record<string, string> = {
  g: 'g', gram: 'g', grams: 'g', kg: 'kg', kilogram: 'kg', kilograms: 'kg', mg: 'mg', milligram: 'mg', milligrams: 'mg',
  oz: 'oz', ounce: 'oz', ounces: 'oz', lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb',
  ml: 'ml', milliliter: 'ml', milliliters: 'ml', millilitre: 'ml', millilitres: 'ml', l: 'l', liter: 'l', liters: 'l', litre: 'l', litres: 'l',
  tsp: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp', tbsp: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp', cup: 'cup', cups: 'cup',
  'fl oz': 'fl oz', 'fluid ounce': 'fl oz', 'fluid ounces': 'fl oz',
  '': 'count', count: 'count', unit: 'count', units: 'count', item: 'count', items: 'count', whole: 'count', each: 'count',
  piece: 'piece', pieces: 'piece', slice: 'slice', slices: 'slice', clove: 'clove', cloves: 'clove',
  small: 'small', medium: 'medium', large: 'large', 'extra large': 'extra large',
};
const GRAMS: Record<string, number> = { g: 1, kg: 1000, mg: 0.001, oz: 28.349523125, lb: 453.59237 };
const canonicalMeasure = (value: string) => {
  const key = words(value).replace(/\./g, '');
  return Object.prototype.hasOwnProperty.call(MEASURES, key) ? MEASURES[key] : undefined;
};
const ingredientLine = (item: VoiceNutritionIngredient) => [item.quantity,
  item.brand && !words(item.name).includes(words(item.brand)) ? item.brand : '', item.name].filter(Boolean).join(' ');

function requestedPortion(quantity: string): { amount: number; measure: string } | null {
  const match = quantity.trim().match(/^(?:(\d+)\s+)?(\d+(?:\.\d+)?|\.\d+)(?:\s*\/\s*(\d+))?\s*([a-zA-Z. ]*)$/);
  if (!match || (match[1] !== undefined && match[3] === undefined)) return null;
  const denominator = match[3] === undefined ? 1 : Number(match[3]);
  const amount = Number(match[1] ?? 0) + Number(match[2]) / denominator;
  const measure = canonicalMeasure(match[4]);
  return denominator > 0 && Number.isFinite(amount) && amount > 0 && measure ? { amount, measure } : null;
}

function matchedFood(requested: VoiceNutritionIngredient, parsed: any): VoiceNutritionMatch | null {
  const portion = requestedPortion(requested.quantity);
  if (!portion || typeof parsed?.foodId !== 'string' || !parsed.foodId || typeof parsed.food !== 'string' || !parsed.food.trim() ||
      typeof parsed.quantity !== 'number' || !Number.isFinite(parsed.quantity) || parsed.quantity <= 0 ||
      typeof parsed.weight !== 'number' || !Number.isFinite(parsed.weight) || parsed.weight <= 0 || typeof parsed.measure !== 'string') return null;
  const measure = canonicalMeasure(parsed.measure);
  if (GRAMS[portion.measure]) {
    const expected = portion.amount * GRAMS[portion.measure];
    if (Math.abs(parsed.weight - expected) > Math.max(0.05, expected * 0.005)) return null;
  } else if (measure !== portion.measure || Math.abs(parsed.quantity - portion.amount) > Math.max(0.0001, portion.amount * 0.0001)) return null;

  const requestedWords = words(requested.name), actualWords = words(parsed.food);
  const has = (text: string, term: string) => (` ${text} `).includes(` ${term} `);
  const cooked = ['cooked', 'boiled', 'steamed', 'baked', 'roasted', 'grilled', 'fried', 'sauteed', 'poached', 'braised', 'stewed'];
  const preparation = ['raw', 'uncooked', 'cooked', 'boiled', 'steamed', 'baked', 'roasted', 'grilled', 'fried', 'sauteed', 'poached', 'braised', 'stewed', 'salted', 'unsalted'];
  for (const term of preparation) {
    if (!has(requestedWords, term)) continue;
    if (term === 'cooked') { if (!cooked.some(value => has(actualWords, value)) || has(actualWords, 'raw') || has(actualWords, 'uncooked')) return null; }
    else if (term === 'raw' || term === 'uncooked') { if ((!has(actualWords, 'raw') && !has(actualWords, 'uncooked')) || cooked.some(value => has(actualWords, value))) return null; }
    else if (term === 'salted') { if ((!has(actualWords, 'salted') && !/with (?:added )?salt/.test(actualWords)) || has(actualWords, 'unsalted') || /(?:without|no) (?:added )?salt/.test(actualWords)) return null; }
    else if (term === 'unsalted') { if (has(actualWords, 'salted') || (!has(actualWords, 'unsalted') && !/(?:without|no) (?:added )?salt/.test(actualWords))) return null; }
    else if (!has(actualWords, term)) return null;
  }
  if (cooked.some(value => has(requestedWords, value)) && (has(actualWords, 'raw') || has(actualWords, 'uncooked'))) return null;
  // Require the identifying food words too: a generic match that omitted a
  // stated brand, variety or preparation is not confirmed database nutrition.
  const token = (value: string) => value.length > 3 && value.endsWith('s') ? value.slice(0, -1) : value;
  const actualTokens = new Set(actualWords.split(' ').map(token));
  const ignored = new Set(['a', 'an', 'the', 'and', 'with', 'of', 'in', ...preparation]);
  if (requestedWords.split(' ').some(value => !ignored.has(value) && !actualTokens.has(token(value)))) return null;
  if (requested.brand && !words(requested.brand).split(' ').every(value => actualTokens.has(token(value)))) return null;
  return { foodId: parsed.foodId, description: parsed.food.trim().slice(0, 300),
    requestedPortion: ingredientLine(requested), matchedPortion: `${parsed.quantity} ${parsed.measure}`, weightG: parsed.weight };
}

/** Missing or unquantified ingredients cannot establish complete database nutrition. */
export function readVoiceNutritionIngredients(value: unknown): VoiceNutritionIngredient[] | undefined {
  if (!Array.isArray(value) || !value.length || value.length > 30) return undefined;
  const ingredients: VoiceNutritionIngredient[] = [];
  for (const item of value) {
    if (!item || typeof item.name !== 'string' || typeof item.quantity !== 'string') return undefined;
    const name = item.name.trim(), quantity = item.quantity.trim();
    const brand = typeof item.brand === 'string' ? item.brand.trim() : undefined;
    if (!name || name.length > 240 || quantity.length > 100 || !requestedPortion(quantity) ||
        (item.brand !== undefined && (typeof item.brand !== 'string' || (brand?.length ?? 0) > 80)) ||
        /[\r\n]/.test(name + quantity + (brand ?? ''))) return undefined;
    ingredients.push({ name, quantity, ...(brand ? { brand } : {}) });
  }
  return ingredients;
}

const amount = (nutrients: any, code: string): number | undefined => {
  const value = nutrients?.[code]?.quantity;
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
};

/** One request represents the entire eaten item. yield=1 does not divide or multiply totals. */
export async function lookupVoiceMealNutrition(
  ingredients: VoiceNutritionIngredient[], signal: AbortSignal, deadlineAt = Date.now() + 30000,
): Promise<VoiceDatabaseNutrition | null> {
  if (!APP_ID || !APP_KEY || signal.aborted || Date.now() >= deadlineAt || !readVoiceNutritionIngredients(ingredients)) return null;
  const requestDeadlineAt = Math.min(deadlineAt, Date.now() + 18000);
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort);
  const timeout = setTimeout(abort, Math.max(1, requestDeadlineAt - Date.now()));
  try {
    const response = await fetch(`https://api.edamam.com/api/nutrition-details?app_id=${encodeURIComponent(APP_ID)}&app_key=${encodeURIComponent(APP_KEY)}`, {
      method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'SpiceStrong logged food', ingr: ingredients.map(ingredientLine), yield: 1 }),
    });
    if (!response.ok || signal.aborted || controller.signal.aborted || Date.now() >= requestDeadlineAt) return null;
    const data = await response.json();
    if (signal.aborted || controller.signal.aborted || Date.now() >= requestDeadlineAt || !Array.isArray(data?.ingredients) || data.ingredients.length !== ingredients.length) return null;
    // Do not accept an HTTP-success response that omitted an ingredient, or a
    // list of alternative matches in place of one resolved ingredient.
    const parsed: any[] = [];
    const nutritionMatches: VoiceNutritionMatch[] = [];
    for (let index = 0; index < data.ingredients.length; index++) {
      const item = data.ingredients[index];
      if (!Array.isArray(item?.parsed) || item.parsed.length !== 1) return null;
      const match = matchedFood(ingredients[index], item.parsed[0]);
      if (!match) return null;
      nutritionMatches.push(match);
      parsed.push(item.parsed[0]);
    }
    // Aggregate totals can conceal missing contributions. Every matched food
    // must supply all four macros before this item is attributed to Edamam.
    if (!parsed.every(item => Object.values(MACROS).every(code => amount(item?.nutrients, code) !== undefined))) return null;
    const totalNutrients = data.totalNutrients;
    const hasTotalMacros = Object.values(MACROS).every(code => amount(totalNutrients, code) !== undefined);
    const readTotal = (code: string): number | undefined => {
      if (hasTotalMacros) return amount(totalNutrients, code);
      const values = parsed.map(item => amount(item?.nutrients, code));
      return values.every((value): value is number => value !== undefined)
        ? values.reduce((sum, value) => sum + value, 0) : undefined;
    };
    const macros = Object.fromEntries(Object.entries(MACROS).map(([key, code]) => [key, readTotal(code)]));
    if (Object.values(macros).some(value => typeof value !== 'number' || !Number.isFinite(value) || value < 0)) return null;
    const micronutrients: Micronutrients = {};
    for (const [key, code] of Object.entries(EXTRAS) as [keyof Micronutrients, string][]) {
      // An aggregate tag alone can hide missing ingredient contributions.
      const contributions = parsed.map(item => amount(item?.nutrients, code));
      if (!contributions.every((value): value is number => value !== undefined)) continue;
      const value = amount(totalNutrients, code) ?? contributions.reduce((sum, contribution) => sum + contribution, 0);
      if (Number.isFinite(value)) micronutrients[key] = Math.round(value * 10) / 10;
    }
    return {
      calories: Math.round(macros.calories!), proteinG: Math.round(macros.proteinG! * 10) / 10,
      carbsG: Math.round(macros.carbsG! * 10) / 10, fatG: Math.round(macros.fatG! * 10) / 10,
      micronutrients, nutritionMatches,
    };
  } catch {
    // Credentials, unsupported foods, quota errors, network failure and timeout
    // all retain the original, explicitly attributed AI estimate.
    return null;
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
  }
}
