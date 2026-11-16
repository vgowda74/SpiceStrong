import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePreventRemove, useNavigation } from '@react-navigation/native';
import { useAuth } from '@/src/auth/AuthProvider';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { Colors, Spacing } from '@/src/theme';
import { HomeButton } from '@/components/HomeButton';
import { Choice, SetEditor, WorkoutButton, workoutStyles } from '@/components/workouts/WorkoutUi';
import { WorkoutVideoReference } from '@/components/workouts/WorkoutVideoReference';
import { WorkoutWeekdayPicker } from '@/components/workouts/WorkoutWeekdayPicker';
import { WarmupExerciseEditor } from '@/components/workouts/WarmupExerciseEditor';
import { AREAS, EQUIPMENT, STAGES, emptyPlan, formatSet, newExercise, newId, readNumber, validReference, validatePlan } from '@/src/workouts/domain';
import { EXERCISE_TEMPLATES, WORKOUT_DEMOS } from '@/src/workouts/exercises';
import { parseWorkoutSetup } from '@/src/workouts/setup';
import { createRecommendedWorkout } from '@/src/workouts/recommendations';
import { MUSCLE_FOCUS_OPTIONS, parseWorkoutFocus } from '@/src/workouts/muscleFocus';
import { CARDIO_EXERCISE_TEMPLATES, getWorkoutPreferenceConflicts } from '@/src/workouts/preferences';
import { WARMUP_EXERCISES } from '@/src/workouts/warmups';
import type { WorkoutExercise, WorkoutPlan } from '@/src/workouts/types';
import { getWorkoutPlan, saveWorkoutPlan } from '@/services/workoutPlannerService';

type WorkoutBuilderParams = {
  id?: string; location?: string; minutes?: string; intensity?: string; equipment?: string; cardio?: string; restrictions?: string; day?: string;
  recommend?: string; fromSetup?: string; area?: string; muscles?: string;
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
  const { id, location, minutes, intensity, equipment, cardio, restrictions, day, recommend, area: setupArea, muscles: setupMuscles } = params;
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
    return { ...draft, name, weekdays: [selectedDay] };
  });
  const [loading, setLoading] = useState(!!id);
  const [loaded, setLoaded] = useState(!id); const [loadAttempt, setLoadAttempt] = useState(0);
  const [busy, setBusy] = useState(false); const [dirty, setDirty] = useState(!id && recommend === '1'); const [error, setError] = useState('');
  const [editing, setEditing] = useState<WorkoutExercise | null>(null); const [creating, setCreating] = useState(false);
  const [showExerciseNotes, setShowExerciseNotes] = useState(false);
  const saving = useRef(false);
  const allowLeave = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (!id || !owner) return;
    let active = true; setLoading(true); setLoaded(false); setError('');
    getWorkoutPlan(owner, id).then(value => { if (active) { if (!value || value.id !== id) setError('This workout no longer exists.'); else { setPlan(value); setLoaded(true); } } })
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
  const save = async () => {
    if (!owner || saving.current || !loaded || (id && plan.id !== id)) return;
    if (!id && !plan.weekdays.length) { setError('Choose at least one day for your plan.'); return; }
    saving.current = true; setBusy(true); setError('');
    try {
      await saveWorkoutPlan(owner, plan);
      if (!mounted.current) return;
      allowLeave.current = true; setDirty(false);
      router.dismissTo({ pathname: '/screens/WorkoutPlannerScreen', params: { day: String(plan.weekdays[0] ?? new Date().getDay()), selection: String(Date.now()) } });
    }
    catch (error) { if (mounted.current) setError(error instanceof Error ? error.message : 'Could not save your workout.'); }
    finally { if (mounted.current) setBusy(false); saving.current = false; }
  };
  return <View style={[s.screen, { paddingTop: insets.top }]}>
    <View style={s.header}><WorkoutButton title="Back" onPress={() => router.back()} disabled={busy} /><Text style={s.title}>{id ? 'Edit workout' : recommend === '1' ? 'Review workout' : 'Create workout'}</Text><HomeButton /></View>
    {!owner ? <View style={s.content}><Text style={s.text}>Sign in to create and save your workouts.</Text></View>
      : loading ? <ActivityIndicator color={color(Colors.primary)} />
      : !loaded ? <View style={s.content}><Text accessibilityRole="alert" style={s.error}>{error || 'Could not load this workout.'}</Text>
        <WorkoutButton title="Retry loading" onPress={() => setLoadAttempt(value => value + 1)} />
      </View> : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
      <View style={s.card}>
        <Text style={s.muted}>{id ? 'Your workout plan' : 'Here are your suggested workouts.'}</Text>
        <TextInput accessibilityLabel="Workout name" editable={!busy} value={plan.name} maxLength={120} multiline
          placeholder="My workout plan" placeholderTextColor={color(Colors.textSecondary)}
          style={[s.heading, { minHeight: 44, paddingVertical: 4 }]} onChangeText={name => change({ ...plan, name })} />
      </View>
      {!!plan.hasUnknownHealthRestrictions && <View style={s.card}><Text accessibilityRole="alert" style={s.error}>Some restriction choices could not be read. Restart setup and review your restrictions before generating a workout.</Text><WorkoutButton title="Restart setup" onPress={() => router.replace('/screens/CreateWorkoutScreen')} /></View>}
      <Text style={s.label}>Repeat on these days</Text>
      <WorkoutWeekdayPicker value={plan.weekdays} disabled={busy} onChange={weekdays => change({ ...plan, weekdays })} />
      {!id && !plan.weekdays.length && <Text style={s.error}>Choose at least one day for your plan.</Text>}
      {!plan.exercises.length && <Text style={s.error}>No exercises match these choices. Add an exercise or restart setup.</Text>}
      {STAGES.map(stage => <View key={stage.id} style={s.card}><Text style={s.heading}>{stage.label}</Text>
        <Text style={s.muted}>{stage.id === 'warmup' ? 'Choose your warm-up exercises.' : stage.id === 'strength' ? 'Choose muscle groups and add each exercise in the order you want to perform it.' : `Optional. Add as many ${stage.label.toLowerCase()} movements as you need.`}</Text>
        {plan.exercises.filter(exercise => exercise.stage === stage.id).map((exercise, index, all) => <View key={exercise.id} style={[s.card, { backgroundColor: color(Colors.background) }]}>
          <Text style={s.label}>{stage.id === 'warmup'
            ? exercise.warmupExerciseIds?.length ? WARMUP_EXERCISES.filter(option => exercise.warmupExerciseIds?.includes(option.id)).map(option => option.name).join(' · ') : exercise.name
            : `${index + 1}. ${exercise.name}`}</Text>
          {stage.id === 'warmup' ? <Text style={s.muted}>{exercise.restSeconds}s rest</Text> : <>
            <Text style={s.muted}>{exercise.muscle} · {exercise.sets.length} sets · {exercise.restSeconds}s default rest</Text>
            <Text style={s.muted}>{exercise.sets.map(formatSet).join('\n')}</Text>
            <Text style={s.muted}>{exercise.sets.map((set, index) => `Set ${index + 1}: ${set.restSeconds ?? exercise.restSeconds}s rest`).join(' · ')}</Text>
          </>}
          {exercise.video && <WorkoutVideoReference url={exercise.video.url} title={exercise.name} compact disabled={busy} />}
          <View style={s.actions}><WorkoutButton title="Edit" disabled={busy} onPress={() => { setCreating(false); setEditing(exercise); }} />
            {all.length > 1 && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Move ${exercise.name} up`} accessibilityState={{ disabled: busy || index === 0 }} disabled={busy || index === 0}
                style={[s.button, { width: 44, height: 44, minHeight: 44, borderRadius: 22, padding: 0 }, (busy || index === 0) && s.disabled]} onPress={() => {
                  const items = [...plan.exercises]; const from = items.findIndex(value => value.id === exercise.id); const to = items.findIndex(value => value.id === all[index - 1].id);
                  [items[from], items[to]] = [items[to], items[from]]; change({ ...plan, exercises: items });
                }}>
                <Ionicons accessible={false} name="arrow-up" size={19} color={color(Colors.text)} />
              </TouchableOpacity>
              <Text style={s.label}>Move</Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Move ${exercise.name} down`} accessibilityState={{ disabled: busy || index === all.length - 1 }} disabled={busy || index === all.length - 1}
                style={[s.button, { width: 44, height: 44, minHeight: 44, borderRadius: 22, padding: 0 }, (busy || index === all.length - 1) && s.disabled]} onPress={() => {
                  const items = [...plan.exercises]; const from = items.findIndex(value => value.id === exercise.id); const to = items.findIndex(value => value.id === all[index + 1].id);
                  [items[from], items[to]] = [items[to], items[from]]; change({ ...plan, exercises: items });
                }}>
                <Ionicons accessible={false} name="arrow-down" size={19} color={color(Colors.text)} />
              </TouchableOpacity>
            </View>}
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Delete ${exercise.name}`} accessibilityState={{ disabled: busy }} disabled={busy}
              style={[s.button, { width: 44, minHeight: 44, height: 44, borderRadius: 22, padding: 0 }, busy && s.disabled]}
              onPress={() => Alert.alert(stage.id === 'warmup' ? 'Delete warm-up?' : 'Delete exercise?', `Remove “${exercise.name}” from your plan?`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => change({ ...plan, exercises: plan.exercises.filter(value => value.id !== exercise.id) }) }])}>
              <Ionicons accessible={false} name="trash-outline" size={19} color={color(Colors.primary)} />
            </TouchableOpacity>
          </View>
        </View>)}
        {(stage.id !== 'warmup' || !plan.exercises.some(exercise => exercise.stage === 'warmup')) &&
          <WorkoutButton title={`Add ${stage.id === 'strength' ? 'exercise' : stage.label.toLowerCase()}`} disabled={busy || plan.exercises.length >= 100} onPress={() => { setCreating(true); setEditing(newExercise(stage.id)); }} />}
      </View>)}
      {!!preferenceConflicts.length && <View style={s.card}><WorkoutButton title={`${showExerciseNotes ? 'Hide' : 'Review'} exercise notes (${preferenceConflicts.length})`} disabled={busy} onPress={() => setShowExerciseNotes(value => !value)} />
        {showExerciseNotes && preferenceConflicts.map((message, index) => <Text accessibilityRole="alert" key={index} style={s.error}>{message}</Text>)}
      </View>}
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      <WorkoutButton title={busy ? 'Saving…' : 'Save plan'} primary disabled={busy || !!plan.hasUnknownHealthRestrictions || (!id && !plan.weekdays.length)} onPress={() => void save()} />
    </ScrollView>}
    {editing?.stage === 'warmup' && <WarmupExerciseEditor key={editing.id} exercise={editing}
      onCancel={() => setEditing(null)} onSave={exercise => {
        change({ ...plan, exercises: creating ? [...plan.exercises, exercise] : plan.exercises.map(value => value.id === exercise.id ? exercise : value) }); setEditing(null);
      }} />}
    {editing && editing.stage !== 'warmup' && <ExerciseEditor key={editing.id} exercise={editing} muscles={exerciseMuscles}
      onCancel={() => setEditing(null)} onSave={exercise => {
        change({ ...plan, exercises: creating ? [...plan.exercises, exercise] : plan.exercises.map(value => value.id === exercise.id ? exercise : value) }); setEditing(null);
      }} />}
  </View>;
}

function ExerciseEditor({ exercise, muscles, onSave, onCancel }: { exercise: WorkoutExercise; muscles: string[]; onSave: (exercise: WorkoutExercise) => void; onCancel: () => void }) {
  const [draft, setDraft] = useState<WorkoutExercise>(() => JSON.parse(JSON.stringify(exercise)));
  const [url, setUrl] = useState(exercise.video?.source === 'external' ? exercise.video.url : '');
  const [source, setSource] = useState<'external' | 'spicestrong'>(exercise.video?.source ?? 'external');
  const availableDemos = WORKOUT_DEMOS.filter(demo => demo.exerciseId === draft.libraryId);
  const exerciseTemplates = draft.stage === 'cardio' ? CARDIO_EXERCISE_TEMPLATES : EXERCISE_TEMPLATES.filter(item => muscles.includes(item.muscle));
  const [error, setError] = useState(''); const [templates, setTemplates] = useState(false);
  const s = useThemedStyles(workoutStyles); const color = useAppThemeColor(); const insets = useSafeAreaInsets();
  const close = () => Alert.alert('Discard exercise edits?', 'Return to your workout without applying these edits.', [{ text: 'Keep editing', style: 'cancel' }, { text: 'Discard', style: 'destructive', onPress: onCancel }]);
  const save = () => {
    try {
      if (source === 'spicestrong' && draft.video?.source !== 'spicestrong') throw new Error('Choose an available demo or use your own video link.');
      const video = source === 'external' ? (url.trim() ? { source, url: validReference(url) } : null) : draft.video?.source === 'spicestrong' ? draft.video : null;
      const result = { ...draft, video, name: draft.name.trim(), description: draft.description.trim() };
      validatePlan({ ...emptyPlan(), name: 'Exercise validation', exercises: [result] }); onSave(result);
    } catch (error) { setError(error instanceof Error ? error.message : 'Check the exercise details.'); }
  };
  return <Modal animationType="slide" onRequestClose={close}><View style={[s.screen, { paddingTop: insets.top }]}>
    <View style={s.header}><WorkoutButton title="Cancel" onPress={close} /><Text style={s.title}>Exercise details</Text></View>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
      <WorkoutButton title={templates ? 'Hide exercise templates' : 'Choose an exercise template'} onPress={() => setTemplates(!templates)} />
      {templates && <View style={s.card}><Text style={s.muted}>Templates provide names and categories. Review and set your own targets.</Text>
        {!exerciseTemplates.length && <Text style={s.muted}>No template matches this focus yet. Enter your exercise below.</Text>}
        {exerciseTemplates.map(item => <WorkoutButton key={item.id} title={`${item.name} · ${item.equipment}`} onPress={() => {
        setDraft(old => ({ ...old, libraryId: item.id, name: item.name, muscle: item.muscle, equipment: item.equipment,
          ...('description' in item && typeof item.description === 'string' ? { description: item.description } : {}),
          sets: old.sets.map(set => ({ ...set, ...(old.stage === 'cardio' ? { reps: null, seconds: set.seconds ?? 30 } : {}), weight: null, basis: item.equipment === 'Bodyweight' ? 'bodyweight' : 'unspecified' })) })); setTemplates(false);
      }} />)}</View>}
      <Text style={s.label}>Exercise name</Text><TextInput accessibilityLabel="Exercise name" value={draft.name} maxLength={120} style={s.input} onChangeText={name => setDraft({ ...draft, name, libraryId: undefined })} />
      <Text style={s.label}>Muscle group</Text><Choice value={draft.muscle} options={muscles.map(muscle => ({ value: muscle, label: muscle }))} onChange={muscle => setDraft({ ...draft, muscle })} />
      <TextInput accessibilityLabel="Custom muscle group" placeholder="Or enter another muscle group" placeholderTextColor={color(Colors.textSecondary)} value={draft.muscle} maxLength={80} style={s.input} onChangeText={muscle => setDraft({ ...draft, muscle })} />
      <Text style={s.label}>Equipment</Text><Choice value={draft.equipment} options={EQUIPMENT.map(item => ({ value: item, label: item }))} onChange={equipment => setDraft({ ...draft, equipment, sets: draft.sets.map(set => ({ ...set, weight: equipment === 'Bodyweight' ? null : set.weight, basis: equipment === 'Bodyweight' ? 'bodyweight' : 'unspecified' })) })} />
      <Text style={s.label}>Your instructions or notes</Text><TextInput accessibilityLabel="Exercise instructions" multiline value={draft.description} maxLength={2000} style={[s.input, s.note]} onChangeText={description => setDraft({ ...draft, description })} />
      <Text style={s.label}>Video reference (optional)</Text><Choice value={source} options={[{ value: 'external', label: 'My video link' }, { value: 'spicestrong', label: availableDemos.length || draft.video?.source === 'spicestrong' ? 'SpiceStrong demo' : 'SpiceStrong demo · Coming later', disabled: !availableDemos.length && draft.video?.source !== 'spicestrong' }]} onChange={setSource} />
      {source === 'external' ? <><TextInput accessibilityLabel="Video reference URL" keyboardType="url" autoCapitalize="none" autoCorrect={false} value={url} maxLength={2000} placeholder="https://youtube.com/… or another video link" placeholderTextColor={color(Colors.textSecondary)} style={s.input} onChangeText={setUrl} /><Text style={s.muted}>Your reference opens with its original provider. A thumbnail appears when the provider supports it.</Text><WorkoutVideoReference url={url.trim()} title={draft.name || 'Exercise video'} compact /></> :
        <View style={s.card}>{WORKOUT_DEMOS.filter(demo => demo.exerciseId === draft.libraryId).length ? WORKOUT_DEMOS.filter(demo => demo.exerciseId === draft.libraryId).map(demo => <WorkoutButton key={demo.id} title={`${draft.video?.url === demo.url ? '✓ ' : ''}${demo.title}`} onPress={() => setDraft({ ...draft, video: { source: 'spicestrong', url: demo.url } })} />) : <Text style={s.muted}>No SpiceStrong demo is available for this exercise yet. You can add your own reference link.</Text>}</View>}
      <Text style={s.heading}>Planned sets</Text><Text style={s.muted}>Use repetitions, seconds, or both. Leave weight blank if it is not specified. Each set can have different targets.</Text>
      {draft.sets.map((set, index) => <View key={set.id} style={s.card}><Text style={s.label}>Set {index + 1}</Text><SetEditor label={`Planned set ${index + 1}`} value={set} onChange={value => setDraft({ ...draft, sets: draft.sets.map(item => item.id === set.id ? { ...item, ...value } : item) })} />
        <Text style={s.label}>Rest after this set (seconds)</Text><TextInput accessibilityLabel={`Set ${index + 1} rest seconds`} keyboardType="number-pad"
          value={set.restSeconds === undefined || Number.isNaN(set.restSeconds) ? '' : String(set.restSeconds)}
          placeholder={`${draft.restSeconds} (default)`} placeholderTextColor={color(Colors.textSecondary)} style={s.input}
          onChangeText={text => setDraft({ ...draft, sets: draft.sets.map(item => item.id === set.id ? { ...item, restSeconds: text.trim() ? readNumber(text) ?? NaN : undefined } : item) })} />
        <WorkoutButton title="Remove set" disabled={draft.sets.length === 1} onPress={() => setDraft({ ...draft, sets: draft.sets.filter(item => item.id !== set.id) })} />
      </View>)}
      <WorkoutButton title="Add set" disabled={draft.sets.length >= 20} onPress={() => setDraft({ ...draft, sets: [...draft.sets, { ...draft.sets[draft.sets.length - 1], id: newId() }] })} />
      <Text style={s.label}>Default rest (seconds)</Text><Text style={s.muted}>Used when a set has no individual rest value.</Text><TextInput accessibilityLabel="Default rest seconds" keyboardType="number-pad" value={Number.isNaN(draft.restSeconds) ? '' : String(draft.restSeconds)} style={s.input} onChangeText={text => setDraft({ ...draft, restSeconds: text.trim() ? readNumber(text) ?? NaN : 0 })} />
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}<WorkoutButton title="Apply exercise" primary onPress={save} />
      <View style={{ height: Spacing.md }} />
    </ScrollView>
  </View></Modal>;
}
