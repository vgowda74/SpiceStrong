import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useAuth } from '@/src/auth/AuthProvider';
import { getRecipeById, type SavedRecipe } from '@/src/store/recipes';
import { getRecipeForNavigation, rememberRecipeForNavigation, getRecipeNavigationGeneration, subscribeRecipeNavigation } from '@/services/recipeNavigationCache';

type RecipeState = {
  key: string;
  recipe: SavedRecipe | null;
  loading: boolean;
  error: string | null;
};

/** Open a selected recipe immediately; bound unresolved deep-link/network loads. */
export function useRecipeLoad(recipeId?: string) {
  const owner = useAuth().session?.user.id;
  const id = recipeId ?? '';
  const generation = useSyncExternalStore(subscribeRecipeNavigation, getRecipeNavigationGeneration, getRecipeNavigationGeneration);
  const key = `${owner ?? ''}:${id}:${generation}`;
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<RecipeState>(() => {
    const recipe = getRecipeForNavigation(owner, id);
    return { key, recipe, loading: !!id && !recipe, error: null };
  });

  useEffect(() => {
    const cached = getRecipeForNavigation(owner, id);
    if (!id || !owner) {
      setState({ key, recipe: null, loading: false, error: 'This recipe could not be opened. Please go back and select it again.' });
      return;
    }
    if (cached) {
      setState({ key, recipe: cached, loading: false, error: null });
      return;
    }

    let active = true;
    setState({ key, recipe: null, loading: true, error: null });
    const timer = setTimeout(() => {
      if (!active) return;
      active = false;
      setState({ key, recipe: null, loading: false, error: 'The recipe is taking too long to load. Check your connection and try again.' });
    }, 12000);

    void getRecipeById(id).then(recipe => {
      if (!active || generation !== getRecipeNavigationGeneration()) return;
      if (recipe) rememberRecipeForNavigation(owner, recipe, generation);
      setState({ key, recipe, loading: false, error: recipe ? null : 'This recipe is unavailable or no longer matches your dietary choices.' });
    }).catch(() => {
      if (active) setState({ key, recipe: null, loading: false, error: 'Could not load this recipe. Please try again.' });
    }).finally(() => {
      if (active) { active = false; clearTimeout(timer); }
    });

    return () => { active = false; clearTimeout(timer); };
  }, [owner, id, key, attempt, generation]);

  const setRecipe = useCallback((recipe: SavedRecipe) => {
    if (!owner || recipe.id !== id || generation !== getRecipeNavigationGeneration()) return;
    rememberRecipeForNavigation(owner, recipe, generation);
    setState({ key, recipe, loading: false, error: null });
  }, [owner, id, key, generation]);
  const retry = useCallback(() => setAttempt(value => value + 1), []);
  const prepareForNavigation = useCallback(() => {
    const selected = state.key === key ? state.recipe : getRecipeForNavigation(owner, id);
    if (selected) rememberRecipeForNavigation(owner, selected, generation);
  }, [owner, id, key, state, generation]);
  const cached = state.key === key ? null : getRecipeForNavigation(owner, id);
  const current = state.key === key ? state : {
    key, recipe: cached, loading: !!id && !cached, error: null,
  };
  return { recipe: current.recipe, loading: current.loading, error: current.error, retry, setRecipe, prepareForNavigation };
}
