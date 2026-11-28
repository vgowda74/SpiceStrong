import type { DietaryRestrictions } from './dietaryService';
import { normalizeMealPlanRestrictions } from './mealPlanPreferencesService';

/** Onboarding already plans around the profile's daily protein target. */
export function normalizeOnboardingMealRestrictions(restrictions?: DietaryRestrictions): DietaryRestrictions {
  const normalized = normalizeMealPlanRestrictions(restrictions ?? { dietaryTags: [], allergenTags: [] });
  const withoutProteinGoal = (tags: string[]) => tags.filter(tag => tag.toLowerCase().replace(/[^a-z0-9]/g, '') !== 'highprotein');
  return { dietaryTags: withoutProteinGoal(normalized.dietaryTags), allergenTags: withoutProteinGoal(normalized.allergenTags) };
}
