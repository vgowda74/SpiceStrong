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
    background: light ? '#F7F8FB' : '#100E0C',
    card: light ? '#FFFFFF' : '#1A1714',
    text: light ? '#172334' : '#F8F1E8',
    muted: light ? '#46566B' : '#D8C8B8',
    accent: light ? '#164F96' : '#B3D3FF',
    border: light ? '#D7E0EC' : '#584335',
    blueFill: '#1D5AA9', blueInk: light ? '#164F96' : '#B3D3FF',
    blueSoft: light ? '#EDF4FF' : '#1B2A40', blueBorder: light ? '#C8DAF5' : '#3C5676',
    tealFill: '#176F68', tealInk: light ? '#145E58' : '#A3E4D7',
    tealSoft: light ? '#EBF8F4' : '#17332E', tealBorder: light ? '#BDE2D7' : '#365C52',
    purpleInk: light ? '#623C9D' : '#DCC7FF', purpleSoft: light ? '#F4EFFF' : '#2A203A',
    copperInk: light ? '#8E3D21' : '#FFC7AC', copperSoft: light ? '#FFF2EA' : '#38251C',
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
      <View style={s.introLabel}>
        <View style={[s.icon, { backgroundColor: c.blueSoft }]}><Ionicons name="restaurant-outline" size={34} color={c.blueInk} /></View>
        <Text style={[s.eyebrow, { color: c.blueInk }]}>NUTRITION, YOUR WAY</Text>
      </View>
      <Text accessibilityRole="header" style={[s.title, { color: c.text }]}>Plan your next 7 days?</Text>
      <Text style={[s.body, { color: c.muted }]}>Build a week of meals around your saved calorie and macro goals.</Text>
      <View style={[s.targets, { backgroundColor: c.card, borderColor: c.blueBorder }]}>
        <View style={s.targetHeader}>
          <View style={[s.targetIcon, { backgroundColor: c.copperSoft }]}><Ionicons name="locate-outline" size={21} color={c.copperInk} /></View>
          <Text style={[s.targetLabel, { color: c.text }]}>Your daily goals</Text>
        </View>
        {status === 'loading' ? <ActivityIndicator accessibilityLabel="Loading saved daily goals" color={c.accent} />
          : targets ? <>
            <Text style={[s.calories, { color: c.copperInk }]}>{targets.calories.toLocaleString()} cal</Text>
            <View style={s.macroRow}>
              {[
                { label: 'Protein', value: targets.proteinG, ink: c.tealInk, background: c.tealSoft },
                { label: 'Carbs', value: targets.carbsG, ink: c.purpleInk, background: c.purpleSoft },
                { label: 'Fat', value: targets.fatG, ink: c.blueInk, background: c.blueSoft },
              ].map(macro => <View key={macro.label} style={[s.macroBadge, { backgroundColor: macro.background }]}>
                <Text style={[s.macroValue, { color: macro.ink }]}>{macro.value}g</Text>
                <Text style={[s.macroLabel, { color: macro.ink }]}>{macro.label}</Text>
              </View>)}
            </View>
          </> : <>
            <Text style={[s.body, { color: c.muted }]}>{status === 'error' ? 'Could not load your daily goals.' : 'Save your daily goals before planning meals.'}</Text>
            <TouchableOpacity accessibilityRole="button" onPress={status === 'error' ? () => setRetry(value => value + 1) : reviewTargets} style={s.secondary}>
              <Text style={[s.buttonText, { color: c.accent }]}>{status === 'error' ? 'Try again' : 'Review my goals'}</Text>
            </TouchableOpacity>
          </>}
      </View>
      <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: status !== 'ready' }} disabled={status !== 'ready'}
        onPress={() => router.push('/auth/meal-plan')}
        style={[s.button, { backgroundColor: c.blueSoft, borderColor: c.blueBorder, opacity: status === 'ready' ? 1 : 0.5 }]}>
        <View style={[s.choiceIcon, { backgroundColor: c.blueFill }]}><Ionicons name="calendar-outline" size={25} color="#FFFFFF" /></View>
        <View style={s.choiceCopy}>
          <Text style={[s.buttonText, { color: c.blueInk }]}>Plan my week</Text>
          <Text style={[s.choiceNote, { color: c.muted }]}>Preview meals around your goals</Text>
        </View>
        <Ionicons name="arrow-forward" size={21} color={c.blueInk} />
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" onPress={() => void continueToWorkouts()} style={[s.button, { backgroundColor: c.tealSoft, borderColor: c.tealBorder }]}>
        <View style={[s.choiceIcon, { backgroundColor: c.tealFill }]}><Ionicons name="create-outline" size={25} color="#FFFFFF" /></View>
        <View style={s.choiceCopy}>
          <Text style={[s.buttonText, { color: c.tealInk }]}>I'll log meals as I go</Text>
          <Text style={[s.choiceNote, { color: c.muted }]}>Keep your targets for Cal Tracker</Text>
        </View>
        <Ionicons name="arrow-forward" size={21} color={c.tealInk} />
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
  introLabel: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  icon: { width: 64, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { flex: 1, fontFamily: Typography.fontFamily, fontSize: 12, lineHeight: 19, fontWeight: '700', letterSpacing: 1 },
  title: { fontFamily: Typography.fontFamily, fontSize: 30, lineHeight: 38, fontWeight: '700' },
  body: { fontFamily: Typography.fontFamily, fontSize: 17, lineHeight: 25 },
  targets: { borderWidth: 1, borderRadius: 20, padding: 20, gap: 10 },
  targetHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  targetIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  targetLabel: { fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '700' },
  calories: { fontFamily: Typography.fontFamily, fontSize: 30, lineHeight: 38, fontWeight: '700' },
  macroRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  macroBadge: { flexGrow: 1, minWidth: 72, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, gap: 3 },
  macroValue: { fontFamily: Typography.fontFamily, fontSize: 20, lineHeight: 26, fontWeight: '700' },
  macroLabel: { fontFamily: Typography.fontFamily, fontSize: 12, lineHeight: 18, fontWeight: '600' },
  button: { flexDirection: 'row', minHeight: 88, borderWidth: 1, borderRadius: 18, paddingHorizontal: 15, paddingVertical: 16, gap: 12, alignItems: 'center' },
  buttonText: { fontFamily: Typography.fontFamily, fontSize: 17, lineHeight: 24, fontWeight: '700' },
  choiceIcon: { width: 46, height: 46, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
  choiceCopy: { flex: 1, minWidth: 0, gap: 4 },
  choiceNote: { fontFamily: Typography.fontFamily, fontSize: 12, lineHeight: 18 },
  secondary: { minHeight: 44, justifyContent: 'center' },
  note: { fontFamily: Typography.fontFamily, fontSize: 15, lineHeight: 23 },
});
