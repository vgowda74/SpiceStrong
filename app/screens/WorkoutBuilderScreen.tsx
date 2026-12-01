import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePreventRemove, useNavigation, useIsFocused } from '@react-navigation/native';
import { useAuth } from '@/src/auth/AuthProvider';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { Colors, Spacing } from '@/src/theme';
import { HomeButton } from '@/components/HomeButton';
import { SetEditor, WorkoutButton, workoutStyles } from '@/components/workouts/WorkoutUi';
import { WorkoutWeekdayPicker } from '@/components/workouts/WorkoutWeekdayPicker';
import { WarmupExerciseEditor } from '@/components/workouts/WarmupExerciseEditor';
import { MuscleFocusIcon } from '@/components/workouts/MuscleFocusIcon';
import { Image } from 'expo-image';
import { PlannedSetRows } from '@/components/workouts/PlannedSetRows';
import { COOLDOWN_EXERCISE_TEMPLATES } from '@/src/workouts/cooldowns';
import { WorkoutExerciseHeading } from '@/components/workouts/WorkoutExerciseHeading';
import { WorkoutSwapPicker } from '@/components/workouts/WorkoutSwapPicker';
import { WorkoutEquipmentSelector } from '@/components/workouts/WorkoutEquipmentSelector';
import { WorkoutExerciseLibraryPicker } from '@/components/workouts/WorkoutExerciseLibraryPicker';
import { applyExerciseSwap, normalizeSwapEquipment } from '@/src/workouts/swaps';
import { canonicalMoveKitEquipment, type MoveKitExercise } from '@/src/workouts/moveKitCatalog';
import { resolveMoveKitExercise } from '@/src/workouts/moveKitCompatibility';
import { WorkoutSessionExerciseEditor } from '@/components/workouts/WorkoutSessionExerciseEditor';
import { WorkoutExerciseGrid } from '@/components/workouts/WorkoutExerciseGrid';
import { WorkoutPlanExerciseCard } from '@/components/workouts/WorkoutPlanExerciseCard';
import { WorkoutExerciseFormGuide } from '@/components/workouts/WorkoutExerciseFormGuide';
import { AREAS, EQUIPMENT, STAGES, WEEKDAYS, emptyPlan, localDay, newExercise, newId, readNumber, validatePlan } from '@/src/workouts/domain';
import { getWorkoutRepeatWeekdays, isWorkoutDate, isWorkoutRepeatCycle, nextWorkoutScheduledDate } from '@/src/workouts/calendar';
import { EXERCISE_TEMPLATES, TIMED_EXERCISE_IDS, exerciseTemplateMatchesMuscle } from '@/src/workouts/exercises';
import { exerciseTracksWeight, exerciseUsesTimedSets } from '@/src/workouts/setRules';
import { parseWorkoutSetup } from '@/src/workouts/setup';
import { createRecommendedWorkout } from '@/src/workouts/recommendations';
import { prepareWorkoutStartingLoads } from '@/services/workoutStartingLoadService';
import { startingLoadNote } from '@/src/workouts/startingLoads';
import { WorkoutActionFooter } from '@/components/workouts/WorkoutActionFooter';
import { getGuidedMovementSeconds } from '@/src/workouts/guidedRoutineSession';
import { MUSCLE_FOCUS_OPTIONS, parseWorkoutFocus } from '@/src/workouts/muscleFocus';
import { CARDIO_EXERCISE_TEMPLATES, avoidedMovementTags, getMovementProfile, movementProfileAllows, parseWorkoutPreferences, getWorkoutPreferenceConflicts } from '@/src/workouts/preferences';
import type { WorkoutExercise, WorkoutPlan } from '@/src/workouts/types';
import type { HealthRestrictionId } from '@/src/workouts/preferences';
import { getWorkoutPlan, getWorkoutPlans, saveWorkoutPlan } from '@/services/workoutPlannerService';
import { MoveKitWorkoutPreparation } from '@/components/workouts/MoveKitPreparationCard';

type WorkoutBuilderParams = {
  id?: string; location?: string; minutes?: string; intensity?: string; equipment?: string; cardio?: string; restrictions?: string; day?: string;
  recommend?: string; template?: string; fromSetup?: string; area?: string; muscles?: string;
};
type BuilderExerciseOverlay = { kind: 'edit' | 'swap' | 'warmup-swap' | 'info'; exercise: WorkoutExercise; creating: boolean };

function plannerDayForSavedPlan(plan: WorkoutPlan): number {
  const next = plan.repeatCycle ? nextWorkoutScheduledDate(plan, localDay(new Date().toISOString())) : null;
  const days = plan.repeatCycle ? getWorkoutRepeatWeekdays(plan) : plan.weekdays;
  return next ? new Date(`${next}T12:00:00`).getDay() : days[0] ?? new Date().getDay();
}

function rotationWeekDays(plan: WorkoutPlan, week: number): string {
  const cycle = plan.repeatCycle;
  if (!isWorkoutRepeatCycle(cycle)) return '';
  return cycle.dayOffsets.filter(offset => Math.floor(offset / 7) === week).map(offset => {
    const date = new Date(`${cycle.anchorDate}T12:00:00`);
    date.setDate(date.getDate() + offset);
    return WEEKDAYS[date.getDay()];
  }).join(' · ') || 'No sessions';
}

const scheduleDateLabel = (date: string) => isWorkoutDate(date)
  ? new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : 'Unavailable';

export default function WorkoutBuilderScreen() {
  const params = useLocalSearchParams<WorkoutBuilderParams>();
  const { session } = useAuth();
  const owner = session?.user.id;
  // Account or saved-plan changes discard the previous form before another
  // account's data can appear or be saved under the newly active owner.
  return <WorkoutBuilderContent key={`${owner ?? 'signed-out'}:${params.id ?? 'new'}`} owner={owner} params={params} />;
}

function WorkoutBuilderContent({ owner, params }: { owner: string | undefined; params: WorkoutBuilderParams }) {
  const { id, location, minutes, intensity, equipment, cardio, restrictions, day, recommend, template, area: setupArea, muscles: setupMuscles } = params;
  const router = useRouter(); const navigation = useNavigation();
  const insets = useSafeAreaInsets(); const s = useThemedStyles(workoutStyles); const color = useAppThemeColor();
  const { width, fontScale } = useWindowDimensions();
  const [slotGridWidth, setSlotGridWidth] = useState(Math.max(0, width - 32));
  const slotColumns = fontScale > 1.8 ? 1 : fontScale > 1.3 || slotGridWidth < 330 ? 2 : slotGridWidth >= 640 ? 4 : 3;
  const slotFigureSize = Math.max(48, Math.min(142, Math.floor(slotGridWidth / slotColumns) - 24));
  // Generate a new draft once. Editing a saved plan or re-rendering never
  // regenerates exercises, identities, set targets, or the user's video links.
  const [plan, setPlan] = useState<WorkoutPlan>(() => {
    if (id) return emptyPlan();
    const setup = { ...parseWorkoutSetup(location, minutes, intensity, equipment, cardio, restrictions), ...parseWorkoutFocus(setupArea, setupMuscles) };
    const selectedDay = typeof day === 'string' && /^[0-6]$/.test(day) ? Number(day) : new Date().getDay();
    const name = `${setup.targetMinutes} min ${setup.location === 'gym' ? 'Gym' : 'Home'} · ${AREAS.find(option => option.id === setup.area)?.label ?? 'Full body'} workout`;
    const draft = recommend === '1' ? createRecommendedWorkout(setup).plan : { ...emptyPlan(), ...setup };
    return { ...draft, ...(template === '1' ? { customTemplate: true, targetMinutes: undefined, intensity: undefined } : {}), name: template === '1' ? `${AREAS.find(option => option.id === setup.area)?.label ?? 'Full body'} workout template` : name, weekdays: [selectedDay] };
  });
  const [savedExercises, setSavedExercises] = useState<WorkoutExercise[]>([]);
  const [hasSaved, setHasSaved] = useState(false);
  const [loading, setLoading] = useState(!!id);
  const [loaded, setLoaded] = useState(!id); const [loadAttempt, setLoadAttempt] = useState(0);
  const focused = useIsFocused();
  const [busy, setBusy] = useState(false); const [dirty, setDirty] = useState(!id && recommend === '1'); const [error, setError] = useState('');
  const [detailExercise, setDetailExercise] = useState<WorkoutExercise | null>(null);
  const [expandedStages, setExpandedStages] = useState({ warmup: false, cooldown: false });
  const [exerciseOverlay, setExerciseOverlay] = useState<BuilderExerciseOverlay | null>(null);
  const overlayRef = useRef<BuilderExerciseOverlay | null>(null);
  const editing = exerciseOverlay?.kind === 'edit' || exerciseOverlay?.kind === 'warmup-swap' ? exerciseOverlay.exercise : null;
  const swapping = exerciseOverlay?.kind === 'swap' ? exerciseOverlay.exercise : null;
  const infoExercise = exerciseOverlay?.kind === 'info' ? exerciseOverlay.exercise : null;
  const creating = exerciseOverlay?.kind === 'edit' && exerciseOverlay.creating;
  const saving = useRef(false);
  const allowLeave = useRef(false);
  const mounted = useRef(true);
  const templateSaveStarted = useRef(false);
  const closeExerciseOverlay = () => { overlayRef.current = null; setExerciseOverlay(null); };
  const openExerciseOverlay = (kind: BuilderExerciseOverlay['kind'], exercise: WorkoutExercise, isNew = false) => {
    if (overlayRef.current || busy || saving.current || !focused || !loaded || !owner) return;
    if ((kind === 'swap' || kind === 'warmup-swap') && plan.hasUnknownHealthRestrictions) return;
    if (!isNew && !plan.exercises.some(item => item.id === exercise.id)) return;
    const next = { kind, exercise, creating: isNew };
    overlayRef.current = next; setExerciseOverlay(next);
  };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (!owner || id || recommend !== '1') return;
    let active = true;
    const original = plan;
    void prepareWorkoutStartingLoads(owner, [original]).then(([prepared]) => {
      if (active) setPlan(current => current === original ? prepared : current);
    }).catch(() => {});
    return () => { active = false; };
    // Only seed the freshly created draft; subsequent edits remain authoritative.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, id, recommend]);
  useEffect(() => {
    if (!focused && overlayRef.current?.kind === 'info') closeExerciseOverlay();
  }, [focused]);
  useEffect(() => {
    if (!owner) return;
    let active = true;
    void getWorkoutPlans(owner).then(plans => {
      if (!active) return;
      const seen = new Set<string>();
      const reusable = plans.flatMap(savedPlan => savedPlan.exercises).filter(exercise => {
        if (exercise.libraryId) return false;
        const key = `${exercise.stage}:${exercise.name.trim().toLocaleLowerCase()}:${exercise.equipment.trim().toLocaleLowerCase()}`;
        if (!exercise.name.trim() || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      setSavedExercises(reusable);
    }).catch(() => { if (active) setSavedExercises([]); });
    return () => { active = false; };
  }, [owner]);
  useEffect(() => {
    if (!owner || id || !plan.customTemplate || templateSaveStarted.current) return;
    templateSaveStarted.current = true;
    saving.current = true; setBusy(true);
    void saveWorkoutPlan(owner, plan).then(saved => {
      if (mounted.current) {
        setPlan(saved); setHasSaved(true); setDirty(false); setError('');
        allowLeave.current = true;
        router.dismissTo({ pathname: '/screens/WorkoutPlannerScreen', params: { day: String(plannerDayForSavedPlan(saved)), selection: String(Date.now()) } });
      }
    }).catch(failure => {
      if (mounted.current) { setDirty(true); setError(failure instanceof Error ? failure.message : 'Could not save your template. Tap Save plan to retry.'); }
    }).finally(() => { saving.current = false; if (mounted.current) setBusy(false); });
  }, [owner, id, plan]);
  useEffect(() => {
    if (!id || !owner) return;
    let active = true; setLoading(true); setLoaded(false); setError('');
    getWorkoutPlan(owner, id).then(value => { if (active) { if (!value || value.id !== id) setError('This workout no longer exists.'); else { setPlan(value); setLoaded(true); setHasSaved(true); } } })
      .catch(error => { if (active) setError(error.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, owner, loadAttempt]);
  usePreventRemove(dirty || busy, ({ data }) => {
    if (allowLeave.current) { navigation.dispatch(data.action); return; }
    if (saving.current) { Alert.alert('Saving workout', 'Please wait until your workout is saved.'); return; }
    Alert.alert('Discard workout changes?', 'Your saved workout will stay unchanged.', [
      { text: 'Keep editing', style: 'cancel' }, { text: 'Discard', style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });
  const change = (next: WorkoutPlan) => { setPlan(next); setDirty(true); setError(''); };
  const selectedMuscles = plan.targetMuscles ?? [];
  const generatedTitle = /^\d+ min (Gym|Home) · /i.test(plan.name);
  const headingName = generatedTitle
    ? `${(AREAS.find(area => area.id === plan.area)?.label ?? 'Full Body').replace(/\b\w/g, letter => letter.toUpperCase())} Workout (${plan.location === 'gym' ? 'Gym' : 'Home'})`
    : plan.name;
  const preferenceConflicts = plan.hasUnknownHealthRestrictions ? [] : getWorkoutPreferenceConflicts(plan);
  const hasRotation = plan.repeatCycle !== undefined;
  const rotation = isWorkoutRepeatCycle(plan.repeatCycle) ? plan.repeatCycle : null;
  const nextRotationDate = rotation ? nextWorkoutScheduledDate(plan, localDay(new Date().toISOString())) : null;
  const exerciseMuscles = selectedMuscles.length
    ? [...new Set(MUSCLE_FOCUS_OPTIONS.filter(option => selectedMuscles.includes(option.id)).flatMap(option => [...option.muscles]))]
    : AREAS.find(area => area.id === plan.area)!.muscles;
  const applyAndSaveExercise = async (exercise: WorkoutExercise, selectedEquipment?: readonly string[]) => {
    if (!owner || saving.current || !loaded) throw new Error('Please wait until your workout is ready.');
    // A swap renews the draft's identity. Replace the original card being
    // edited, rather than looking for the replacement ID in the saved plan.
    const originalId = editing?.id ?? exercise.id;
    if (!creating && !plan.exercises.some(value => value.id === originalId)) throw new Error('This exercise is no longer in your plan. Reopen the workout and try again.');
    const next = { ...plan,
      ...(exercise.stage === 'strength' && (creating || exercise.id === originalId) ? { availableEquipment: [...new Set([...(plan.availableEquipment ?? []),
        ...(plan.customTemplate && creating ? selectedEquipment ?? [] : []), EQUIPMENT.includes(exercise.equipment) ? exercise.equipment : 'Other', ...(getMovementProfile(exercise.libraryId)?.requiredEquipment ?? [])])] } : {}),
      exercises: creating ? [...plan.exercises, exercise] : plan.exercises.map(value => value.id === originalId ? exercise : value),
    };
    saving.current = true; setBusy(true);
    try {
      const saved = await saveWorkoutPlan(owner, next, { requireWeights: false });
      if (mounted.current) {
        setPlan(saved); setHasSaved(true); setDirty(false); setError(''); closeExerciseOverlay();
        if (!exercise.libraryId) setSavedExercises(current => {
          const key = `${exercise.stage}:${exercise.name.trim().toLocaleLowerCase()}:${exercise.equipment.trim().toLocaleLowerCase()}`;
          return [exercise, ...current.filter(item => `${item.stage}:${item.name.trim().toLocaleLowerCase()}:${item.equipment.trim().toLocaleLowerCase()}` !== key)];
        });
      }
    } finally { saving.current = false; if (mounted.current) setBusy(false); }
  };
  const save = async () => {
    if (!owner || saving.current || !loaded || (id && plan.id !== id)) return;
    if (!id && !plan.weekdays.length) { setError('Choose at least one day for your plan.'); return; }
    saving.current = true; setBusy(true); setError('');
    try {
      const saved = await saveWorkoutPlan(owner, plan);
      if (!mounted.current) return;
      setPlan(saved); setHasSaved(true); setDirty(false);
      allowLeave.current = true;
      router.dismissTo({ pathname: '/screens/WorkoutPlannerScreen', params: { day: String(plannerDayForSavedPlan(saved)), selection: String(Date.now()) } });
    }
    catch (error) { if (mounted.current) setError(error instanceof Error ? error.message : 'Could not save your workout.'); }
    finally { if (mounted.current) setBusy(false); saving.current = false; }
  };
  return <View style={[s.screen, { paddingTop: insets.top }]}>
    <View style={s.header}><WorkoutButton title="Back" onPress={() => router.back()} disabled={busy} /><Text style={s.title}>{id ? 'Edit workout' : template === '1' ? 'Create empty template' : recommend === '1' ? 'Review workout' : 'Create workout'}</Text><HomeButton /></View>
    {!owner ? <View style={s.content}><Text style={s.text}>Sign in to create and save your workouts.</Text></View>
      : !id && plan.customTemplate && !hasSaved && busy ? <View style={s.content}><ActivityIndicator color={color(Colors.primary)} /><Text style={s.text}>Saving template to your schedule…</Text></View>
      : loading ? <ActivityIndicator color={color(Colors.primary)} />
      : !loaded ? <View style={s.content}><Text accessibilityRole="alert" style={s.error}>{error || 'Could not load this workout.'}</Text>
        <WorkoutButton title="Retry loading" onPress={() => setLoadAttempt(value => value + 1)} />
      </View> : <>
      <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
      <View style={[s.card, { borderRadius: 0, backgroundColor: color(Colors.primary) + '28',
        borderColor: color(Colors.primary) + '99', borderWidth: 1.5 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}><TextInput accessibilityLabel="Workout name" editable={!busy} value={headingName} maxLength={120} multiline
          placeholder="My workout plan" placeholderTextColor={color(Colors.textSecondary)}
          style={[s.heading, { minHeight: 44, paddingVertical: 2, fontSize: 22, lineHeight: 27,
            fontWeight: '800', color: color(Colors.primary) }]} onChangeText={name => change({ ...plan, name })} />
          {plan.targetMinutes !== undefined && <View style={{ alignSelf: 'flex-start', marginTop: 4,
            paddingHorizontal: 10, paddingVertical: 5, backgroundColor: '#C62828', borderRadius: 12 }}>
            <Text style={{ fontSize: 15, fontWeight: '800', color: '#FFFFFF' }}>Duration: {plan.targetMinutes} minutes</Text>
          </View>}
        </View>
        {plan.area === 'lower' && <Image source={require('@/assets/images/workouts/headers/lower-body-fitness.png')}
          accessibilityLabel="Lower-body fitness artwork" contentFit="contain" style={{ width: 64, height: 72 }} />}
        {plan.area === 'full' && <Image source={require('@/assets/images/workouts/headers/full-body-fitness.png')}
          accessibilityLabel="Full-body fitness artwork" contentFit="contain" style={{ width: 64, height: 72 }} />}
        </View>
      </View>
      {!!plan.hasUnknownHealthRestrictions && <View style={s.card}><Text accessibilityRole="alert" style={s.error}>Some restriction choices could not be read. Restart setup and review your restrictions before generating a workout.</Text><WorkoutButton title="Restart setup" onPress={() => router.replace('/screens/CreateWorkoutScreen')} /></View>}
      {!plan.exercises.length && <Text style={s.error}>{plan.customTemplate ? 'Choose a muscle-group box below to add your first exercise.' : 'No exercises match these choices. Add an exercise or restart setup.'}</Text>}
      {STAGES.filter(stage => stage.id !== 'cardio' || plan.exercises.some(exercise => exercise.stage === 'cardio')).map(stage => <View key={stage.id} style={['strength', 'warmup', 'cooldown', 'cardio'].includes(stage.id) ? s.section : s.card}>
        {stage.id === 'warmup' || stage.id === 'cooldown' ? <TouchableOpacity accessibilityRole="button"
          accessibilityLabel={`${stage.label}, ${expandedStages[stage.id] ? 'collapse' : 'expand'}`}
          accessibilityState={{ expanded: expandedStages[stage.id] }}
          onPress={() => { const key = stage.id as 'warmup' | 'cooldown'; setExpandedStages(value => ({ ...value, [key]: !value[key] })); }}
          style={{ minHeight: 64, padding: 12, borderWidth: 1, borderColor: color(Colors.primary),
            backgroundColor: color(Colors.surface), alignItems: 'center', justifyContent: 'center', gap: 4 }}>
          <Text style={s.heading}>{stage.label}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={s.muted}>{expandedStages[stage.id] ? 'Collapse' : 'Expand'}</Text>
            <Ionicons name={expandedStages[stage.id] ? 'chevron-up' : 'chevron-down'} size={20} color={color(Colors.primary)} />
          </View>
        </TouchableOpacity> : stage.id === 'strength' ? <View style={{ minHeight: 64, padding: 12,
          borderWidth: 1, borderColor: color(Colors.primary), backgroundColor: color(Colors.surface),
          alignItems: 'center', justifyContent: 'center' }}>
          <Text accessibilityRole="header" style={s.heading}>Strength Training</Text>
        </View> : <Text style={s.heading}>{stage.label}</Text>}
        {(stage.id !== 'warmup' && stage.id !== 'cooldown' || expandedStages[stage.id]) && <>

        {stage.id === 'strength' && plan.customTemplate && <View
          onLayout={event => setSlotGridWidth(event.nativeEvent.layout.width)}
          style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 }}>
          {MUSCLE_FOCUS_OPTIONS.filter(option => plan.targetMuscles?.includes(option.id)
          && !plan.exercises.some(exercise => exercise.stage === 'strength' && (option.muscles as readonly string[]).includes(exercise.muscle))).map(option =>
          <View key={`slot:${option.id}`} style={{ width: `${100 / slotColumns}%`, padding: 4 }}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Add exercise for ${option.label}`}
              accessibilityHint="Choose equipment and an exercise, then enter targets for each set."
              accessibilityState={{ disabled: busy || plan.exercises.length >= 100 }} disabled={busy || plan.exercises.length >= 100}
              activeOpacity={0.8} onPress={() => {
                const exercise = newExercise('strength');
                openExerciseOverlay('edit', { ...exercise, muscle: option.muscles[0], equipment: plan.availableEquipment?.[0] ?? 'Other',
                  sets: exercise.sets.map(set => ({ ...set, reps: null, seconds: null, basis: 'unspecified' })) }, true);
              }} style={[s.card, { flex: 1, minHeight: 140, borderRadius: 0, alignItems: 'center', paddingHorizontal: 6, paddingVertical: 8, gap: 6, opacity: busy ? 0.5 : 1 }]}>
              <MuscleFocusIcon muscle={option.id} selected focused accent="#355CFF" size={slotFigureSize} />
              <Text style={[s.label, { textAlign: 'center' }]}>{option.label}</Text>
            </TouchableOpacity>
          </View>)}
        </View>}
        <WorkoutExerciseGrid exercises={plan.exercises.filter(exercise => exercise.stage === stage.id)}
          disabled={busy} onPress={setDetailExercise} />
        {(stage.id === 'strength' || stage.id === 'warmup' || !plan.exercises.some(exercise => exercise.stage === stage.id)) &&
          <WorkoutButton title={stage.id === 'warmup' ? 'Add warm-up movement' : `Add ${stage.id === 'strength' ? 'exercise' : stage.label.toLowerCase()}`} disabled={busy || plan.exercises.length >= 100} onPress={() => openExerciseOverlay('edit', newExercise(stage.id), true)} />}
        </>}
      </View>)}
      {!!preferenceConflicts.length && <View style={s.card}>
        {preferenceConflicts.map((message, index) => <Text accessibilityRole="alert" key={index} style={s.error}>{message}</Text>)}
      </View>}
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      {hasRotation && <Text style={s.label}>Alternating two-week schedule</Text>}
      {!!plan.exercises.length && <MoveKitWorkoutPreparation exercises={plan.exercises} active={loaded && !!owner && focused} autoStart={!id} />}
      {hasRotation ? <View style={s.card}>{rotation ? <>
        <Text style={s.label}>Week 1: {rotationWeekDays(plan, 0)}</Text>
        <Text style={s.label}>Week 2: {rotationWeekDays(plan, 1)}</Text>
        <Text style={s.muted}>Rotation starts {scheduleDateLabel(rotation.anchorDate)} and repeats every two weeks.</Text>
        {nextRotationDate && <Text style={s.muted}>Next session: {scheduleDateLabel(nextRotationDate)}</Text>}
        <Text style={s.muted}>To change training days, delete both saved A/B routines, then add the program again.</Text>
      </> : <Text accessibilityRole="alert" style={s.error}>This saved alternating schedule is invalid. Reopen its program before saving.</Text>}
      </View> : null}
    </ScrollView>
      <View style={{ paddingHorizontal: Spacing.md, paddingTop: 12, paddingBottom: Math.max(insets.bottom, 12),
        gap: 8, backgroundColor: color(Colors.surface), borderTopWidth: 1, borderTopColor: color(Colors.border) }}>
        {!hasRotation && <>
          <Text style={s.label}>Repeat on these days</Text>
          <WorkoutWeekdayPicker value={plan.weekdays} disabled={busy} onChange={weekdays => change({ ...plan, weekdays })} />
          {!plan.weekdays.length && <Text style={s.error}>Choose at least one day for your plan.</Text>}
        </>}
        <WorkoutButton title={busy ? 'Saving…' : 'Save plan'} primary
          disabled={busy || (hasSaved && !dirty) || !!plan.hasUnknownHealthRestrictions || (!hasRotation && !plan.weekdays.length)} onPress={() => void save()} />
      </View>
    </>}
    {detailExercise && <Modal transparent animationType="fade" onRequestClose={() => setDetailExercise(null)}>
      <View style={{ flex: 1, justifyContent: 'center', padding: 16, backgroundColor: '#00000099' }}>
        <ScrollView style={{ flexGrow: 0, maxHeight: '90%', backgroundColor: color(Colors.background) }} contentContainerStyle={{ padding: 8, gap: 8 }}>
          <WorkoutButton title="Close" onPress={() => setDetailExercise(null)} />
          <WorkoutPlanExerciseCard exercise={detailExercise} disabled={busy} swapDisabled={!!plan.hasUnknownHealthRestrictions}
            onInfo={() => { setDetailExercise(null); openExerciseOverlay('info', detailExercise); }}
            onEdit={() => { setDetailExercise(null); openExerciseOverlay('edit', detailExercise); }}
            onSwap={detailExercise.stage === 'strength' || detailExercise.stage === 'warmup'
              ? () => { setDetailExercise(null); openExerciseOverlay(detailExercise.stage === 'warmup' ? 'warmup-swap' : 'swap', detailExercise); } : undefined} />
        </ScrollView>
      </View>
    </Modal>}
    {plan.customTemplate && editing && owner && (editing.stage === 'warmup' || editing.stage === 'strength') && <WorkoutSessionExerciseEditor
      key={editing.id} owner={owner} stage={editing.stage} muscle={editing.muscle} customOnly initialExercise={editing}
      onClose={closeExerciseOverlay} onSave={async draft => { await applyAndSaveExercise({ ...draft, addedDuringSession: editing.addedDuringSession }); }}
      onDelete={!creating ? () => Alert.alert('Delete exercise?', 'Remove this exercise from your plan?', [
        { text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => {
          change({ ...plan, exercises: plan.exercises.filter(item => item.id !== editing.id) }); closeExerciseOverlay();
        } },
      ]) : undefined} />}
    {((!plan.customTemplate && editing?.stage === 'warmup') || editing?.stage === 'cooldown' || editing?.stage === 'cardio') && <WarmupExerciseEditor key={`${owner}:${editing.id}`} owner={owner} exercise={editing}
      startWithLibraryOpen={exerciseOverlay?.kind === 'warmup-swap'}
      availableEquipment={plan.availableEquipment} healthRestrictions={plan.healthRestrictions}
      onDelete={!creating ? () => Alert.alert(`Delete ${editing.stage === 'cardio' ? 'cardio' : editing.stage === 'warmup' ? 'warm-up' : 'cool-down'}?`, 'Remove this from your plan?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => {
          change({ ...plan, exercises: plan.exercises.filter(value => value.id !== editing.id) }); closeExerciseOverlay();
        } },
      ]) : undefined}
      onCancel={() => { if (!saving.current) closeExerciseOverlay(); }} onSave={applyAndSaveExercise} />}
    {swapping && <WorkoutSwapPicker exercise={swapping} availableEquipment={plan.availableEquipment} healthRestrictions={plan.healthRestrictions}
      equipmentSelectionRequired={plan.customTemplate === true || plan.availableEquipment === undefined}
      busy={busy}
      onClose={closeExerciseOverlay} onSelect={async (draft, selectedEquipment) => {
        const current = plan.exercises.find(value => value.id === swapping.id);
        if (!owner || !focused || !mounted.current || saving.current || !loaded || plan.hasUnknownHealthRestrictions || !current || !draft.libraryId
          || overlayRef.current?.kind !== 'swap' || overlayRef.current.exercise.id !== current.id) {
          throw new Error('This exercise is no longer ready to swap. Reopen the workout and try again.');
        }
        const availableEquipment = normalizeSwapEquipment(plan.customTemplate === true || plan.availableEquipment === undefined
          ? selectedEquipment : plan.availableEquipment);
        const replacement = applyExerciseSwap(current, draft.libraryId, availableEquipment, plan.healthRestrictions,
          { sets: draft.sets, restSeconds: draft.restSeconds });
        const next = { ...plan, availableEquipment,
          exercises: plan.exercises.map(value => value.id === current.id ? replacement : value) };
        saving.current = true; setBusy(true);
        try {
          const saved = await saveWorkoutPlan(owner, next, { requireWeights: false });
          if (mounted.current) { setPlan(saved); setHasSaved(true); setDirty(false); setError(''); closeExerciseOverlay(); }
        } finally { saving.current = false; if (mounted.current) setBusy(false); }
      }} />}
    {!plan.customTemplate && editing && editing.stage !== 'warmup' && editing.stage !== 'cooldown' && editing.stage !== 'cardio' && owner && <ExerciseEditor owner={owner} key={editing.id} exercise={editing}
      muscles={creating && editing.muscle.trim()
        ? [...(MUSCLE_FOCUS_OPTIONS.find(option => (option.muscles as readonly string[]).includes(editing.muscle))?.muscles ?? [editing.muscle])]
        : exerciseMuscles} availableEquipment={plan.customTemplate && creating ? undefined : plan.availableEquipment} savedExercises={savedExercises}
      healthRestrictions={plan.healthRestrictions}
      graphicalLibrary={plan.customTemplate === true && creating} initialLibraryEquipment={plan.availableEquipment}
      onDelete={!creating ? () => Alert.alert('Delete exercise?', `Remove “${editing.name}” from your plan?`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => {
          change({ ...plan, exercises: plan.exercises.filter(value => value.id !== editing.id) }); closeExerciseOverlay();
        } },
      ]) : undefined}
      onCancel={() => { if (!saving.current) closeExerciseOverlay(); }} onSave={applyAndSaveExercise} />}
    {infoExercise && <WorkoutExerciseFormGuide exercise={infoExercise} active={focused} onClose={closeExerciseOverlay} />}
  </View>;
}

function ExerciseEditor({ owner, exercise, muscles, availableEquipment, savedExercises, healthRestrictions, graphicalLibrary = false, initialLibraryEquipment, onSave, onCancel, onDelete }: {
  exercise: WorkoutExercise; muscles: string[]; availableEquipment?: string[]; savedExercises: WorkoutExercise[];
  owner: string; healthRestrictions?: HealthRestrictionId[]; graphicalLibrary?: boolean; initialLibraryEquipment?: readonly string[];
  onSave: (exercise: WorkoutExercise, selectedEquipment?: readonly string[]) => void | Promise<void>; onCancel: () => void; onDelete?: () => void;
}) {
  const addingExercise = !exercise.name.trim();
  const [draft, setDraft] = useState<WorkoutExercise>(() => {
    const initial = JSON.parse(JSON.stringify(exercise)) as WorkoutExercise;
    if (addingExercise) initial.video = null;
    if (!initial.muscle.trim()) initial.muscle = muscles.length === 1 ? muscles[0] : 'Full body';
    if (!initial.name.trim() && !initial.libraryId && availableEquipment?.length) {
      const primary = availableEquipment.filter(item => !['Bench', 'Exercise mat'].includes(item));
      initial.equipment = primary.includes('Bodyweight') ? 'Bodyweight' : primary[0] ?? 'Bodyweight';
      initial.sets = initial.sets.map(set => ({ ...set, basis: initial.equipment === 'Bodyweight' ? 'bodyweight' : 'unspecified' }));
    }
    if (!initial.name.trim() && (initial.stage === 'cardio' || initial.stage === 'cooldown')) {
      const preferences = parseWorkoutPreferences(undefined, healthRestrictions);
      const avoided = avoidedMovementTags(preferences.healthRestrictions);
      const options = initial.stage === 'cardio' ? CARDIO_EXERCISE_TEMPLATES : COOLDOWN_EXERCISE_TEMPLATES;
      const template = !preferences.hasUnknownHealthRestrictions
        ? options.find(item => movementProfileAllows(getMovementProfile(item.id), avoided)
          && (availableEquipment === undefined || (getMovementProfile(item.id)?.requiredEquipment ?? []).every(required => required === 'Bodyweight' || availableEquipment.includes(required)))) : undefined;
      if (template) {
        initial.libraryId = template.id; initial.name = template.name; initial.description = template.description;
        initial.muscle = template.muscle; initial.equipment = template.equipment;
        initial.sets = initial.sets.map(set => ({ ...set, reps: null, seconds: set.seconds ?? 30, weight: null, basis: 'bodyweight' }));
      }
    }
    if (!exerciseTracksWeight(initial)) initial.sets = initial.sets.map(set => ({ ...set, weight: null, basis: 'bodyweight' }));
    return initial;
  });
  const preferences = parseWorkoutPreferences(undefined, healthRestrictions);
  const avoided = avoidedMovementTags(preferences.healthRestrictions);
  const stageTemplates = draft.stage === 'cardio' ? CARDIO_EXERCISE_TEMPLATES
    : draft.stage === 'cooldown' ? COOLDOWN_EXERCISE_TEMPLATES : EXERCISE_TEMPLATES.filter(item => exerciseTemplateMatchesMuscle(item, muscles));
  const exerciseTemplates = stageTemplates.filter(item => {
    const profile = getMovementProfile(item.id);
    return !preferences.hasUnknownHealthRestrictions && movementProfileAllows(profile, avoided)
      && (item.equipment === 'Bodyweight' || availableEquipment === undefined || availableEquipment.includes(item.equipment))
      && (availableEquipment === undefined || (profile?.requiredEquipment ?? []).every(required => required === 'Bodyweight' || availableEquipment.includes(required)));
  });
  const reusableExercises = savedExercises.filter(item => item.stage === draft.stage && (draft.stage !== 'strength' || muscles.includes(item.muscle)));
  const [exerciseSearch, setExerciseSearch] = useState('');
  const matchingTemplates = exerciseTemplates.filter(item => !exerciseSearch.trim()
    || `${item.name} ${item.equipment}`.toLocaleLowerCase().includes(exerciseSearch.trim().toLocaleLowerCase()));
  const [error, setError] = useState('');
  const [templates, setTemplates] = useState(!exercise.name.trim() && (exercise.stage === 'cardio' || exercise.stage === 'cooldown'));
  const [selectedEquipment, setSelectedEquipment] = useState<string[] | undefined>(undefined);
  const [customDetails, setCustomDetails] = useState(false);
  const [choosingEquipment, setChoosingEquipment] = useState(false);
  const [savedPickerOpen, setSavedPickerOpen] = useState(false);
  const s = useThemedStyles(workoutStyles); const color = useAppThemeColor(); const insets = useSafeAreaInsets();
  const close = () => {
    if (applyLock.current) return;
    Alert.alert('Discard exercise edits?', 'Return to your workout without applying these edits.', [{ text: 'Keep editing', style: 'cancel' }, { text: 'Discard', style: 'destructive', onPress: onCancel }]);
  };
  const equipmentKey = (value: string) => value.trim().toLowerCase() === 'adjustable bench' ? 'bench' : canonicalMoveKitEquipment(value).toLowerCase();
  const fitsEquipment = (item: MoveKitExercise, values: readonly string[]) => {
    const keys = new Set(normalizeSwapEquipment(values).map(equipmentKey));
    return [item.equipment, ...item.requiredEquipment, ...(getMovementProfile(item.id)?.requiredEquipment ?? [])].every(value => keys.has(equipmentKey(value)));
  };
  const libraryChoices = graphicalLibrary && selectedEquipment !== undefined
    ? exerciseTemplates.filter(item => fitsEquipment(item, selectedEquipment)) : [];
  const fitsSavedEquipment = (item: WorkoutExercise, values: readonly string[]) => {
    const keys = new Set(normalizeSwapEquipment(values).map(equipmentKey));
    // Saved custom names and edited labels may still resolve to a library demo.
    // Its support kit, actual primary muscles and movement filters still apply.
    const resolved = resolveMoveKitExercise(item);
    if (resolved && (resolved.stage !== item.stage || !exerciseTemplateMatchesMuscle(resolved, muscles)
      || preferences.hasUnknownHealthRestrictions || !movementProfileAllows(getMovementProfile(resolved.id), avoided))) return false;
    return [item.equipment, ...(resolved?.requiredEquipment ?? []),
      ...(getMovementProfile(resolved?.id ?? item.libraryId)?.requiredEquipment ?? [])].every(value => keys.has(equipmentKey(value)));
  };
  const reusableChoices = graphicalLibrary && selectedEquipment !== undefined
    ? reusableExercises.filter(item => fitsSavedEquipment(item, selectedEquipment)) : reusableExercises;
  const chooseTemplate = (item: MoveKitExercise) => {
    setDraft(old => ({ ...old, libraryId: item.id, name: item.name, imageUri: undefined, video: null,
      muscle: muscles.find(muscle => item.primaryMuscles.includes(muscle)) ?? item.muscle, equipment: item.equipment, description: item.description,
      sets: old.sets.map(set => ({ ...set, ...(TIMED_EXERCISE_IDS.has(item.id) ? { reps: null, seconds: set.seconds ?? 30 } : { reps: set.reps ?? 10, seconds: null }),
        weight: null, basis: exerciseTracksWeight({ stage: old.stage, name: item.name, libraryId: item.id, equipment: item.equipment }) ? 'unspecified' : 'bodyweight' })) }));
    setTemplates(false); setError('');
  };
  const applyEquipment = (values: string[]) => {
    const equipment = normalizeSwapEquipment(values);
    setSelectedEquipment(equipment); setChoosingEquipment(false); setError('');
    const selected = exerciseTemplates.find(item => item.id === draft.libraryId);
    if (selected ? !fitsEquipment(selected, equipment) : !!draft.name.trim() && !fitsSavedEquipment(draft, equipment)) {
      setDraft(current => ({ ...current, libraryId: undefined, name: '', description: '', equipment: 'Bodyweight',
        sets: current.sets.map(set => ({ ...set, reps: 10, seconds: null, weight: null, basis: 'bodyweight' })) }));
      setError('Your equipment changed. Choose another exercise before saving.');
    } else if (!draft.name.trim()) {
      setDraft(current => ({ ...current, equipment: 'Bodyweight', sets: current.sets.map(set => ({ ...set, weight: null, basis: 'bodyweight' })) }));
    }
  };
  const applyExerciseDraft = async (candidate: WorkoutExercise) => {
    // Editing sets preserves legacy media; new exercises cannot inherit external links.
    const video = addingExercise ? null : exercise.video;
    const result = { ...candidate, video, name: candidate.name.trim(), description: candidate.description.trim() };
    if (graphicalLibrary && selectedEquipment === undefined) throw new Error('Choose your equipment first.');
    if (graphicalLibrary && result.libraryId && !libraryChoices.some(item => item.id === result.libraryId)) {
      throw new Error('Choose an exercise that matches this muscle group and your selected equipment.');
    }
    if (graphicalLibrary && selectedEquipment && !fitsSavedEquipment(result, selectedEquipment)) {
      throw new Error('Choose an exercise that matches this muscle group, equipment and movement preferences.');
    }
    if (graphicalLibrary) {
      const resolved = resolveMoveKitExercise(result);
      if (resolved) {
        // Preserve the reviewed display name/targets while retaining its exact
        // demo identity and supporting equipment after a label-only edit.
        result.libraryId = resolved.id;
        result.muscle = muscles.find(muscle => resolved.primaryMuscles.includes(muscle))!;
        result.equipment = resolved.equipment;
      }
    }
    if (result.guidedRoutine && (result.libraryId !== exercise.libraryId || getGuidedMovementSeconds(result) === null)) result.guidedRoutine = undefined;
    validatePlan({ ...emptyPlan(), name: 'Exercise validation', exercises: [result] }, { requireWeights: false });
    await onSave(result, graphicalLibrary ? selectedEquipment : undefined);
  };
  const [applying, setApplying] = useState(false);
  const applyLock = useRef(false);
  const save = async () => {
    if (applyLock.current) return;
    applyLock.current = true; setApplying(true);
    try { await applyExerciseDraft(draft); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Check the exercise details.'); }
    finally { applyLock.current = false; setApplying(false); }
  };
  const dismiss = graphicalLibrary && choosingEquipment ? () => setChoosingEquipment(false)
    : graphicalLibrary && templates ? () => setTemplates(false) : close;
  if (customDetails) return <WorkoutSessionExerciseEditor owner={owner} stage="strength" muscle={draft.muscle}
    customOnly initialExercise={draft} healthRestrictions={healthRestrictions} onClose={() => setCustomDetails(false)}
    onSave={async custom => { await onSave({ ...custom, id: exercise.id, addedDuringSession: exercise.addedDuringSession }); }} />;
  return <Modal animationType="slide" onRequestClose={dismiss}><KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[s.screen, { paddingTop: insets.top }]}>
    <View pointerEvents={applying ? 'none' : 'auto'} style={{ flex: 1 }}>
    {graphicalLibrary && choosingEquipment ? <WorkoutEquipmentSelector embedded alwaysIncludeBodyweight
      selected={selectedEquipment ?? initialLibraryEquipment ?? []} onClose={() => setChoosingEquipment(false)} onApply={applyEquipment} />
      : graphicalLibrary && templates && selectedEquipment !== undefined ? <WorkoutExerciseLibraryPicker options={libraryChoices} muscles={muscles} equipment={selectedEquipment}
        onSelect={chooseTemplate} onEquipment={() => setChoosingEquipment(true)} onClose={() => setTemplates(false)} /> : <>
    <View style={s.header}><WorkoutButton title="Cancel" onPress={close} /><Text style={s.title}>Exercise details</Text></View>
    <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
      {graphicalLibrary && <View style={s.card}>
        <Text style={s.heading}>1. Choose equipment</Text>
        <WorkoutButton title={selectedEquipment === undefined ? 'Choose equipment' : 'Change equipment'} onPress={() => setChoosingEquipment(true)} />
        <Text style={s.muted}>{selectedEquipment?.join(' · ') ?? 'Select the equipment you will use. Bodyweight is always included.'}</Text>
        <WorkoutButton title="Custom equipment · add your own exercise" onPress={() => { setChoosingEquipment(false); setCustomDetails(true); }} />
        <Text style={s.heading}>2. Choose an exercise</Text>
        <WorkoutButton title="Choose an exercise template" disabled={selectedEquipment === undefined} onPress={() => { setSavedPickerOpen(false); setTemplates(true); }} />
        <WorkoutButton title="Add your own exercise details" disabled={selectedEquipment === undefined} onPress={() => setCustomDetails(true)} />
        <Text style={s.muted}>{selectedEquipment === undefined ? 'Choose equipment first to see exercises for this muscle group.' : `Visual choices for ${muscles.join(', ')} and your selected equipment.`}</Text>
      </View>}
      {(!graphicalLibrary || selectedEquipment !== undefined) && <>
      {draft.stage === 'strength' && <WorkoutExerciseHeading exercise={draft} showInstructions={false} />}
      {addingExercise && !!reusableChoices.length && <>
        <WorkoutButton title={savedPickerOpen ? 'Hide my saved exercises' : 'Use an exercise from my plans'} onPress={() => setSavedPickerOpen(value => !value)} />
        {savedPickerOpen && <View style={s.card}>
          <Text style={s.muted}>Choose one to reuse its name, equipment, instructions, and set setup. Review the targets before applying.</Text>
          {reusableChoices.map(item => <WorkoutButton key={`${item.id}:${item.name}`} title={`${item.name} · ${item.equipment}`}
            onPress={() => {
              const nextMuscle = muscles.includes(item.muscle) ? item.muscle : muscles[0] ?? item.muscle;
              const copied = JSON.parse(JSON.stringify(item)) as WorkoutExercise;
              setDraft({ ...copied, video: null, id: draft.id, muscle: nextMuscle, sets: copied.sets.map(set => ({ ...set, id: newId() })) });
              setError(''); setSavedPickerOpen(false); setTemplates(false);
            }} />)}
        </View>}
      </>}
      {!graphicalLibrary && addingExercise && (draft.stage !== 'strength' || !draft.name.trim()) && <WorkoutButton title={templates ? 'Hide exercise choices' : draft.stage === 'cardio' ? 'Choose a cardio exercise' : draft.stage === 'cooldown' ? 'Choose a cooldown exercise' : 'Choose an exercise template'} onPress={() => setTemplates(!templates)} />}
      {!graphicalLibrary && addingExercise && templates && <View style={s.card}><Text style={s.muted}>Choose a library exercise for {muscles.join(', ')}. Review and set your own targets.</Text>
        <TextInput accessibilityLabel="Search exercise templates" placeholder="Search exercises or equipment" placeholderTextColor={color(Colors.textSecondary)}
          value={exerciseSearch} onChangeText={setExerciseSearch} maxLength={120} style={s.input} />
        <Text style={s.muted}>{matchingTemplates.length} matching {matchingTemplates.length === 1 ? 'exercise' : 'exercises'}</Text>
        {!matchingTemplates.length && <Text style={s.muted}>{exerciseTemplates.length ? 'No exercises match your search.' : 'No library exercise matches this muscle group and your workout preferences. Enter your exercise below.'}</Text>}
        {matchingTemplates.map(item => <WorkoutButton key={item.id} title={`${item.name} · ${item.equipment}`} onPress={() => {
        setDraft(old => ({ ...old, libraryId: item.id, name: item.name,
          muscle: muscles.find(muscle => item.primaryMuscles.includes(muscle)) ?? item.muscle, equipment: item.equipment,
          ...('description' in item && typeof item.description === 'string' ? { description: item.description } : {}),
          sets: old.sets.map(set => ({ ...set, ...(old.stage === 'cardio' || old.stage === 'cooldown' || TIMED_EXERCISE_IDS.has(item.id) ? { reps: null, seconds: set.seconds ?? 30 } : { reps: set.reps ?? 10, seconds: null }), weight: null, basis: exerciseTracksWeight({ stage: old.stage, name: item.name, libraryId: item.id, equipment: item.equipment }) ? 'unspecified' : 'bodyweight' })) })); setTemplates(false);
      }} />)}</View>}
      {!exercise.name.trim() ? <><Text style={s.label}>Exercise name</Text><TextInput accessibilityLabel="Exercise name" value={draft.name} maxLength={120} style={s.input} onChangeText={name => {
        setDraft(current => {
          // Whitespace and known aliases still describe the same catalog demo.
          // Keep its target type rather than changing a carry/hold into reps.
          const resolved = graphicalLibrary ? resolveMoveKitExercise({ name, equipment: current.equipment }) : undefined;
          const next = { ...current, name, libraryId: resolved?.id };
          const nextTimed = exerciseUsesTimedSets(next);
          const currentTimed = exerciseUsesTimedSets(current);
          const basis = graphicalLibrary && exerciseTracksWeight(next) ? 'unspecified' as const : 'bodyweight' as const;
          return { ...next, sets: currentTimed === nextTimed ? current.sets : current.sets.map(set => ({ ...set,
            reps: nextTimed ? null : set.reps ?? 10, seconds: nextTimed ? set.seconds ?? 30 : null, weight: null, basis })) };
        });
      }} /></>
        : draft.stage !== 'strength' ? <><Text style={s.label}>Exercise name</Text><Text style={s.label}>{draft.name}</Text></> : null}
      {addingExercise && draft.stage === 'strength' && !draft.libraryId && <>
        <Text style={s.label}>Equipment</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 6 }}>
          {[...new Set([...(graphicalLibrary ? selectedEquipment ?? [] : EQUIPMENT), draft.equipment])].filter(Boolean).map(equipment => <TouchableOpacity key={equipment} accessibilityRole="radio"
            accessibilityLabel={`Equipment: ${equipment}`} accessibilityState={{ checked: draft.equipment === equipment }}
            onPress={() => setDraft(current => {
              const next = { ...current, equipment };
              const weighted = exerciseTracksWeight(next);
              return { ...next, sets: current.sets.map(set => ({ ...set, weight: weighted ? set.weight : null,
                basis: weighted ? set.basis === 'bodyweight' ? 'unspecified' : set.basis : 'bodyweight' })) };
            })}
            style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 10, borderWidth: 1,
              borderColor: color(Colors.border), backgroundColor: color(draft.equipment === equipment ? Colors.primary : Colors.surface) }}>
            <Text style={{ fontSize: 12, fontWeight: '700', color: draft.equipment === equipment ? '#FFFFFF' : color(Colors.text) }}>{equipment}</Text>
          </TouchableOpacity>)}
        </ScrollView>
      </>}
      {!!startingLoadNote(draft) && <Text style={s.muted}>{startingLoadNote(draft)}</Text>}
      {draft.stage !== 'cooldown' && (draft.stage === 'strength' ? <PlannedSetRows sets={draft.sets} defaultRestSeconds={draft.restSeconds} allowWeight={exerciseTracksWeight(draft)} timed={exerciseUsesTimedSets(draft)} onChange={sets => setDraft({ ...draft, sets })} /> : <>
      <Text style={s.heading}>Planned sets</Text>
      {draft.sets.map((set, index) => <View key={set.id} style={s.card}><Text style={s.label}>Set {index + 1}</Text><SetEditor label={`Planned set ${index + 1}`} value={set} onChange={value => setDraft({ ...draft, sets: draft.sets.map(item => item.id === set.id ? { ...item, ...value } : item) })} />
        <Text style={s.label}>Rest after this set (seconds)</Text><TextInput accessibilityLabel={`Set ${index + 1} rest seconds`} keyboardType="number-pad"
          value={set.restSeconds === undefined || Number.isNaN(set.restSeconds) ? '' : String(set.restSeconds)}
          placeholder={`${draft.restSeconds} (default)`} placeholderTextColor={color(Colors.textSecondary)} style={s.input}
          onChangeText={text => setDraft({ ...draft, sets: draft.sets.map(item => item.id === set.id ? { ...item, restSeconds: text.trim() ? readNumber(text) ?? NaN : undefined } : item) })} />
        <WorkoutButton title="Remove set" disabled={draft.sets.length === 1} onPress={() => setDraft({ ...draft, sets: draft.sets.filter(item => item.id !== set.id) })} />
      </View>)}
      <WorkoutButton title="+ Add set" primary disabled={draft.sets.length >= 20} onPress={() => setDraft({ ...draft, sets: [...draft.sets, { ...draft.sets[draft.sets.length - 1], id: newId() }] })} />
      <Text style={s.label}>Default rest (seconds)</Text><Text style={s.muted}>Used when a set has no individual rest value.</Text><TextInput accessibilityLabel="Default rest seconds" keyboardType="number-pad" value={Number.isNaN(draft.restSeconds) ? '' : String(draft.restSeconds)} style={s.input} onChangeText={text => setDraft({ ...draft, restSeconds: text.trim() ? readNumber(text) ?? NaN : 0 })} />
      </>)}
      {addingExercise && !draft.libraryId && <><Text style={s.label}>Your instructions or notes</Text><TextInput accessibilityLabel="Exercise instructions" multiline value={draft.description} maxLength={2000} style={[s.input, s.note]} onChangeText={description => setDraft({ ...draft, description })} /></>}
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      {onDelete && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Delete ${exercise.name}`} onPress={onDelete}
        style={[s.button, { flexDirection: 'row', gap: 8, borderColor: color(Colors.primaryLight) }]}>
        <Ionicons accessible={false} name="trash-outline" size={20} color={color(Colors.primaryLight)} />
        <Text style={s.error}>Delete exercise</Text>
      </TouchableOpacity>}
      </>}
      <View style={{ height: Spacing.md }} />
    </ScrollView>
    {(!graphicalLibrary || selectedEquipment !== undefined) && <WorkoutActionFooter>
      <WorkoutButton title={applying ? 'Saving…' : 'Apply exercise'} disabled={applying} primary onPress={() => void save()} />
    </WorkoutActionFooter>}
    </>}
    </View>
  </KeyboardAvoidingView></Modal>;
}

