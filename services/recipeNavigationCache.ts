import type { SavedRecipe } from '@/src/store/recipes';

// A short-lived handoff of recipes already loaded by the signed-in account.
// Private recipes are never persisted here or shared between account IDs.
const recent = new Map<string, { recipe: SavedRecipe; savedAt: number }>();
const MAX_RECIPES = 20;
const MAX_AGE_MS = 5 * 60 * 1000;
let generation = 0;
const listeners = new Set<() => void>();

export function rememberRecipeForNavigation(owner: string | undefined, recipe: SavedRecipe, expectedGeneration: number): void {
  if (!owner || expectedGeneration !== generation) return;
  const key = `${owner}:${recipe.id}`;
  recent.delete(key);
  recent.set(key, { recipe, savedAt: Date.now() });
  if (recent.size > MAX_RECIPES) recent.delete(recent.keys().next().value!);
}

export function getRecipeForNavigation(owner: string | undefined, recipeId: string): SavedRecipe | null {
  if (!owner) return null;
  const key = `${owner}:${recipeId}`;
  const entry = recent.get(key);
  if (!entry) return null;
  if (Date.now() - entry.savedAt > MAX_AGE_MS) { recent.delete(key); return null; }
  return entry.recipe;
}

export function getRecipeNavigationGeneration(): number { return generation; }
export function subscribeRecipeNavigation(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function clearRecipeNavigationCache(): void {
  recent.clear();
  generation += 1;
  listeners.forEach(listener => listener());
}
