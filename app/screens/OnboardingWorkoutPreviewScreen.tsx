import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';
import { getOnboardingDraft } from '@/services/onboardingDraftService';
import { validatePlan } from '@/src/workouts/domain';
import type { PlannedSet, WorkoutPlan } from '@/src/workouts/types';
import { WorkoutMuscleImage } from '@/components/workouts/WorkoutMuscleImage';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEK = [1, 2, 3, 4, 5, 6, 0];

function setDescription(set: PlannedSet) {
  const effort = set.seconds !== null ? `${set.seconds} sec`
    : set.reps !== null ? `${set.reps} reps` : 'Reps not set';
  const basis = set.basis === 'per_hand' ? ' each hand' : set.basis === 'total' ? ' total' : '';
  const weight = set.weight !== null && set.weight > 0 ? ` · ${set.weight} ${set.unit === 'kg' ? 'kg' : 'lb'}${basis}`
    : set.basis === 'bodyweight' ? ' · Bodyweight' : '';
  return `${effort}${weight}`;
}

export default function OnboardingWorkoutPreviewScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const c = {
    background: light ? '#FFFFFF' : '#0F0F0F',
    text: light ? '#172334' : '#F8F1E8',
    muted: light ? '#46566B' : '#D8C8B8',
    card: light ? '#F0F4FA' : '#231D18',
    border: light ? '#D7E0EC' : '#584335',
    accent: light ? '#1664D9' : '#A94724',
    exercise: light ? '#FFFFFF' : '#171F27',
    exerciseBorder: light ? '#BDD0E4' : '#42576A',
    exerciseName: light ? '#1455A0' : '#A6CDFF',
    setBackground: light ? '#E4F4EA' : '#183A2A',
    setText: light ? '#17603A' : '#A4E9BE',
    detailBackground: light ? '#F0F7F2' : '#23372C',
    detailText: light ? '#2C543C' : '#D0EBD7',
  };
  const [plans, setPlans] = useState<WorkoutPlan[]>([]);
  const [selectedDay, setSelectedDay] = useState(1);
  const [status, setStatus] = useState<'loading' | 'ready' | 'empty' | 'error'>('loading');
  const [retry, setRetry] = useState(0);
  useFocusEffect(useCallback(() => {
    let active = true;
    setStatus('loading');
    void getOnboardingDraft().then(draft => {
      if (!active) return;
      const saved = (draft?.workoutPlans ?? []).map(plan => validatePlan(plan, { requireWeights: false }));
      setPlans(saved);
      setSelectedDay(WEEK.find(day => saved.some(plan => plan.weekdays.includes(day))) ?? 1);
      setStatus(saved.length ? 'ready' : 'empty');
    }).catch(() => { if (active) setStatus('error'); });
    return () => { active = false; };
  }, [retry]));

  const selectedPlans = plans.filter(plan => plan.weekdays.includes(selectedDay));
  const trainingDays = new Set(plans.flatMap(plan => plan.weekdays)).size;
  const goBack = () => router.replace('/auth/workout-plan');
  return <View style={[s.screen, { backgroundColor: c.background, paddingTop: insets.top }]}>
    <View style={s.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to workout questions" onPress={goBack} style={s.back}>
        <Ionicons name="arrow-back" size={25} color={c.text} />
      </TouchableOpacity>
      <Text style={[s.headerTitle, { color: c.text }]}>Your workout preview</Text>
    </View>
    <ScrollView contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 24 }]}>
      {status === 'loading' ? <ActivityIndicator accessibilityLabel="Loading workout preview" color={c.accent} />
        : status !== 'ready' ? <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
          <Text accessibilityRole={status === 'error' ? 'alert' : 'header'} style={[s.sectionTitle, { color: c.text }]}>
            {status === 'error' ? 'Could not load your preview' : 'Build your workout preview first'}
          </Text>
          <Text style={[s.body, { color: c.muted }]}>Choose your workout preferences to see your week here.</Text>
          {status === 'error' && <TouchableOpacity accessibilityRole="button" onPress={() => setRetry(value => value + 1)} style={s.secondary}>
            <Text style={[s.buttonText, { color: c.accent }]}>Try again</Text>
          </TouchableOpacity>}
          <TouchableOpacity accessibilityRole="button" onPress={goBack} style={[s.button, { backgroundColor: c.accent }]}>
            <Text style={[s.buttonText, { color: '#FFFFFF' }]}>Back to workout questions</Text>
          </TouchableOpacity>
        </View> : <>
          <Text accessibilityRole="header" style={[s.title, { color: c.text }]}>A week built around you</Text>
          <Text style={[s.body, { color: c.muted }]}>{trainingDays} training {trainingDays === 1 ? 'day' : 'days'} · Preview only</Text>
          <View accessibilityRole="tablist" style={s.days}>
            {WEEK.map(day => {
              const selected = day === selectedDay;
              const hasWorkout = plans.some(plan => plan.weekdays.includes(day));
              return <TouchableOpacity key={day} accessibilityRole="tab" accessibilityState={{ selected }}
                accessibilityLabel={`${DAYS[day]}, ${hasWorkout ? 'workout day' : 'recovery day'}`}
                onPress={() => setSelectedDay(day)}
                style={[s.day, { backgroundColor: selected ? c.accent : c.card, borderColor: selected ? c.accent : c.border }]}>
                <Text style={[s.dayText, { color: selected ? '#FFFFFF' : c.text }]}>{DAYS[day]}</Text>
                <View style={[s.dayDot, { backgroundColor: hasWorkout ? selected ? '#FFFFFF' : c.accent : 'transparent' }]} />
              </TouchableOpacity>;
            })}
          </View>
          {!selectedPlans.length && <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
            <Text style={[s.sectionTitle, { color: c.text }]}>Recovery day</Text>
            <Text style={[s.body, { color: c.muted }]}>No workout planned for {DAYS[selectedDay]}.</Text>
          </View>}
          {selectedPlans.map(plan => <View key={plan.id} style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
            <Text accessibilityRole="header" style={[s.sectionTitle, { color: c.text }]}>{plan.name}</Text>
            {plan.targetMinutes !== undefined && <Text style={[s.body, { color: c.muted }]}>{plan.targetMinutes} min session</Text>}
            {plan.workoutType === 'running' ? <View style={[s.exercise, { backgroundColor: c.exercise, borderColor: c.exerciseBorder }]}>
              <View style={s.exerciseHeader}>
                <Image accessible={false} source={require('@/assets/images/workouts/running-session-preview.jpg')} style={s.runningImage} resizeMode="cover" />
                <View style={s.exerciseHeading}>
                  <Text style={[s.exerciseName, { color: c.exerciseName }]}>Run / walk intervals</Text>
                  <View style={[s.setBadge, { backgroundColor: c.setBackground }]}><Ionicons name="repeat-outline" size={14} color={c.setText} /><Text style={[s.setBadgeText, { color: c.setText }]}>Interval session</Text></View>
                </View>
              </View>
              {plan.running && <View style={[s.setRow, { backgroundColor: c.detailBackground }]}>
                <Ionicons name="timer-outline" size={18} color={c.exerciseName} />
                <Text style={[s.detail, { color: c.detailText }]}>Run {plan.running.runSeconds} sec · Walk {plan.running.walkSeconds} sec</Text>
              </View>}
              <Text style={[s.detail, { color: c.muted }]}>Repeat for the session duration.</Text>
            </View> : plan.exercises.map(exercise => <View key={exercise.id} style={[s.exercise, { backgroundColor: c.exercise, borderColor: c.exerciseBorder }]}>
              <View style={s.exerciseHeader}>
                <WorkoutMuscleImage exercise={exercise} muscle={exercise.muscle || 'Full body'} size={88} decorative contentFit="contain" style={{ borderRadius: 14, borderColor: c.exerciseBorder }} />
                <View style={s.exerciseHeading}>
                  <Text accessibilityRole="header" style={[s.exerciseName, { color: c.exerciseName }]}>{exercise.name}</Text>
                  <View style={[s.setBadge, { backgroundColor: c.setBackground }]}><Ionicons name="layers-outline" size={14} color={c.setText} /><Text style={[s.setBadgeText, { color: c.setText }]}>{exercise.sets.length} {exercise.sets.length === 1 ? 'set' : 'sets'}</Text></View>
                  {!!exercise.muscle && <Text style={[s.muscle, { color: c.muted }]}>{exercise.muscle}</Text>}
                </View>
              </View>
              <View style={s.sets}>
                {exercise.sets.map((set, index) => <View key={set.id} style={[s.setRow, { backgroundColor: c.detailBackground }]}>
                  <View style={[s.setNumber, { backgroundColor: c.setBackground }]}><Text style={[s.setNumberText, { color: c.setText }]}>{index + 1}</Text></View>
                  <Text style={[s.detail, { color: c.detailText }]}>{setDescription(set)}</Text>
                </View>)}
              </View>
            </View>)}
          </View>)}
          <TouchableOpacity accessibilityRole="button" onPress={() => router.replace('/auth/join')}
            style={[s.button, { backgroundColor: c.accent }]}>
            <Text style={[s.buttonText, { color: '#FFFFFF' }]}>Sign in or create an account</Text>
          </TouchableOpacity>
        </>}
    </ScrollView>
  </View>;
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  header: { minHeight: 58, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  back: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { flex: 1, fontFamily: Typography.fontFamily, fontSize: Typography.pageTitle, fontWeight: '700' },
  content: { width: '100%', maxWidth: 680, alignSelf: 'center', padding: 20, gap: 18 },
  title: { fontFamily: Typography.fontFamily, fontSize: 28, lineHeight: 35, fontWeight: '700' },
  body: { fontFamily: Typography.fontFamily, fontSize: Typography.body, lineHeight: 24 },
  sectionTitle: { fontFamily: Typography.fontFamily, fontSize: Typography.sectionTitle, lineHeight: 27, fontWeight: '700' },
  card: { borderWidth: 1, borderRadius: 20, padding: 18, gap: 10 },
  days: { flexDirection: 'row', gap: 5 },
  day: { flex: 1, minHeight: 52, paddingVertical: 9, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, gap: 5 },
  dayText: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, fontWeight: '700' },
  dayDot: { width: 5, height: 5, borderRadius: 3 },
  exercise: { borderWidth: 1.5, borderRadius: 18, padding: 14, marginTop: 4, gap: 13 },
  exerciseHeader: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  exerciseHeading: { flex: 1, minWidth: 0, gap: 7 },
  runningImage: { width: 88, height: 88, borderRadius: 14 },
  exerciseName: { fontFamily: Typography.fontFamily, fontSize: Typography.body, lineHeight: 23, fontWeight: '700' },
  muscle: { fontFamily: Typography.fontFamily, fontSize: 12, lineHeight: 17 },
  setBadge: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 5, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5 },
  setBadgeText: { fontFamily: Typography.fontFamily, fontSize: 12, lineHeight: 17, fontWeight: '700' },
  sets: { gap: 7 },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 9 },
  setNumber: { width: 25, height: 25, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  setNumberText: { fontFamily: Typography.fontFamily, fontSize: 12, fontWeight: '700' },
  detail: { flexShrink: 1, fontFamily: Typography.fontFamily, fontSize: Typography.label, lineHeight: 22 },
  button: { minHeight: 56, borderRadius: 16, paddingHorizontal: 18, paddingVertical: 14, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontFamily: Typography.fontFamily, fontSize: 17, lineHeight: 24, fontWeight: '700', textAlign: 'center' },
  secondary: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
