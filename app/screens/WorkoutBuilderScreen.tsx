import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Clipboard, KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePreventRemove, useNavigation, useIsFocused } from '@react-navigation/native';
import { useAuth } from '@/src/auth/AuthProvider';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { Colors, Spacing } from '@/src/theme';
import { HomeButton } from '@/components/HomeButton';
import { SetEditor, WorkoutButton, workoutStyles } from '@/components/workouts/WorkoutUi';
import { WorkoutVideoReference } from '@/components/workouts/WorkoutVideoReference';
import { WorkoutVideoSuggestions } from '@/components/workouts/WorkoutVideoSuggestions';
import { WorkoutWeekdayPicker } from '@/components/workouts/WorkoutWeekdayPicker';
import { WarmupExerciseEditor } from '@/components/workouts/WarmupExerciseEditor';
import { WorkoutIconButton } from '@/components/workouts/WorkoutIconButton';
import { WorkoutMuscleImage } from '@/components/workouts/WorkoutMuscleImage';
import { PlannedSetRows } from '@/components/workouts/PlannedSetRows';
import { COOLDOWN_EXERCISE_TEMPLATES } from '@/src/workouts/cooldowns';
import { ExerciseVoiceNote } from '@/components/workouts/ExerciseVoiceNote';
import { WorkoutExerciseHeading } from '@/components/workouts/WorkoutExerciseHeading';
import { WorkoutSwapPicker } from '@/components/workouts/WorkoutSwapPicker';
import { AREAS, EQUIPMENT, STAGES, emptyPlan, newExercise, newId, readNumber, validReference, validatePlan } from '@/src/workouts/domain';
import { EXERCISE_TEMPLATES, TIMED_EXERCISE_IDS, exerciseTemplateMatchesMuscle } from '@/src/workouts/exercises';
import { exerciseTracksWeight, exerciseUsesTimedSets } from '@/src/workouts/setRules';
import { parseWorkoutSetup } from '@/src/workouts/setup';
import { createRecommendedWorkout } from '@/src/workouts/recommendations';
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
  // Generate a new draft once. Editing a saved plan or re-rendering never
  // regenerates exercises, identities, set targets, or the user's video links.
  const [plan, setPlan] = useState<WorkoutPlan>(() => {
    if (id) return emptyPlan();
    const setup = { ...parseWorkoutSetup(location, minutes, intensity, equipment, cardio, restrictions), ...parseWorkoutFocus(setupArea, setupMuscles) };
    const selectedDay = typeof day === 'string' && /^[0-6]$/.test(day) ? Number(day) : new Date().getDay();
    const name = `${setup.targetMinutes} min ${setup.location === 'gym' ? 'Gym' : 'Home'} · ${AREAS.find(option => option.id === setup.area)?.label ?? 'Full body'} workout`;
    const draft = recommend === '1' ? createRecommendedWorkout(setup).plan : { ...emptyPlan(), ...setup };
    return { ...draft, ...(template === '1' ? { customTemplate: true, targetMinutes: undefined } : {}), name: template === '1' ? `${AREAS.find(option => option.id === setup.area)?.label ?? 'Full body'} workout template` : name, weekdays: [selectedDay] };
  });
  const [savedExercises, setSavedExercises] = useState<WorkoutExercise[]>([]);
  const [hasSaved, setHasSaved] = useState(false);
  const [loading, setLoading] = useState(!!id);
  const [loaded, setLoaded] = useState(!id); const [loadAttempt, setLoadAttempt] = useState(0);
  const focused = useIsFocused();
  const [busy, setBusy] = useState(false); const [dirty, setDirty] = useState(!id && recommend === '1'); const [error, setError] = useState('');
  const [editing, setEditing] = useState<WorkoutExercise | null>(null); const [creating, setCreating] = useState(false);
  const [swapping, setSwapping] = useState<WorkoutExercise | null>(null);
  const saving = useRef(false);
  const allowLeave = useRef(false);
  const mounted = useRef(true);
  const templateSaveStarted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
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
        router.dismissTo({ pathname: '/screens/WorkoutPlannerScreen', params: { day: String(saved.weekdays[0] ?? new Date().getDay()), selection: String(Date.now()) } });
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
  const preferenceConflicts = plan.hasUnknownHealthRestrictions ? [] : getWorkoutPreferenceConflicts(plan);
  const exerciseMuscles = selectedMuscles.length
    ? [...new Set(MUSCLE_FOCUS_OPTIONS.filter(option => selectedMuscles.includes(option.id)).flatMap(option => [...option.muscles]))]
    : AREAS.find(area => area.id === plan.area)!.muscles;
  const applyAndSaveExercise = async (exercise: WorkoutExercise) => {
    if (!owner || saving.current || !loaded) throw new Error('Please wait until your workout is ready.');
    // A swap renews the draft's identity. Replace the original card being
    // edited, rather than looking for the replacement ID in the saved plan.
    const originalId = editing?.id ?? exercise.id;
    if (!creating && !plan.exercises.some(value => value.id === originalId)) throw new Error('This exercise is no longer in your plan. Reopen the workout and try again.');
    const next = { ...plan,
      ...(exercise.stage === 'strength' ? { availableEquipment: [...new Set([...(plan.availableEquipment ?? []), exercise.equipment, ...(getMovementProfile(exercise.libraryId)?.requiredEquipment ?? [])])] } : {}),
      exercises: creating ? [...plan.exercises, exercise] : plan.exercises.map(value => value.id === originalId ? exercise : value),
    };
    saving.current = true; setBusy(true);
    try {
      const saved = await saveWorkoutPlan(owner, next, { requireWeights: false });
      if (mounted.current) {
        setPlan(saved); setHasSaved(true); setDirty(false); setError(''); setEditing(null);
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
      router.dismissTo({ pathname: '/screens/WorkoutPlannerScreen', params: { day: String(saved.weekdays[0] ?? new Date().getDay()), selection: String(Date.now()) } });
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
      </View> : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
      <View style={s.card}>
        <Text style={s.muted}>{id ? 'Your workout plan' : plan.customTemplate ? 'Fill in one exercise for each selected muscle group. Add your own names, videos, sets and weights.' : 'Here are your suggested workouts.'}</Text>
        <TextInput accessibilityLabel="Workout name" editable={!busy} value={plan.name} maxLength={120} multiline
          placeholder="My workout plan" placeholderTextColor={color(Colors.textSecondary)}
          style={[s.heading, { minHeight: 44, paddingVertical: 4 }]} onChangeText={name => change({ ...plan, name })} />
      </View>
      {!!plan.hasUnknownHealthRestrictions && <View style={s.card}><Text accessibilityRole="alert" style={s.error}>Some restriction choices could not be read. Restart setup and review your restrictions before generating a workout.</Text><WorkoutButton title="Restart setup" onPress={() => router.replace('/screens/CreateWorkoutScreen')} /></View>}
      {!plan.exercises.length && <Text style={s.error}>{plan.customTemplate ? 'Choose a muscle-group box below to add your first exercise.' : 'No exercises match these choices. Add an exercise or restart setup.'}</Text>}
      {STAGES.map(stage => <View key={stage.id} style={['strength', 'warmup', 'cooldown', 'cardio'].includes(stage.id) ? s.section : s.card}><Text style={s.heading}>{stage.id === 'strength' ? 'Strength Training' : stage.label}</Text>
        <Text style={s.muted}>{stage.id === 'strength' ? 'Choose muscle groups and add each exercise in the order you want to perform it.' : 'Choose an exercise from the library, or add your own video.'}</Text>
        {stage.id === 'strength' && plan.customTemplate && MUSCLE_FOCUS_OPTIONS.filter(option => plan.targetMuscles?.includes(option.id)
          && !plan.exercises.some(exercise => exercise.stage === 'strength' && (option.muscles as readonly string[]).includes(exercise.muscle))).map(option =>
          <View key={`slot:${option.id}`} style={[s.card, { flexDirection: 'row', alignItems: 'center', gap: 12 }]}>
            <View style={{ flex: 1, gap: 8 }}><Text style={s.heading}>{option.label}</Text><Text style={s.muted}>Add your exercise name, video and set details.</Text>
              <WorkoutButton title="Add details" disabled={busy} onPress={() => {
                const exercise = newExercise('strength');
                setCreating(true); setEditing({ ...exercise, muscle: option.muscles[0], equipment: plan.availableEquipment?.[0] ?? 'Other',
                  sets: exercise.sets.map(set => ({ ...set, reps: null, seconds: null, basis: 'unspecified' })) });
              }} />
            </View><WorkoutMuscleImage muscle={option.muscles[0]} size={112} decorative />
          </View>)}
        {plan.exercises.filter(exercise => exercise.stage === stage.id).map((exercise, index) => <View key={exercise.id} style={[s.card, stage.id !== 'strength' && { backgroundColor: color(Colors.background) }]}>
          {stage.id === 'strength' ? <WorkoutExerciseHeading exercise={exercise} anatomyOnly={!!plan.customTemplate} number={index + 1} showSetDetails disabled={busy || !!plan.hasUnknownHealthRestrictions}
            onSwap={() => setSwapping(exercise)} editDisabled={busy} onEdit={() => { setCreating(false); setEditing(exercise); }} /> : <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1, gap: 4 }}><Text style={s.label}>{exercise.name || stage.label}</Text>
                <Text style={s.muted}>{exercise.equipment}</Text></View>
              <WorkoutMuscleImage muscle={exercise.muscle || 'Full body'} exercise={exercise} size={72} decorative />
            </View>}
          {exercise.video && <WorkoutVideoReference url={exercise.video.url} title={exercise.name} compact unframed={stage.id === 'warmup' || stage.id === 'cooldown' || stage.id === 'cardio'} disabled={busy} />}
          {stage.id !== 'strength' && <View style={[s.actions, ['warmup', 'cooldown', 'cardio'].includes(stage.id) && { justifyContent: 'flex-end' }]}>
            {['warmup', 'cooldown', 'cardio'].includes(stage.id) ? <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Edit ${stage.id === 'cardio' ? 'cardio' : stage.id === 'warmup' ? 'warm-up' : 'cool-down'}`}
              accessibilityState={{ disabled: busy }} disabled={busy} onPress={() => { setCreating(false); setEditing(exercise); }}
              style={[s.exerciseEdit, busy && s.disabled]}>
              <Ionicons accessible={false} name="create-outline" size={22} color={color(Colors.primaryLight)} />
              <Text style={s.exerciseEditLabel}>Edit</Text>
            </TouchableOpacity> : <WorkoutButton title="Edit" disabled={busy} onPress={() => { setCreating(false); setEditing(exercise); }} />}
            {!['warmup', 'cooldown', 'cardio'].includes(stage.id) && <WorkoutIconButton icon="trash-outline" label={`Delete ${exercise.name}`} disabled={busy} destructive
              onPress={() => Alert.alert('Delete exercise?', `Remove “${exercise.name}” from your plan?`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => change({ ...plan, exercises: plan.exercises.filter(value => value.id !== exercise.id) }) }])} />}
          </View>}
        </View>)}
        {(!['warmup', 'cooldown', 'cardio'].includes(stage.id) || !plan.exercises.some(exercise => exercise.stage === stage.id)) &&
          <WorkoutButton title={`Add ${stage.id === 'strength' ? 'exercise' : stage.label.toLowerCase()}`} disabled={busy || plan.exercises.length >= 100} onPress={() => { setCreating(true); setEditing(newExercise(stage.id)); }} />}
      </View>)}
      {!!preferenceConflicts.length && <View style={s.card}>
        {preferenceConflicts.map((message, index) => <Text accessibilityRole="alert" key={index} style={s.error}>{message}</Text>)}
      </View>}
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      <Text style={s.label}>Repeat on these days</Text>
      {!!plan.exercises.length && <MoveKitWorkoutPreparation exercises={plan.exercises} active={loaded && !!owner && focused} autoStart={!id} />}
      <WorkoutWeekdayPicker value={plan.weekdays} disabled={busy} onChange={weekdays => change({ ...plan, weekdays })} />
      {!id && !plan.weekdays.length && <Text style={s.error}>Choose at least one day for your plan.</Text>}
      <WorkoutButton title={busy ? 'Saving…' : 'Save plan'} primary
        disabled={busy || (hasSaved && !dirty) || !!plan.hasUnknownHealthRestrictions || (!id && !plan.weekdays.length)} onPress={() => void save()} />
    </ScrollView>}
    {(editing?.stage === 'warmup' || editing?.stage === 'cooldown' || editing?.stage === 'cardio') && <WarmupExerciseEditor key={`${owner}:${editing.id}`} owner={owner} exercise={editing}
      availableEquipment={plan.availableEquipment} healthRestrictions={plan.healthRestrictions}
      onDelete={!creating ? () => Alert.alert(`Delete ${editing.stage === 'cardio' ? 'cardio' : editing.stage === 'warmup' ? 'warm-up' : 'cool-down'}?`, 'Remove this from your plan?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => {
          change({ ...plan, exercises: plan.exercises.filter(value => value.id !== editing.id) }); setEditing(null);
        } },
      ]) : undefined}
      onCancel={() => { if (!saving.current) setEditing(null); }} onSave={applyAndSaveExercise} />}
    {swapping && <WorkoutSwapPicker exercise={swapping} availableEquipment={plan.availableEquipment} healthRestrictions={plan.healthRestrictions}
      onClose={() => setSwapping(null)} onSelect={replacement => {
        change({ ...plan, availableEquipment: [...new Set([...(plan.availableEquipment ?? []), replacement.equipment, ...(getMovementProfile(replacement.libraryId)?.requiredEquipment ?? [])])], exercises: plan.exercises.map(value => value.id === swapping.id ? replacement : value) }); setSwapping(null);
      }} />}
    {editing && editing.stage !== 'warmup' && editing.stage !== 'cooldown' && editing.stage !== 'cardio' && owner && <ExerciseEditor key={editing.id} owner={owner} exercise={editing} muscles={exerciseMuscles} availableEquipment={plan.availableEquipment} savedExercises={savedExercises}
      healthRestrictions={plan.healthRestrictions} swappingDisabled={!!plan.hasUnknownHealthRestrictions}
      onDelete={!creating ? () => Alert.alert('Delete exercise?', `Remove “${editing.name}” from your plan?`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => {
          change({ ...plan, exercises: plan.exercises.filter(value => value.id !== editing.id) }); setEditing(null);
        } },
      ]) : undefined}
      onCancel={() => { if (!saving.current) setEditing(null); }} onSave={applyAndSaveExercise} />}
  </View>;
}

function ExerciseEditor({ owner, exercise, muscles, availableEquipment, savedExercises, healthRestrictions, swappingDisabled, onSave, onCancel, onDelete }: {
  owner: string; exercise: WorkoutExercise; muscles: string[]; availableEquipment?: string[]; savedExercises: WorkoutExercise[];
  healthRestrictions?: HealthRestrictionId[]; swappingDisabled?: boolean; onSave: (exercise: WorkoutExercise) => void | Promise<void>; onCancel: () => void; onDelete?: () => void;
}) {
  const [draft, setDraft] = useState<WorkoutExercise>(() => {
    const initial = JSON.parse(JSON.stringify(exercise)) as WorkoutExercise;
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
  const [url, setUrl] = useState(exercise.video?.url ?? '');
  const clipboardRequest = useRef(0); const readingClipboard = useRef(false); const editorMounted = useRef(true);
  useEffect(() => () => { editorMounted.current = false; clipboardRequest.current += 1; }, []);
  const pasteVideoUrl = async (explicit = false) => {
    if ((!explicit && url.trim()) || readingClipboard.current) return;
    readingClipboard.current = true;
    const request = ++clipboardRequest.current;
    try {
      const copied = (await Clipboard.getString()).trim();
      if (!copied) {
        if (explicit && editorMounted.current) setError('No link found on the clipboard. Copy a video link first, then tap Paste link.');
        return;
      }
      if (copied.length > 2000 || (!explicit && request !== clipboardRequest.current) || !editorMounted.current) return;
      const link = validReference(copied);
      setUrl(current => explicit || !current.trim() ? link : current);
      if (editorMounted.current) setError('');
    } catch (failure) {
      // Permission denial, non-URL text and an unavailable clipboard leave
      // the field untouched; native Paste and manual entry remain available.
      if (explicit && editorMounted.current) setError(failure instanceof Error ? failure.message : 'Could not paste this link. Copy the video URL and try again.');
    } finally { readingClipboard.current = false; }
  };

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
  const reusableExercises = savedExercises.filter(item => item.stage === draft.stage);
  const [error, setError] = useState('');
  const [templates, setTemplates] = useState(!exercise.name.trim() && (exercise.stage === 'cardio' || exercise.stage === 'cooldown'));
  const [savedPickerOpen, setSavedPickerOpen] = useState(false);
  const [voice, setVoice] = useState(false); const [swapping, setSwapping] = useState(false);
  const s = useThemedStyles(workoutStyles); const color = useAppThemeColor(); const insets = useSafeAreaInsets();
  const close = () => {
    if (applyLock.current) return;
    if (swapping) { setSwapping(false); return; }
    Alert.alert('Discard exercise edits?', 'Return to your workout without applying these edits.', [{ text: 'Keep editing', style: 'cancel' }, { text: 'Discard', style: 'destructive', onPress: onCancel }]);
  };
  const applyExerciseDraft = async (candidate: WorkoutExercise) => {
    const video = url.trim() ? {
      source: candidate.video?.url === url.trim() ? candidate.video.source : 'external' as const,
      url: validReference(url),
    } : null;
    const result = { ...candidate, video, name: candidate.name.trim(), description: candidate.description.trim() };
    if (result.guidedRoutine && (result.libraryId !== exercise.libraryId || getGuidedMovementSeconds(result) === null)) result.guidedRoutine = undefined;
    validatePlan({ ...emptyPlan(), name: 'Exercise validation', exercises: [result] }, { requireWeights: false });
    await onSave(result);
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
  return <Modal animationType="slide" onRequestClose={close}><KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[s.screen, { paddingTop: insets.top }]}>
    <View pointerEvents={applying ? 'none' : 'auto'} style={{ flex: 1 }} accessibilityElementsHidden={swapping} importantForAccessibility={swapping ? 'no-hide-descendants' : 'auto'}>
    <View style={s.header}><WorkoutButton title="Cancel" onPress={close} /><Text style={s.title}>Exercise details</Text></View>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
      {draft.stage === 'strength' && <WorkoutExerciseHeading exercise={draft} disabled={swappingDisabled}
        onSwap={draft.name.trim() ? () => setSwapping(true) : undefined} />}
      {!!reusableExercises.length && <>
        <WorkoutButton title={savedPickerOpen ? 'Hide my saved exercises' : 'Use an exercise from my plans'} onPress={() => setSavedPickerOpen(value => !value)} />
        {savedPickerOpen && <View style={s.card}>
          <Text style={s.muted}>Choose one to reuse its name, equipment, instructions, video, and set setup. You can edit everything before applying.</Text>
          {reusableExercises.map(item => <WorkoutButton key={`${item.id}:${item.name}`} title={`${item.name} · ${item.equipment}`}
            onPress={() => {
              const nextMuscle = muscles.includes(item.muscle) ? item.muscle : muscles[0] ?? item.muscle;
              const copied = JSON.parse(JSON.stringify(item)) as WorkoutExercise;
              setDraft({ ...copied, id: draft.id, muscle: nextMuscle, sets: copied.sets.map(set => ({ ...set, id: newId() })) });
              setUrl(item.video?.url ?? ''); setError(''); setSavedPickerOpen(false); setTemplates(false);
            }} />)}
        </View>}
      </>}
      {(draft.stage !== 'strength' || !draft.name.trim()) && <WorkoutButton title={templates ? 'Hide exercise choices' : draft.stage === 'cardio' ? 'Choose a cardio exercise' : draft.stage === 'cooldown' ? 'Choose a cooldown exercise' : 'Choose an exercise template'} onPress={() => setTemplates(!templates)} />}
      {templates && <View style={s.card}><Text style={s.muted}>Templates provide names and categories. Review and set your own targets.</Text>
        {!exerciseTemplates.length && <Text style={s.muted}>No template matches this focus yet. Enter your exercise below.</Text>}
        {exerciseTemplates.map(item => <WorkoutButton key={item.id} title={`${item.name} · ${item.equipment}`} onPress={() => {
        setDraft(old => ({ ...old, libraryId: item.id, name: item.name, muscle: item.muscle, equipment: item.equipment,
          ...('description' in item && typeof item.description === 'string' ? { description: item.description } : {}),
          sets: old.sets.map(set => ({ ...set, ...(old.stage === 'cardio' || old.stage === 'cooldown' || TIMED_EXERCISE_IDS.has(item.id) ? { reps: null, seconds: set.seconds ?? 30 } : { reps: set.reps ?? 10, seconds: null }), weight: null, basis: exerciseTracksWeight({ stage: old.stage, name: item.name, libraryId: item.id, equipment: item.equipment }) ? 'unspecified' : 'bodyweight' })) })); setTemplates(false);
      }} />)}</View>}
      {!exercise.name.trim() ? <><Text style={s.label}>Exercise name</Text><TextInput accessibilityLabel="Exercise name" value={draft.name} maxLength={120} style={s.input} onChangeText={name => {
        const nextTimed = exerciseUsesTimedSets({ name, libraryId: undefined });
        const currentTimed = exerciseUsesTimedSets(draft);
        setDraft(current => ({ ...current, name, libraryId: undefined, sets: currentTimed === nextTimed ? current.sets : current.sets.map(set => ({ ...set,
          reps: nextTimed ? null : set.reps ?? 10, seconds: nextTimed ? set.seconds ?? 30 : null, weight: null, basis: 'bodyweight' })) }));
      }} /></>
        : draft.stage !== 'strength' ? <><Text style={s.label}>Exercise name</Text><Text style={s.label}>{draft.name}</Text></> : null}
      {draft.stage === 'strength' && !draft.libraryId && <>
        <Text style={s.label}>Equipment</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 6 }}>
          {[...new Set([...EQUIPMENT, draft.equipment])].filter(Boolean).map(equipment => <TouchableOpacity key={equipment} accessibilityRole="radio"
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
      <Text style={s.label}>Your instructions or notes</Text><TextInput accessibilityLabel="Exercise instructions" multiline value={draft.description} maxLength={2000} style={[s.input, s.note]} onChangeText={description => setDraft({ ...draft, description })} />
      <WorkoutVideoSuggestions exercise={draft} onSaveVideoUrl={value => { clipboardRequest.current += 1; setUrl(value); setError(''); }} />
      <Text style={s.label}>Paste your video URL (optional)</Text>
      <View style={{ flexDirection: 'row', alignItems: 'stretch', gap: 8, width: '100%' }}>
        <TextInput accessibilityLabel="Video reference URL" keyboardType="url" autoCapitalize="none" autoCorrect={false}
          value={url} maxLength={2000} placeholder="Paste your chosen video link here"
          placeholderTextColor={color(Colors.textSecondary)} style={[s.input, { flex: 1, minHeight: 56 }]}
          onFocus={() => void pasteVideoUrl()} onPressIn={() => void pasteVideoUrl()}
          onBlur={() => { clipboardRequest.current += 1; }}
          onChangeText={value => { clipboardRequest.current += 1; setUrl(value); }} />
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Paste video link from clipboard"
          onPress={() => void pasteVideoUrl(true)} activeOpacity={0.8}
          style={{ minWidth: 96, minHeight: 56, paddingHorizontal: 12, borderRadius: 12, backgroundColor: color(Colors.primary), flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
          <Ionicons accessible={false} name="clipboard-outline" size={17} color="#FFFFFF" />
          <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '700' }}>Paste link</Text>
        </TouchableOpacity>
      </View>
      <WorkoutVideoReference url={url.trim()} title={draft.name || 'Exercise video'} compact
        onSaveVideoUrl={value => { setUrl(value); setError(''); }} />
      {draft.stage === 'strength' && !voice && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Voice Notes" accessibilityHint="Dictate and review changes to the planned sets."
        activeOpacity={0.8} onPress={() => setVoice(true)} style={s.voiceNoteButton}>
        <View style={s.voiceNoteIcon}><Ionicons accessible={false} name="mic" size={30} color="#FFFFFF" /></View>
        <View style={s.voiceNoteCopy}>
          <Text style={s.voiceNoteTitle}>Voice Notes</Text>
          <Text style={s.voiceNoteHint}>Describe your sets, reps and weight</Text>
        </View>
        <Ionicons accessible={false} name="chevron-forward" size={22} color="#FFFFFF" />
      </TouchableOpacity>}
      {voice && <ExerciseVoiceNote key={`${owner}:${draft.id}`} owner={owner} exercise={draft}
        onApply={sets => { setDraft(old => ({ ...old, sets })); setError(''); }} onClose={() => setVoice(false)} />}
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
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}<WorkoutButton title={applying ? 'Saving…' : 'Apply exercise'} disabled={applying} primary onPress={() => void save()} />
      {onDelete && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Delete ${exercise.name}`} onPress={onDelete}
        style={[s.button, { flexDirection: 'row', gap: 8, borderColor: color(Colors.primaryLight) }]}>
        <Ionicons accessible={false} name="trash-outline" size={20} color={color(Colors.primaryLight)} />
        <Text style={s.error}>Delete exercise</Text>
      </TouchableOpacity>}
      <View style={{ height: Spacing.md }} />
    </ScrollView>
    </View>
    {swapping && <WorkoutSwapPicker embedded exercise={draft} availableEquipment={availableEquipment} healthRestrictions={healthRestrictions}
      onClose={() => setSwapping(false)} onSelect={replacement => {
        clipboardRequest.current += 1; setDraft(replacement); setUrl(''); setTemplates(false); setError(''); setSwapping(false);
      }} />}
  </KeyboardAvoidingView></Modal>;
}

