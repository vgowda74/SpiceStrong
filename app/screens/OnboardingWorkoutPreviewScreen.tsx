import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme, useAppThemeColor } from '@/src/theme/AppTheme';
import { Colors } from '@/src/theme';
import { Typography } from '@/src/theme/typography';
import { useAuth } from '@/src/auth/AuthProvider';
import { getOnboardingDraft } from '@/services/onboardingDraftService';
import { STAGES, validatePlan } from '@/src/workouts/domain';
import type { WorkoutPlan } from '@/src/workouts/types';
import { workoutMuscleImageKey } from '@/src/workouts/muscleImages';
import { DetailedMuscleOverview } from '@/components/workouts/DetailedMuscleOverview';
import { WorkoutExerciseThumbnail } from '@/components/workouts/WorkoutExerciseThumbnail';
import { WorkoutExerciseFormGuide } from '@/components/workouts/WorkoutExerciseFormGuide';
import { BrandLockup } from '@/components/BrandName';
import { plannedLoadLabel, startingLoadNote } from '@/src/workouts/startingLoads';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function OnboardingWorkoutPreviewScreen() {
  const { ready, session } = useAuth();
  if (!ready) return null;
  return <WorkoutPreviewContent key={session?.user.id ?? 'guest'} />;
}

function WorkoutPreviewContent() {
  const router = useRouter();
  const focused = useIsFocused();
  const [infoTarget, setInfoTarget] = useState<{ planId: string; exerciseId: string } | null>(null);
  const [expandedSections, setExpandedSections] = useState({ warmup: false, cooldown: false });
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const color = useAppThemeColor();
  const { width, fontScale } = useWindowDimensions();
  const contentWidth = Math.min(width, 680);
  const stackExercise = width < 360 || fontScale > 1.3;
  const muscleFigureSize = Math.min(142, Math.max(88, Math.floor((contentWidth - 64) / 2)));
  const exerciseThumbWidth = Math.min(240, Math.max(112, stackExercise ? contentWidth - 50 : Math.floor((contentWidth - 58) / 2)));
  const exerciseThumbHeight = Math.max(144, Math.round(exerciseThumbWidth * 0.9));
  const light = theme === 'performance';
  const c = {
    background: light ? '#FFFFFF' : '#0F0F0F',
    text: light ? '#172334' : '#F8F1E8',
    muted: color(Colors.textSecondary),
    card: color(Colors.surface),
    border: color(Colors.border),
    accent: light ? '#1664D9' : '#A94724',
    figure: light ? '#EEF3F8' : '#222D3B',
    figureBorder: light ? '#CCD7E4' : '#405064',
    muscleAccent: light ? '#1664D9' : '#48B5FF',
    figureLabel: light ? '#1664D9' : '#34475C',
    figureLabelBorder: light ? '#1664D9' : '#69809A',
    setBackground: light ? '#EAF2FF' : '#263541',
    setText: light ? '#1664D9' : '#A6CDFF',
    detailBackground: light ? '#F0F7F2' : '#23372C',
    detailText: light ? '#2C543C' : '#D0EBD7',
  };
  const [plans, setPlans] = useState<WorkoutPlan[]>([]);
  const [selectedDay, setSelectedDay] = useState(1);
  const [status, setStatus] = useState<'loading' | 'ready' | 'empty' | 'error'>('loading');
  const [retry, setRetry] = useState(0);
  useFocusEffect(useCallback(() => {
    let active = true;
    setStatus('loading'); setPlans([]); setInfoTarget(null);
    setExpandedSections({ warmup: false, cooldown: false });
    void getOnboardingDraft().then(draft => {
      if (!active) return;
      const saved = (draft?.workoutPlans ?? []).map(plan => validatePlan(plan, { requireWeights: false }));
      setPlans(saved);
      setSelectedDay(saved[0]?.weekdays[0] ?? 1);
      setStatus(saved.length ? 'ready' : 'empty');
    }).catch(() => { if (active) setStatus('error'); });
    return () => { active = false; setInfoTarget(null); };
  }, [retry]));

  // Keep every day in the draft, but expose only Day 1 before authentication.
  const selectedPlans = plans.slice(0, 1);
  const infoExercise = selectedPlans.find(plan => plan.id === infoTarget?.planId)?.exercises.find(exercise => exercise.id === infoTarget?.exerciseId);
  useEffect(() => { setInfoTarget(null); }, [selectedDay]);
  const trainingDays = new Set(plans.flatMap(plan => plan.weekdays)).size;
  const goBack = () => router.replace('/auth/workout-plan');
  return <View style={[s.screen, { backgroundColor: c.background, paddingTop: insets.top }]}>
    <View style={s.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to workout questions" onPress={goBack} style={s.back}>
        <Ionicons name="arrow-back" size={25} color={c.text} />
      </TouchableOpacity>
      <BrandLockup fontSize={23} style={{ flex: 1 }} />
      <Text style={[s.metadata, { color: c.muted }]}>Day 1 preview</Text>
    </View>
    <ScrollView style={{ flex: 1 }} contentContainerStyle={[s.content, { paddingBottom: 24 }]}>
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
          <Text accessibilityRole="header" style={[s.title, { color: c.text }]}>Your first training day</Text>
          <Text style={[s.body, { color: c.muted }]}>{trainingDays} training {trainingDays === 1 ? 'day' : 'days'} · Preview only</Text>
          <View accessibilityRole="tablist" style={s.days}>
            {plans.map((plan, index) => {
              const selected = index === 0;
              const locked = index > 0;
              return <TouchableOpacity key={plan.id} accessibilityRole="tab" accessibilityState={{ selected, disabled: locked }} disabled={locked}
                accessibilityLabel={`Day ${index + 1}, ${plan.name}`}
                accessibilityHint={locked ? 'Other days are available after signing in.' : 'Day 1 preview'}
                onPress={() => { if (!locked) setSelectedDay(plan.weekdays[0]); }}
                style={[s.day, { backgroundColor: selected ? c.accent : c.card, borderColor: selected ? c.accent : c.border }]}>
                <Text style={[s.dayText, { color: selected ? '#FFFFFF' : c.text }]}>Day {index + 1}</Text>
                {locked && <Ionicons name="lock-closed-outline" size={14} color={c.muted} />}
              </TouchableOpacity>;
            })}
          </View>
          {!selectedPlans.length && <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
            <Text style={[s.sectionTitle, { color: c.text }]}>Recovery day</Text>
            <Text style={[s.body, { color: c.muted }]}>No workout planned for {DAYS[selectedDay]}.</Text>
          </View>}
          {selectedPlans.map(plan => {
            const strengthExercises = plan.exercises.filter(exercise => exercise.stage === 'strength');
            const targetMuscles = [...new Set(strengthExercises.map(exercise => workoutMuscleImageKey(exercise.muscle || 'Full body')))];
            const muscleNames = [...new Set(strengthExercises.map(exercise => exercise.muscle || 'Full body'))];
            const strengthSets = strengthExercises.reduce((count, exercise) => count + exercise.sets.length, 0);
            return <View key={plan.id} style={s.planSection}>
            <Text accessibilityRole="header" style={[s.sectionTitle, { color: c.text }]}>{plan.name}</Text>
            <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
              <Text accessibilityRole="header" style={[s.sectionTitle, { color: c.text }]}>Workout summary</Text>
              {!!targetMuscles.length && <>
                <View accessible accessibilityRole="image" accessibilityLabel={`Planned muscle groups: ${muscleNames.join(', ')}. Front and back views.`}
                  style={[s.bodyMapRow, fontScale > 1.6 && s.stackedBodyMaps]}>
                  {(['front', 'back'] as const).map(view => <View key={view} style={[s.bodyMapFigure, { backgroundColor: c.figure, borderColor: c.figureBorder }, fontScale > 1.6 && s.stackedBodyMapFigure]}>
                    <DetailedMuscleOverview selectedMuscles={targetMuscles} view={view} accent={c.muscleAccent} size={muscleFigureSize} />
                    <Text accessible={false} style={[s.bodyMapLabel, { backgroundColor: c.figureLabel, borderColor: c.figureLabelBorder }]}>{view.toUpperCase()}</Text>
                  </View>)}
                </View>
                <Text style={[s.metadata, { color: c.muted }]}>{muscleNames.join(' · ')}</Text>
              </>}
              <View style={s.summaryMetrics}>
                {plan.targetMinutes !== undefined && <Text style={[s.metadata, { color: c.muted }]}>Planned session: {plan.targetMinutes} min</Text>}
                {plan.workoutType !== 'running' && <Text style={[s.metadata, { color: c.muted }]}>{strengthExercises.length} strength {strengthExercises.length === 1 ? 'exercise' : 'exercises'} · {strengthSets} planned {strengthSets === 1 ? 'set' : 'sets'}</Text>}
              </View>
            </View>
            {plan.workoutType === 'running' ? <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
              <View style={s.exerciseHeader}>
                <Image accessible={false} source={require('@/assets/images/workouts/running-model.jpg')} style={s.runningImage} resizeMode="cover" />
                <View style={s.exerciseHeading}>
                  <Text style={[s.exerciseName, { color: c.text }]}>Run / walk intervals</Text>
                  <View style={[s.setBadge, { backgroundColor: c.setBackground }]}><Ionicons name="repeat-outline" size={14} color={c.setText} /><Text style={[s.setBadgeText, { color: c.setText }]}>Interval session</Text></View>
                </View>
              </View>
              {plan.running && <View style={[s.setRow, { backgroundColor: c.detailBackground }]}>
                <Ionicons name="timer-outline" size={18} color={c.accent} />
                <Text style={[s.detail, { color: c.detailText }]}>Run {plan.running.runSeconds} sec · Walk {plan.running.walkSeconds} sec</Text>
              </View>}
              <Text style={[s.detail, { color: c.muted }]}>Repeat for the session duration.</Text>
            </View> : STAGES.map(stage => {
              const exercises = plan.exercises.filter(exercise => exercise.stage === stage.id);
              if (!exercises.length) return null;
              const collapsible = stage.id === 'warmup' || stage.id === 'cooldown';
              const expanded = stage.id === 'warmup' ? expandedSections.warmup : expandedSections.cooldown;
              return <View key={stage.id} style={[s.stageSection, collapsible && s.card,
                collapsible && { backgroundColor: c.card, borderColor: c.border }]}>
                {collapsible ? <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded }}
                  accessibilityLabel={`${stage.label}, ${exercises.length} exercises`}
                  onPress={() => setExpandedSections(previous => stage.id === 'warmup'
                    ? { ...previous, warmup: !previous.warmup } : { ...previous, cooldown: !previous.cooldown })}
                  style={s.sectionToggle}>
                  <View style={{ flex: 1, gap: 4 }}><Text style={[s.stageTitle, { color: c.text }]}>{stage.label}</Text>
                    <Text style={[s.metadata, { color: c.muted }]}>{exercises.length} exercises · {expanded ? 'Tap to collapse' : 'Tap to expand'}</Text></View>
                  <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={22} color={c.accent} />
                </TouchableOpacity> : <Text accessibilityRole="header" style={[s.stageTitle, { color: c.text }]}>{stage.label}</Text>}
                {(!collapsible || expanded) && exercises.map(exercise => {
                  const heading = <>
                    <Text accessibilityRole="header" style={[s.exerciseName, { color: c.text }]}>{exercise.name}</Text>
                    <Text style={[s.metadata, { color: c.muted }]}>{exercise.muscle || 'Full body'} · {exercise.equipment}</Text>
                  </>;
                  const setBadge = <View style={[s.setBadge, { backgroundColor: c.setBackground }]}>
                    <Ionicons accessible={false} name="layers-outline" size={15} color={c.setText} />
                    <Text style={[s.setBadgeText, { color: c.setText }]}>{exercise.sets.length} {exercise.sets.length === 1 ? 'set' : 'sets'}</Text>
                  </View>;
                  if (stage.id !== 'strength') return <View key={exercise.id} style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
                    <View style={[s.exerciseHeader, fontScale > 1.6 && s.stackedExercise]}>
                      <WorkoutExerciseThumbnail exercise={exercise} width={68} height={68} contentFit="cover"
                        onPress={() => { if (focused) setInfoTarget({ planId: plan.id, exerciseId: exercise.id }); }} />
                      <View style={[s.exerciseHeading, fontScale > 1.6 && s.stackedPlannedSets]}>{heading}{setBadge}</View>
                    </View>
                  </View>;
                  return <View key={exercise.id} style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
                  {heading}
                  {!!startingLoadNote(exercise) && <Text style={[s.metadata, { color: c.muted }]}>{startingLoadNote(exercise)}</Text>}
                  <View style={[s.exerciseContent, stackExercise && s.stackedExercise]}>
                    <View style={[s.plannedSets, stackExercise && s.stackedPlannedSets]}>
                      {setBadge}
                      {exercise.sets.map((set, index) => <Text key={set.id} style={[s.metadata, { color: c.muted }]}>Set {index + 1}: {set.seconds != null ? `${set.seconds} sec` : `${set.reps ?? '—'} reps`} · {plannedLoadLabel(set)}</Text>)}
                    </View>
                    <WorkoutExerciseThumbnail exercise={exercise} width={exerciseThumbWidth} height={exerciseThumbHeight}
                      onPress={() => { if (focused) setInfoTarget({ planId: plan.id, exerciseId: exercise.id }); }} />
                  </View>
                </View>;
                })}
              </View>;
            })}
          </View>;
          })}
          <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
            <Text style={[s.sectionTitle, { color: c.text }]}>Make it work for you</Text>
            <Text style={[s.body, { color: c.muted }]}>Choose exercises that suit your comfort level and physical limitations. After signing in, use Swap to choose an alternative. If you’re unsure what is suitable, seek qualified guidance.</Text>
          </View>
          <Text style={[s.body, { color: c.muted }]}>Your complete plan stays with your answers. Sign up or sign in to keep it and access every training day.</Text>
        </>}
    </ScrollView>
    {status === 'ready' && <View style={[s.footer, { backgroundColor: c.background, borderColor: c.border, paddingBottom: Math.max(insets.bottom, 14) }]}>
      <TouchableOpacity accessibilityRole="button" onPress={() => router.replace('/auth/join')}
        style={[s.button, s.footerButton, { backgroundColor: c.accent }]}>
        <Text style={[s.buttonText, { color: '#FFFFFF' }]}>Sign in or create an account</Text>
      </TouchableOpacity>
    </View>}
    {infoExercise && <WorkoutExerciseFormGuide key={`${infoTarget?.planId}:${infoExercise.id}`} exercise={infoExercise} guestPreview
      active={focused} onClose={() => setInfoTarget(null)} />}
  </View>;
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  header: { minHeight: 58, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  back: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { flex: 1, fontFamily: Typography.fontFamily, fontSize: Typography.pageTitle, fontWeight: '700' },
  content: { width: '100%', maxWidth: 680, alignSelf: 'center', paddingHorizontal: 12, paddingVertical: 20, gap: 16 },
  title: { fontFamily: Typography.fontFamily, fontSize: 28, lineHeight: 35, fontWeight: '700' },
  body: { fontFamily: Typography.fontFamily, fontSize: Typography.body, lineHeight: 24 },
  sectionTitle: { fontFamily: Typography.fontFamily, fontSize: Typography.sectionTitle, lineHeight: 27, fontWeight: '700' },
  card: { borderWidth: 1, borderRadius: 16, padding: 12, gap: 6 },
  planSection: { gap: 12 },
  stageSection: { gap: 10 },
  sectionToggle: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12 },
  stageTitle: { fontFamily: Typography.fontFamily, fontSize: Typography.sectionTitle, fontWeight: '700' },
  bodyMapRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  stackedBodyMaps: { flexDirection: 'column', alignItems: 'stretch' },
  bodyMapFigure: { flex: 1, minWidth: 0, alignItems: 'center', gap: 7, borderWidth: 1, borderRadius: 16, paddingVertical: 10 },
  stackedBodyMapFigure: { flex: 0 },
  bodyMapLabel: { minWidth: 78, borderRadius: 8, borderWidth: 1, color: '#FFFFFF', fontSize: 12, fontWeight: '900', letterSpacing: 1.3, textAlign: 'center', paddingHorizontal: 12, paddingVertical: 5 },
  summaryMetrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  days: { flexDirection: 'row', gap: 5 },
  day: { flex: 1, minHeight: 52, paddingVertical: 9, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, gap: 5 },
  dayText: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, fontWeight: '700' },
  dayDot: { width: 5, height: 5, borderRadius: 3 },
  exerciseHeader: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  exerciseHeading: { flex: 1, minWidth: 0, gap: 4 },
  exerciseContent: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stackedExercise: { flexDirection: 'column', alignItems: 'stretch' },
  plannedSets: { flex: 1, minWidth: 0 },
  stackedPlannedSets: { flex: 0, width: '100%' },
  runningImage: { width: 88, height: 88, borderRadius: 14 },
  exerciseName: { fontFamily: Typography.fontFamily, fontSize: Typography.sectionTitle, fontWeight: '700' },
  metadata: { flexShrink: 1, fontFamily: Typography.fontFamily, fontSize: 13, lineHeight: 20 },
  setBadge: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', maxWidth: '100%', gap: 5, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5 },
  setBadgeText: { flexShrink: 1, fontFamily: Typography.fontFamily, fontSize: 12, lineHeight: 17, fontWeight: '700' },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 9 },
  detail: { flexShrink: 1, fontFamily: Typography.fontFamily, fontSize: Typography.label, lineHeight: 22 },
  button: { minHeight: 56, borderRadius: 16, paddingHorizontal: 18, paddingVertical: 14, alignItems: 'center', justifyContent: 'center' },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingTop: 12 },
  footerButton: { width: '100%', maxWidth: 656, alignSelf: 'center' },
  buttonText: { fontFamily: Typography.fontFamily, fontSize: 17, lineHeight: 24, fontWeight: '700', textAlign: 'center' },
  secondary: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
