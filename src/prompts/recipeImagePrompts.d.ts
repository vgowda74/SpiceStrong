type ImageIngredient = string | { name?: string; ingredient_name?: string; quantity?: string };
type ImageStep = { title?: string; description?: string; imagePrompt?: string; ingredientsUsed?: string; ingredients_used?: string };
export function buildRecipeHeroPrompt(name: string, ingredients: ImageIngredient[], steps?: ImageStep[]): string;
export function buildRecipeStepPrompt(name: string, steps: ImageStep[], stepIndex: number, ingredients: ImageIngredient[], totalSteps?: number): string;
