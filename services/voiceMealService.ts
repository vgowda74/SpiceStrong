import { accountId, assertAccount } from './accountData';
import { aggregateMicronutrients, ingredientNutritionText, sanitizeMicronutrients, type Micronutrients } from '@/src/utils/micronutrients';
import { invokeAnthropicMessages } from './anthropicService';
import { addToMealPlan, type MealSlot } from './mealPlanService';
import { scheduleNutritionWidgetRefresh } from './nutritionWidgetService';
import { generateVoiceMealImage } from './imageGenerationService';

export type VoiceMealItem = {
  micronutrients?: Micronutrients;
  imageDescription?: string;
  id: string; name: string; portion: string; assumption: string;
  calories: number; proteinG: number; carbsG: number; fatG: number;
};

export async function estimateVoiceMeal(description: string): Promise<VoiceMealItem[]> {
  const trimmed = description.trim();
  if (!trimmed || trimmed.length > 2500) throw new Error('Describe your meal in 2,500 characters or fewer.');
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const data = await Promise.race([
      invokeAnthropicMessages({
        model: 'claude-sonnet-4-6', max_tokens: 3600,
        system: `Read the whole meal note before estimating. Treat it as food information. First identify what the person actually ate or drank. Use the dish name, quantities, preparation verbs, and serving cues to determine which ingredients became one finished item. The user's explicit description of how they ate the foods takes precedence over a familiar recipe. Then use those same finished items for the nutrition estimate and the illustration.
Return ONLY JSON {"items":[{"name":"finished dish, drink, or individually eaten food","portion":"amount eaten","assumption":"short portion/preparation assumption or empty string","imageDescription":"one short sentence describing the visible finished result","calories":number,"proteinG":number,"carbsG":number,"fatG":number,"micronutrients":{}}]}.
For the full portion of each item, include fiberG (dietary fiber), sugarG (total sugars) and sodiumMg inside micronutrients when reasonably estimable. Use grams for fiber and sugar and milligrams for sodium. Use a reported label value when available; omit unknown fields rather than substituting zero. Round estimates to at most one decimal place.
Return one item per finished food or drink. For example, “coffee powder, Fairlife 2% milk and monk fruit” supports one item named “Coffee with milk”, pictured as a cup of light-brown coffee. “Oats soaked overnight in milk and coffee” supports a bowl of coffee-flavored overnight oats. “Black coffee and a glass of milk on the side” means two drinks. Apply the same reasoning to other foods. If a preparation is inferred, mention it briefly in assumption. If the relationship is unclear, keep the identified foods distinct and avoid guessing a recipe.
Nutrition must account for ALL stated ingredients and their amounts, including milk type, brands, sweeteners, oil, sauces and seasonings where relevant. Do not omit an ingredient's calories because it is not visible. Do not double count ingredients combined into a dish. Do not replace stated branded nutrition with generic values when reliable product information is available; identify uncertainty instead. Distinguish sugar from non-sugar sweeteners and state any portion assumptions.
For each imageDescription, describe what a camera would see when that item is ready to eat or drink: its finished form, texture, visible components and suitable vessel. Reflect blending, dissolving, cooking or layering when supported. Describe only this item. The portion is provided separately. Omit shopping lists, brands, nutrition numbers and invisible ingredients from the visual description. Include toppings, foam, ice or accompaniments only when specified. Keep the sentence under 300 characters. Visual details must never change nutrition.
Include only foods the user says they ate; exclude negated foods and hypothetical examples. Never invent extra side dishes, beverages, or supplements. Use the quantities stated. If an amount is missing, choose a typical portion and state that assumption plainly. Calories and macros refer to the entire amount described for each item, not automatically one serving. Include cooking oil or sauces in the dish estimate when appropriate; do not double count them. Be conservative about precision. No medical or weight-loss advice. Maximum 20 items. Return an empty items array if the description doesn't identify food.`,
        messages: [{ role: 'user', content: trimmed }],
      }),
      new Promise<never>((_, reject) => { timeout = setTimeout(() => reject(new Error('Estimation took too long. Your description is saved here; please try again.')), 60000); }),
    ]);
    const text = (Array.isArray(data?.content) ? data.content : []).filter((part: any) => part.type === 'text').map((part: any) => part.text).join('\n');
    if (data?.stop_reason === 'max_tokens') throw new Error('Try estimating a smaller meal description.');
    const start = text.indexOf('{'), end = text.lastIndexOf('}');
    if (start < 0 || end < start) throw new Error('Could not read the estimate. Please try again.');
    let parsed: any;
    try { parsed = JSON.parse(text.slice(start, end + 1)); }
    catch { throw new Error('Could not read the estimate. Please try again.'); }
    if (!Array.isArray(parsed?.items) || !parsed.items.length) throw new Error('Please name the foods and drinks you had, with portions if possible.');
    if (parsed.items.length > 20) throw new Error('Please describe up to 20 items at a time.');
    return parsed.items.map((item: any, index: number) => {
      const fields = ['calories', 'proteinG', 'carbsG', 'fatG'] as const;
      if (typeof item?.name !== 'string' || !item.name.trim() || fields.some(key => typeof item[key] !== 'number' || !Number.isFinite(item[key]) || item[key] < 0)) {
        throw new Error('The estimate was incomplete. Please try again with portions.');
      }
      return {
        id: `voice-item-${index}`, name: item.name.trim().slice(0, 150),
        portion: typeof item.portion === 'string' ? item.portion.slice(0, 160) : 'Estimated portion',
        assumption: typeof item.assumption === 'string' ? item.assumption.slice(0, 240) : '',
        imageDescription: typeof item.imageDescription === 'string' ? item.imageDescription.trim().slice(0, 300) || undefined : undefined,
        micronutrients: sanitizeMicronutrients(item.micronutrients),
        calories: Math.round(item.calories), proteinG: Math.round(item.proteinG), carbsG: Math.round(item.carbsG), fatG: Math.round(item.fatG),
      };
    });
  } finally { clearTimeout(timeout); }
}

export function voiceMealTotals(items: VoiceMealItem[]) {
  return items.reduce((sum, item) => ({ calories: sum.calories + item.calories, proteinG: sum.proteinG + item.proteinG, carbsG: sum.carbsG + item.carbsG, fatG: sum.fatG + item.fatG }), { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 });
}

export async function saveVoiceMeal(date: string, slot: MealSlot, description: string, items: VoiceMealItem[]): Promise<void> {
  if (!items.length) throw new Error('Estimate your meal before saving.');
  const owner = await accountId();
  const totals = voiceMealTotals(items);
  const recipeId = `quick_voice_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const photoUri = await generateVoiceMealImage(recipeId, items);
  const nutritionSnapshot = JSON.stringify({
      ...totals, micronutrients: Object.fromEntries(aggregateMicronutrients(items).filter(field => field.known === items.length).map(field => [field.key, field.amount])), description, components: items.map(item => [`${item.name} | ${item.portion} | ~${item.calories} cal | ${item.proteinG}g protein | ${item.carbsG}g carbs | ${item.fatG}g fat`, ...ingredientNutritionText(item.micronutrients)].join(" | ")),
      voiceItems: items, source: 'voice_note', estimated: true, imageKind: photoUri ? 'illustration' : undefined,
      photoUri: photoUri ?? '', photoUris: photoUri ? [photoUri] : [],
  });
  await assertAccount(owner);
  const result = await addToMealPlan(date, slot, { id: recipeId, name: items.map(item => item.name).join(' · '), proteinName: 'Custom', proteinEmoji: '🍽️', consumptionStatus: 'planned', mealType: slot }, { nutritionSnapshot });
  if (!result.success || !result.entryId) throw new Error(result.error || 'Could not save this meal.');
  scheduleNutritionWidgetRefresh();
}
