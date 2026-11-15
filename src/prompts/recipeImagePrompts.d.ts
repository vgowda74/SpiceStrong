type ImageIngredient = string | { name?: string; ingredient_name?: string; quantity?: string };
export const COOKING_SEQUENCE_STANDARD: string;
export function withCookingSettingReference(prompt: string): string;
type ImageStep = { title?: string; description?: string; imagePrompt?: string; ingredientsUsed?: string; ingredients_used?: string };
export type CookingScene = { step: number; start: string; change: string; moment: string };
export type CookingVisualPlan = { finishedDish: string; scenes: CookingScene[] };
export function buildRecipeHeroPrompt(name: string, ingredients: ImageIngredient[], steps?: ImageStep[], finishedDish?: string): string;
export function buildRecipeStepPrompt(name: string, steps: ImageStep[], stepIndex: number, ingredients: ImageIngredient[], plan?: CookingVisualPlan): string;
