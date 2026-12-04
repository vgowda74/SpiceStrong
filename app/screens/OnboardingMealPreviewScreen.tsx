import { HeaderFrame } from '@/components/HeaderFrame';
import { BackButton } from '@/components/BackButton';
import { DailyNutritionGoals } from '@/components/DailyNutritionGoals';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getOnboardingDraft, updateOnboardingDraft, type OnboardingMealPlan } from '@/services/onboardingDraftService';
import type { MealSlot } from '@/services/mealPlanService';
import { getCompletionStats } from '@/src/store/recipes';
import { getRecipeCardImage } from '@/src/data/recipeImages';
import { useAppTheme } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';

const SLOT_LABELS: Record<MealSlot, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', lunch_dinner: 'Lunch / Dinner', snack_dessert: 'Snack / Dessert', others: 'Other' };

/** A read-only local preview. Meal cards have no tracker or recipe actions. */
export default function OnboardingMealPreviewScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const palette = light
    ? { background: '#FFFFFF', surface: '#F3F6FA', ink: '#172334', muted: '#58677A', accent: '#1664D9', border: '#DCE4EF' }
    : { background: '#0F0F0F', surface: '#211B17', ink: '#F8F1E8', muted: '#C3B6A9', accent: '#E85D26', border: '#514033' };
  const [plan, setPlan] = useState<OnboardingMealPlan | null>(null);
  const [dayIndex, setDayIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [draftId, setDraftId] = useState<string>();
  const [continuing, setContinuing] = useState(false);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true); setError('');
    void getOnboardingDraft().then(draft => {
      if (!active) return;
      if (!draft?.mealPlan || draft.mealPlan.days.length !== 7) {
        setPlan(null); setError('Build a meal preview to see your next seven days.');
        return;
      }
      setDraftId(draft.id); setPlan(draft.mealPlan); setDayIndex(index => Math.min(index, 6));
    }).catch(() => {
      if (active) { setPlan(null); setError('Your meal preview could not be loaded. Go back and try again.'); }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []));

  const continueToWorkouts = async () => {
    if (continuing || !draftId || !plan) return;
    setContinuing(true);
    try {
      await updateOnboardingDraft({ nutritionOnboardingComplete: true }, draftId);
      router.replace('/auth/workout-plan');
    } catch {
      setError('Could not continue to your workout plan. Please reopen the meal preview and try again.');
    } finally { setContinuing(false); }
  };

  const day = plan?.days[dayIndex];
  const totals = (day?.meals ?? []).reduce((sum, meal) => {
    const n = getCompletionStats(meal.recipe);
    return { calories: sum.calories + n.calories, proteinG: sum.proteinG + n.proteinG, carbsG: sum.carbsG + n.carbsG, fatG: sum.fatG + n.fatG };
  }, { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 });

  return <View style={[styles.screen, { backgroundColor: palette.background, paddingTop: insets.top }]}>
    <HeaderFrame style={[styles.header, { borderBottomColor: palette.border }]}>
      <BackButton accessibilityRole="button" accessibilityLabel="Back to meal preferences" style={styles.headerBack} onPress={() => router.replace('/auth/meal-plan')} />
      <Text style={[styles.title, { color: palette.ink }]}>Your meal plan</Text>
      <View style={styles.headerBack} />
    </HeaderFrame>

    {loading ? <View style={styles.center}><ActivityIndicator color={palette.accent} /><Text style={[styles.note, { color: palette.muted }]}>Loading your preview…</Text></View>
      : error ? <View style={styles.center}><Text style={[styles.note, { color: palette.ink }]}>{error}</Text>
        <TouchableOpacity accessibilityRole="button" style={styles.textButton} onPress={() => router.replace('/auth/meal-plan')}>
          <Text style={[styles.link, { color: palette.accent }]}>Back to meal preferences</Text>
        </TouchableOpacity>
      </View>
      : day && <ScrollView style={styles.content} contentContainerStyle={styles.contentInner}>
        <View style={styles.dayTabs}>
          {Array.from({ length: 7 }, (_, index) => <TouchableOpacity key={index} accessibilityRole="tab"
            accessibilityLabel={`Day ${index + 1}`} accessibilityState={{ selected: dayIndex === index }}
            onPress={() => setDayIndex(index)} style={[styles.dayTab, { backgroundColor: dayIndex === index ? palette.accent : palette.surface,
              borderColor: dayIndex === index ? palette.accent : palette.border }]}>
            <Text style={[styles.dayTabText, { color: dayIndex === index ? '#FFFFFF' : palette.ink }]}>Day {index + 1}</Text>
          </TouchableOpacity>)}
        </View>
        <View style={[styles.dailyMacros, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <DailyNutritionGoals targets={{ calories: Math.round(totals.calories), proteinG: Math.round(totals.proteinG), carbsG: Math.round(totals.carbsG), fatG: Math.round(totals.fatG) }}
            text={palette.ink} muted={palette.muted} track={palette.border} valueLabel="planned daily total" />
          <Text style={[styles.portionNote, { color: palette.muted }]}>Estimated daily total per person</Text>
        </View>
        {day.meals.map((meal, index) => {
          const image = getRecipeCardImage(meal.recipe.id) ?? (meal.recipe.sourceImageUrl ? { uri: meal.recipe.sourceImageUrl } : undefined);
          const nutrition = getCompletionStats(meal.recipe);
          return <View key={`${meal.slot}:${index}`} style={[styles.mealCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            {image ? <Image accessible={false} source={image} style={styles.photo} resizeMode="cover" />
              : <View style={[styles.photo, styles.noPhoto, { backgroundColor: palette.border }]}><Text style={styles.foodIcon}>🍽️</Text></View>}
            <View style={styles.mealCopy}>
              <Text style={[styles.mealSlot, { color: palette.accent }]}>{SLOT_LABELS[meal.slot]}</Text>
              <Text style={[styles.mealName, { color: palette.ink }]}>{meal.recipe.name}</Text>
              <Text style={[styles.mealCalories, { color: palette.ink }]}>{Math.round(nutrition.calories)} cal per serving</Text>
              <Text style={[styles.macros, { color: palette.muted }]}>{Math.round(nutrition.proteinG)}g protein · {Math.round(nutrition.carbsG)}g carbs · {Math.round(nutrition.fatG)}g fat</Text>
            </View>
          </View>;
        })}
      </ScrollView>}

    <View style={[styles.footer, { borderTopColor: palette.border, paddingBottom: Math.max(insets.bottom, 12) + 8 }]}>
      <TouchableOpacity accessibilityRole="button" disabled={loading || continuing || !plan || !!error}
        style={[styles.primaryButton, { backgroundColor: palette.accent, opacity: loading || continuing || !plan || error ? 0.5 : 1 }]} onPress={() => void continueToWorkouts()}>
        <Text style={styles.primaryText}>{continuing ? 'Saving your choice...' : 'Build my workout plan'}</Text>
      </TouchableOpacity>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 }, header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1 },
  headerBack: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }, back: { fontFamily: Typography.fontFamily, fontSize: 28 },
  title: { flex: 1, fontFamily: Typography.fontFamily, fontSize: 23, fontWeight: '700', textAlign: 'center' },
  content: { flex: 1 }, contentInner: { padding: 20, gap: 16, paddingBottom: 28 },
  center: { flex: 1, padding: 28, alignItems: 'center', justifyContent: 'center', gap: 12 },
  note: { fontFamily: Typography.fontFamily, fontSize: Typography.body, lineHeight: 24, textAlign: 'center' },
  textButton: { minHeight: 44, justifyContent: 'center' }, link: { fontFamily: Typography.fontFamily, fontSize: Typography.body, fontWeight: '700', textDecorationLine: 'underline' },
  dayTabs: { flexDirection: 'row', gap: 3, paddingVertical: 3 },
  dayTab: { flex: 1, minWidth: 0, minHeight: 44, paddingHorizontal: 1, paddingVertical: 10, borderRadius: 6, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  dayTabText: { fontFamily: Typography.fontFamily, fontSize: 10, lineHeight: 16, fontWeight: '700' },
  dailyMacros: { padding: 16, borderRadius: 6, borderWidth: 1, gap: 6 }, calories: { fontFamily: Typography.fontFamily, fontSize: 25, fontWeight: '700' },
  macros: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, lineHeight: 20 }, portionNote: { fontFamily: Typography.fontFamily, fontSize: 12, lineHeight: 18 },
  mealCard: { borderRadius: 6, overflow: 'hidden', borderWidth: 1 }, photo: { width: '100%', height: 155 }, noPhoto: { alignItems: 'center', justifyContent: 'center' }, foodIcon: { fontSize: 40 },
  mealCopy: { padding: 16, gap: 8 }, mealSlot: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, fontWeight: '700' }, mealName: { fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, fontWeight: '700', lineHeight: 25 },
  mealCalories: { fontFamily: Typography.fontFamily, fontSize: Typography.body, fontWeight: '600' },
  footer: { borderTopWidth: 1, paddingHorizontal: 20, paddingTop: 12 }, primaryButton: { minHeight: 54, borderRadius: 6, paddingHorizontal: 18, paddingVertical: 14, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontFamily: Typography.fontFamily, fontSize: Typography.body, color: '#FFFFFF', fontWeight: '700', textAlign: 'center' },
});
