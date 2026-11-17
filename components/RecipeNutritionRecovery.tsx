import { Typography } from '@/src/theme/typography';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { type SavedRecipe, getRecipes } from '@/src/store/recipes';
import { useAppTheme } from '@/src/theme/AppTheme';
import { needsRecipeNutrition, nutritionIngredientKey, repairManualRecipeNutrition } from '@/services/manualRecipeNutritionService';

export function RecipeNutritionRecovery({ recipe, onUpdated }: { recipe: SavedRecipe; onUpdated: (recipe: SavedRecipe) => void }) {
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const missing = needsRecipeNutrition(recipe);
  const key = nutritionIngredientKey(recipe);
  useEffect(() => {
    let active = true;
    setBusy(false); setError('');
    if (!missing || recipe.nutritionCalculation?.status === 'unavailable') return;
    void (async () => {
      if (!(await getRecipes()).some(item => item.id === recipe.id) || !active) return;
      setBusy(true);
      try {
        const updated = await repairManualRecipeNutrition(recipe);
        if (active) onUpdated(updated);
      } catch { if (active) setError('Could not save nutrition. Please retry.'); }
      finally { if (active) setBusy(false); }
    })();
    return () => { active = false; };
  }, [recipe.id, key, missing, recipe.nutritionCalculation?.status, onUpdated]);
  if (!missing) return null;
  const calculate = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try { onUpdated(await repairManualRecipeNutrition(recipe)); }
    catch { setError('Could not calculate nutrition. Please try again.'); }
    finally { setBusy(false); }
  };
  return <View style={{ padding: 16, borderRadius: 16, marginVertical: 12, gap: 10, backgroundColor: light ? '#F3F6FA' : '#1D1814' }}>
    <Text style={{ fontFamily: Typography.fontFamily, color: light ? '#172334' : '#F8F1E8', fontWeight: '700' }}>Nutrition per serving</Text>
    <Text accessibilityLiveRegion="polite" style={{ color: light ? '#46566B' : '#D8C8B8', lineHeight: 20 }}>
      {busy ? 'Calculating calories and macros from your ingredients…' : error || recipe.nutritionCalculation?.message || 'Calories and macros have not been calculated yet.'}
    </Text>
    <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => { void calculate(); }} style={{ backgroundColor: light ? '#1664D9' : '#8F3A1F', padding: 14, borderRadius: 12, alignItems: 'center' }}>
      {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={{ fontFamily: Typography.fontFamily, color: '#FFFFFF', fontWeight: '700' }}>Calculate Nutrition</Text>}
    </TouchableOpacity>
  </View>;
}
