import React, { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/src/auth/AuthProvider';
import { useAppTheme } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';
import { calculateMacroTargets, type MacroTargets } from '@/services/fitnessProfileService';
import { getOnboardingDraft, updateOnboardingDraft } from '@/services/onboardingDraftService';

export default function OnboardingMealPlanScreen() {
  const owner = useAuth().session?.user.id;
  return <MealPlanChoice key={owner ?? 'signed-out'} owner={owner} />;
}

function MealPlanChoice({ owner }: { owner: string | undefined }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const c = {
    background: light ? '#FFFFFF' : '#0F0F0F',
    card: light ? '#F0F4FA' : '#231D18',
    text: light ? '#172334' : '#F8F1E8',
    muted: light ? '#46566B' : '#D8C8B8',
    accent: light ? '#1664D9' : '#A94724',
    border: light ? '#D7E0EC' : '#584335',
  };
  const [targets, setTargets] = useState<MacroTargets | null>(null);
  const [draftId, setDraftId] = useState<string>();
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');
  const [retry, setRetry] = useState(0);
  useFocusEffect(useCallback(() => {
    let active = true;
    setStatus('loading');
    setTargets(null);
    void (async () => {
      const draft = await getOnboardingDraft();
      if (draft?.ownerId && draft.ownerId !== owner) throw new Error('Please restart onboarding for this account.');
      const saved = draft?.profile ? calculateMacroTargets(draft.profile) : null;
      if (!active) return;
      setDraftId(draft?.id);
      const valid = saved && Number.isFinite(saved.calories) && saved.calories > 0
        && [saved.proteinG, saved.carbsG, saved.fatG].every(value => Number.isFinite(value) && value >= 0);
      setTargets(valid ? saved : null);
      setStatus(valid ? 'ready' : 'missing');
    })().catch(() => { if (active) setStatus('error'); });
    return () => { active = false; };
  }, [owner, retry]));

  const continueToWorkouts = async () => {
    try {
      if (!draftId) throw new Error('Your preview is unavailable.');
      await updateOnboardingDraft({ mealPlan: undefined }, draftId);
      router.replace('/auth/workout-plan');
    } catch { setStatus('error'); }
  };
  const reviewTargets = () => router.push('/auth/fitness-profile');
  return <View style={[s.screen, { backgroundColor: c.background, paddingTop: insets.top }]}>
    <View style={s.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Review fitness goals" onPress={reviewTargets} style={s.back}>
        <Ionicons name="arrow-back" size={25} color={c.text} />
      </TouchableOpacity>
      <Text style={[s.headerTitle, { color: c.text }]}>Your meal plan</Text>
    </View>
    <ScrollView contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 24 }]}>
      <View style={[s.icon, { backgroundColor: c.card }]}><Ionicons name="restaurant-outline" size={36} color={c.accent} /></View>
      <Text accessibilityRole="header" style={[s.title, { color: c.text }]}>Plan your next 7 days?</Text>
      <Text style={[s.body, { color: c.muted }]}>Build a week of meals around your saved calorie and macro goals.</Text>
      <View style={[s.targets, { backgroundColor: c.card, borderColor: c.border }]}>
        <Text style={[s.targetLabel, { color: c.muted }]}>Your daily goals</Text>
        {status === 'loading' ? <ActivityIndicator accessibilityLabel="Loading saved daily goals" color={c.accent} />
          : targets ? <>
            <Text style={[s.calories, { color: c.text }]}>{targets.calories.toLocaleString()} cal</Text>
            <Text style={[s.body, { color: c.muted }]}>Protein {targets.proteinG}g · Carbs {targets.carbsG}g · Fat {targets.fatG}g</Text>
          </> : <>
            <Text style={[s.body, { color: c.muted }]}>{status === 'error' ? 'Could not load your daily goals.' : 'Save your daily goals before planning meals.'}</Text>
            <TouchableOpacity accessibilityRole="button" onPress={status === 'error' ? () => setRetry(value => value + 1) : reviewTargets} style={s.secondary}>
              <Text style={[s.buttonText, { color: c.accent }]}>{status === 'error' ? 'Try again' : 'Review my goals'}</Text>
            </TouchableOpacity>
          </>}
      </View>
      <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: status !== 'ready' }} disabled={status !== 'ready'}
        onPress={() => router.push('/auth/meal-plan')}
        style={[s.button, { backgroundColor: c.accent, opacity: status === 'ready' ? 1 : 0.5 }]}>
        <Text style={[s.buttonText, { color: '#FFFFFF' }]}>Plan my week</Text>
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" onPress={() => void continueToWorkouts()} style={[s.button, { borderColor: c.border, borderWidth: 1 }]}>
        <Text style={[s.buttonText, { color: c.text }]}>I'll log meals as I go</Text>
      </TouchableOpacity>
      <Text style={[s.note, { color: c.muted }]}>You can plan meals later. Next, let's build your workout plan.</Text>
    </ScrollView>
  </View>;
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, minHeight: 58 },
  back: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { fontFamily: Typography.fontFamily, fontSize: 22, fontWeight: '700', flex: 1 },
  content: { paddingHorizontal: 24, paddingTop: 24, gap: 18, width: '100%', maxWidth: 640, alignSelf: 'center' },
  icon: { width: 72, height: 72, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: Typography.fontFamily, fontSize: 30, lineHeight: 38, fontWeight: '700' },
  body: { fontFamily: Typography.fontFamily, fontSize: 17, lineHeight: 25 },
  targets: { borderWidth: 1, borderRadius: 20, padding: 20, gap: 10 },
  targetLabel: { fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '700' },
  calories: { fontFamily: Typography.fontFamily, fontSize: 30, lineHeight: 38, fontWeight: '700' },
  button: { minHeight: 56, borderRadius: 16, paddingHorizontal: 18, paddingVertical: 14, justifyContent: 'center', alignItems: 'center' },
  buttonText: { fontFamily: Typography.fontFamily, fontSize: 17, lineHeight: 24, fontWeight: '700', textAlign: 'center' },
  secondary: { minHeight: 44, justifyContent: 'center' },
  note: { fontFamily: Typography.fontFamily, fontSize: 15, lineHeight: 23 },
});
