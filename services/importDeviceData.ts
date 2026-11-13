import AsyncStorage from '@react-native-async-storage/async-storage';
import { File } from 'expo-file-system';
import { Alert } from 'react-native';
import { accountId, assertAccount, saveRecords, type AccountRecord } from './accountData';
import { mealPhotos, recipePhotos, recipeImageSet } from './accountFoodImages';
import type { MealPlanEntry } from './mealPlanService';
import type { SavedRecipe } from '../src/store/recipes';
import type { BodyStatsEntry } from './fitnessProfileService';

const ownerKey = 'account_import_owner_v1';
const doneKey = 'account_import_finished_v1';
const preferences = new Set(['spicestrong_diet_preference', 'spicestrong_dietary_restrictions',
  'spicestrong_favourites', 'spicestrong_ratings', 'spicestrong_cook_counts', 'spicestrong_inventory_v2',
  'spicestrong_pantry', 'spicestrong_grocery_shopping_list', 'globalShoppingList', 'spicestrong_theme', 'spicestrong_meal_reminders', 'spicestrong_live_activity_enabled', 'spicestrong_fridge_scan', 'spicestrong_total_ai_count', 'spicestrong_deleted_recipes']);
const importable = (key: string) => preferences.has(key) || [
  'spicestrong_recipes', 'spicestrong_fitness_profile', 'spicestrong_body_stats_history',
  'spicestrong_water_goal_ml', 'spicestrong_tracker_free_days',
].includes(key) || /^spicestrong_(mealplan_|water_ml_)\d{4}-\d{2}-\d{2}$/.test(key);

// The OS may already have evicted a legacy camera file. Preserve its associated nutrition.
function availableFoodPhotos<T>(value: T): T {
  return JSON.parse(JSON.stringify(value, (_key, part) => {
    if (typeof part === 'string' && part.startsWith('file://')) {
      try { return new File(part.split('?')[0]).exists ? part : ''; } catch { return ''; }
    }
    return part;
  }));
}

export async function offerDeviceImport(owner: string, accountName: string) {
  const prior = await AsyncStorage.multiGet([ownerKey, doneKey]);
  if (prior[1][1] || (prior[0][1] && prior[0][1] !== owner)) return;
  const keys = (await AsyncStorage.getAllKeys()).filter(importable);
  if (!keys.length) return;
  if (!prior[0][1]) {
    await assertAccount(owner);
    const accepted = await new Promise<boolean>(resolve => Alert.alert('Import records from this device?',
      'Older recipes, Cal Tracker entries and preferences on this device have no account attached. Import them into ' + accountName + '?',
      [{ text: 'Skip', style: 'cancel', onPress: () => resolve(false) }, { text: 'Import my records', onPress: () => resolve(true) }],
      { cancelable: false }));
    if (!accepted) return;
    await assertAccount(owner);
    await AsyncStorage.setItem(ownerKey, owner);
  }
  const save = (records: AccountRecord[]) => saveRecords(owner, records, true);
  for (const key of keys) {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) continue;
    if (preferences.has(key)) {
      await save([{ kind: 'preference', id: key, value: raw }]);
    } else if (key === 'spicestrong_recipes') {
      for (const recipe of JSON.parse(raw) as SavedRecipe[]) {
        await save([{ kind: 'recipe', id: recipe.id, value: await recipePhotos(owner, availableFoodPhotos(recipe), true) }]);
        const images = await AsyncStorage.getItem('spicestrong_ai_images_' + recipe.id);
        if (images) await save([{ kind: 'recipe_images', id: recipe.id, value: await recipeImageSet(owner, availableFoodPhotos(JSON.parse(images)), true) }]);
      }
    } else if (key === 'spicestrong_fitness_profile') {
      await save([{ kind: 'profile', id: 'fitness', value: JSON.parse(raw) }]);
    } else if (key === 'spicestrong_body_stats_history') {
      await save((JSON.parse(raw) as BodyStatsEntry[]).map(value => ({ kind: 'measurements', id: value.date, day: value.date, value })));
    } else if (key === 'spicestrong_water_goal_ml') {
      await save([{ kind: 'profile', id: 'water_goal_ml', value: Number(raw) }]);
    } else if (key === 'spicestrong_tracker_free_days') {
      await save((JSON.parse(raw) as string[]).map(day => ({ kind: 'tracker_day', id: day, day, value: true })));
    } else if (key.startsWith('spicestrong_water_ml_')) {
      const day = key.slice(-10);
      await save([{ kind: 'water', id: day, day, value: Number(raw) }]);
    } else {
      const day = key.slice(-10);
      const cache = await AsyncStorage.getItem('spicestrong_tracker_snapshot_' + day);
      const snapshots = new Map<string, Record<string, unknown>>((cache ? JSON.parse(cache).entries ?? [] : []).map(
        (entry: MealPlanEntry) => [entry.id, entry],
      ));
      for (const item of JSON.parse(raw) as (MealPlanEntry & { pendingWrite?: string })[]) {
        const { pendingWrite, ...entry } = item;
        if (pendingWrite === 'remove') continue;
        const [[, override], [, status]] = await AsyncStorage.multiGet([
          'spicestrong_macro_override_' + entry.id, 'spicestrong_meal_consumption_' + entry.id,
        ]);
        const snapshot = snapshots.get(entry.id);
        const fallback = snapshot ? { calories: snapshot.calories, proteinG: snapshot.proteinG, carbsG: snapshot.carbsG,
          fatG: snapshot.fatG, micronutrients: snapshot.micronutrients, photoUri: snapshot.imageUri, photoUris: snapshot.photoUris } : null;
        const nutrition = override ? JSON.parse(override) : fallback;
        await save([{ kind: 'meal', id: entry.id, day, value: entry, nutrition: nutrition ? await mealPhotos(owner, availableFoodPhotos(nutrition), true) : null,
          consumption: status === 'consumed' || status === 'planned' ? status : entry.consumptionStatus ?? 'planned' }]);
      }
    }
  }
  if (await accountId() === owner) await AsyncStorage.setItem(doneKey, owner);
}
