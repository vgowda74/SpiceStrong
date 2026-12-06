import { LIGHT_SCREEN_BACKGROUND } from '@/src/theme/screenBackground';
import { HeaderFrame } from '@/components/HeaderFrame';
import { BackButton } from '@/components/BackButton';
import { DailyNutritionGoals } from '@/components/DailyNutritionGoals';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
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
    background: light ? LIGHT_SCREEN_BACKGROUND : '#100E0C',
    card: light ? '#FFFFFF' : '#1A1714',
    text: light ? '#172334' : '#F8F1E8',
    muted: light ? '#46566B' : '#D8C8B8',
    accent: light ? '#1664D9' : '#E8A87C',
    border: light ? '#D7E0EC' : '#584335',
    blueFill: light ? '#1664D9' : '#A94724', blueInk: light ? '#172334' : '#F8F1E8',
    blueSoft: light ? '#F1F4F8' : '#211D19', blueBorder: light ? '#D7E0EC' : '#493C32',
    tealFill: light ? '#526273' : '#6C5848', tealInk: light ? '#172334' : '#F8F1E8',
    tealSoft: light ? '#F1F4F8' : '#211D19', tealBorder: light ? '#D7E0EC' : '#493C32',
    purpleInk: light ? '#172334' : '#F8F1E8', purpleSoft: light ? '#F1F4F8' : '#211D19',
    copperInk: light ? '#172334' : '#F8F1E8', copperSoft: light ? '#F1F4F8' : '#211D19',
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
      await updateOnboardingDraft({ mealPlan: undefined, nutritionOnboardingComplete: true }, draftId);
      router.replace('/auth/workout-plan');
    } catch { setStatus('error'); }
  };
  const reviewTargets = async () => {
    try {
      if (!draftId) return;
      await updateOnboardingDraft({ workoutOnboardingStep: 2 }, draftId);
      router.replace('/auth/fitness-profile');
    } catch { setStatus('error'); }
  };
  return <View style={[s.screen, { backgroundColor: c.background, paddingTop: insets.top }]}>
    <HeaderFrame style={s.header}>
      <BackButton accessibilityRole="button" accessibilityLabel="Review fitness goals" onPress={() => void reviewTargets()} style={s.back} />
      <Text style={[s.headerTitle, { color: c.text }]}>Your meal plan</Text>
    </HeaderFrame>
    <ScrollView contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 24 }]}>
      <View style={s.introLabel}>
        <View style={[s.icon, { backgroundColor: c.blueSoft }]}><Ionicons name="restaurant-outline" size={34} color={c.blueInk} /></View>
        <Text accessibilityRole="header" style={[s.eyebrow, { color: c.blueInk }]}>NUTRITION, YOUR WAY</Text>
      </View>
      <Text style={[s.body, { color: c.muted }]}>Plan your meals for the next 7 days.</Text>
      <View style={[s.targets, { backgroundColor: c.card, borderColor: c.blueBorder }]}>
        <View style={s.targetHeader}>
          <View style={[s.targetIcon, { backgroundColor: c.copperSoft }]}><Ionicons name="locate-outline" size={21} color={c.copperInk} /></View>
          <Text style={[s.targetLabel, { color: c.text }]}>Your daily goals</Text>
        </View>
        {status === 'loading' ? <ActivityIndicator accessibilityLabel="Loading saved daily goals" color={c.accent} />
          : targets ? <DailyNutritionGoals targets={targets} text={c.text} muted={c.muted} track={c.blueSoft} /> : <>
            <Text style={[s.body, { color: c.muted }]}>{status === 'error' ? 'Could not load your daily goals.' : 'Save your daily goals before planning meals.'}</Text>
            <TouchableOpacity accessibilityRole="button" onPress={status === 'error' ? () => setRetry(value => value + 1) : reviewTargets} style={s.secondary}>
              <Text style={[s.buttonText, { color: c.accent }]}>{status === 'error' ? 'Try again' : 'Review my goals'}</Text>
            </TouchableOpacity>
          </>}
      </View>
      <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: status !== 'ready' }} disabled={status !== 'ready'}
        onPress={() => router.push('/auth/meal-plan')}
        style={[s.button, s.mealChoice, { backgroundColor: c.blueSoft, borderColor: c.blueBorder, opacity: status === 'ready' ? 1 : 0.5 }]}>
        <Image source={require('@/assets/images/home-hub/optimized/vegetarian-meal-prep.jpg')} style={s.mealPhoto} resizeMode="cover" accessible={false} />
        <View style={s.choiceCopy}>
          <Text style={[s.buttonText, { color: c.blueInk }]}>Plan my week</Text>
          <Text style={[s.choiceNote, { color: c.muted }]}>Preview meals around your goals</Text>
        </View>
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" onPress={() => void continueToWorkouts()} style={[s.button, s.mealChoice, { backgroundColor: c.tealSoft, borderColor: c.tealBorder }]}>
        <Image source={require('@/assets/images/home-hub/cal-tracker-screen.png')} style={s.mealPhoto} resizeMode="cover" accessible={false} />
        <View style={s.choiceCopy}>
          <Text style={[s.buttonText, { color: c.tealInk }]}>I'll log meals as I go</Text>
          <Text style={[s.choiceNote, { color: c.muted }]}>Keep your targets for Cal Tracker</Text>
        </View>
      </TouchableOpacity>
    </ScrollView>
  </View>;
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, minHeight: 58 },
  back: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { fontFamily: Typography.fontFamily, fontSize: 20, fontWeight: '700', flex: 1 },
  content: { paddingHorizontal: 24, paddingTop: 18, gap: 14, width: '100%', maxWidth: 640, alignSelf: 'center' },
  introLabel: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  icon: { width: 48, height: 48, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { flex: 1, fontFamily: Typography.fontFamily, fontSize: 22, lineHeight: 28, fontWeight: '800', letterSpacing: 0.3 },
  title: { fontFamily: Typography.fontFamily, fontSize: 26, lineHeight: 32, fontWeight: '700' },
  body: { fontFamily: Typography.fontFamily, fontSize: 16, lineHeight: 23 },
  targets: { borderWidth: 1, borderRadius: 6, padding: 16, gap: 8 },
  targetHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  targetIcon: { width: 38, height: 38, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  targetLabel: { fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '700' },
  macroRow: { flexDirection: 'row', gap: 4, marginTop: 4 },
  macroBadge: { flex: 1, minWidth: 0, alignItems: 'center', paddingVertical: 4, gap: 5 },
  goalRing: { width: 52, height: 52, borderRadius: 26, borderWidth: 5, alignItems: 'center', justifyContent: 'center' },
  macroValue: { fontFamily: Typography.fontFamily, fontSize: 22, lineHeight: 28, fontWeight: '800', fontVariant: ['tabular-nums'] },
  macroLabel: { fontFamily: Typography.fontFamily, fontSize: 11, lineHeight: 16, fontWeight: '600' },
  mealChoice: { minHeight: 104 },
  mealPhoto: { width: 80, height: 80, borderRadius: 6 },
  button: { flexDirection: 'row', minHeight: 76, borderWidth: 1, borderRadius: 6, paddingHorizontal: 15, paddingVertical: 12, gap: 12, alignItems: 'center' },
  buttonText: { fontFamily: Typography.fontFamily, fontSize: 16, lineHeight: 22, fontWeight: '700' },
  choiceIcon: { width: 46, height: 46, borderRadius: 6, justifyContent: 'center', alignItems: 'center' },
  choiceCopy: { flex: 1, minWidth: 0, gap: 4 },
  choiceNote: { fontFamily: Typography.fontFamily, fontSize: 12, lineHeight: 18 },
  secondary: { minHeight: 44, justifyContent: 'center' },
  note: { fontFamily: Typography.fontFamily, fontSize: 15, lineHeight: 23 },
});
