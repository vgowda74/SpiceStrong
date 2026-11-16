import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePreventRemove, useNavigation } from '@react-navigation/native';
import { useAuth } from '@/src/auth/AuthProvider';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { Colors, Spacing } from '@/src/theme';
import { HomeButton } from '@/components/HomeButton';
import { Choice, SetEditor, WorkoutButton, workoutStyles } from '@/components/workouts/WorkoutUi';
import { WorkoutVideoReference } from '@/components/workouts/WorkoutVideoReference';
import { AREAS, EQUIPMENT, STAGES, WEEKDAYS, emptyPlan, formatSet, newExercise, newId, readNumber, validReference, validatePlan } from '@/src/workouts/domain';
import { EXERCISE_TEMPLATES, WORKOUT_DEMOS } from '@/src/workouts/exercises';
import { WORKOUT_DURATIONS, WORKOUT_INTENSITIES, WORKOUT_LOCATIONS, parseWorkoutSetup, type WorkoutLocation } from '@/src/workouts/setup';
import { createRecommendedWorkout, estimateWorkoutMinutes } from '@/src/workouts/recommendations';
import { MUSCLE_FOCUS_OPTIONS, WORKOUT_FOCUS_PRESETS, parseWorkoutFocus } from '@/src/workouts/muscleFocus';
import { CARDIO_EXERCISE_TEMPLATES, CARDIO_TRAINING_OPTIONS, HEALTH_RESTRICTION_OPTIONS, getWorkoutPreferenceConflicts } from '@/src/workouts/preferences';
import type { WorkoutExercise, WorkoutPlan } from '@/src/workouts/types';
import { getWorkoutPlan, saveWorkoutPlan } from '@/services/workoutPlannerService';

type WorkoutBuilderParams = {
  id?: string; location?: string; minutes?: string; intensity?: string; equipment?: string; cardio?: string; restrictions?: string;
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
  const { id, location, minutes, intensity, equipment, cardio, restrictions, recommend, fromSetup, area: setupArea, muscles: setupMuscles } = params;
  const router = useRouter(); const navigation = useNavigation();
  const insets = useSafeAreaInsets(); const s = useThemedStyles(workoutStyles); const color = useAppThemeColor();
  // Generate a new draft once. Editing a saved plan or re-rendering never
  // regenerates exercises, identities, set targets, or the user's video links.
  const [initialDraft] = useState<{ plan: WorkoutPlan; notes: string[] }>(() => {
    if (id) return { plan: emptyPlan(), notes: [] };
    const setup = { ...parseWorkoutSetup(location, minutes, intensity, equipment, cardio, restrictions), ...parseWorkoutFocus(setupArea, setupMuscles) };
    return recommend === '1' ? createRecommendedWorkout(setup) : { plan: { ...emptyPlan(), ...setup }, notes: [] };
  });
  const [plan, setPlan] = useState<WorkoutPlan>(initialDraft.plan);
  const [loading, setLoading] = useState(!!id);
  const [loaded, setLoaded] = useState(!id); const [loadAttempt, setLoadAttempt] = useState(0);
  const [busy, setBusy] = useState(false); const [dirty, setDirty] = useState(!id && recommend === '1'); const [error, setError] = useState('');
  const [editing, setEditing] = useState<WorkoutExercise | null>(null); const [creating, setCreating] = useState(false);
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
  const focusPreset = WORKOUT_FOCUS_PRESETS.find(preset => preset.area === plan.area) ?? WORKOUT_FOCUS_PRESETS[0];
  const selectedMuscles = plan.targetMuscles ?? [];
  const focusOptions = MUSCLE_FOCUS_OPTIONS.filter(option => focusPreset.muscleIds.includes(option.id));
  const uncoveredMuscles = MUSCLE_FOCUS_OPTIONS.filter(option => selectedMuscles.includes(option.id)
    && !plan.exercises.some(exercise => exercise.stage === 'strength' && (option.muscles as readonly string[]).includes(exercise.muscle))).map(option => option.label);
  const estimatedMinutes = estimateWorkoutMinutes(plan);
  const preferenceConflicts = plan.hasUnknownHealthRestrictions ? [] : getWorkoutPreferenceConflicts(plan);
  const exerciseMuscles = selectedMuscles.length
    ? [...new Set(MUSCLE_FOCUS_OPTIONS.filter(option => selectedMuscles.includes(option.id)).flatMap(option => [...option.muscles]))]
    : AREAS.find(area => area.id === plan.area)!.muscles;
  const save = async () => {
    if (!owner || saving.current || !loaded || (id && plan.id !== id)) return;
    saving.current = true; setBusy(true); setError('');
    try {
      await saveWorkoutPlan(owner, plan);
      if (!mounted.current) return;
      allowLeave.current = true; setDirty(false);
      if (!id && fromSetup === '1') router.dismissTo('/screens/WorkoutPlannerScreen');
      else router.back();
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
      {!id && recommend === '1' && <View style={s.card}><Text style={s.heading}>Your suggested workout</Text>
        <Text style={s.text}>Exercises selected for your focus, equipment and target time. Edit the suggestions before saving.</Text>
        <Text style={s.muted}>No weight is prescribed. Review your own load, technique and rest needs.</Text>
        {!!uncoveredMuscles.length && <Text style={s.muted}>Not covered in this draft: {uncoveredMuscles.join(', ')}. The current library, selected equipment or time limit may leave gaps. You can add your own exercises.</Text>}
        {!plan.exercises.length && <Text style={s.text}>No matching exercises yet. Add an exercise below to build your workout.</Text>}
        {!!initialDraft.notes.length && <><Text style={s.label}>Generation notes</Text>{initialDraft.notes.map((note, index) => <Text key={index} style={s.muted}>{note}</Text>)}</>}
      </View>}
      {!!plan.hasUnknownHealthRestrictions && <View style={s.card}><Text accessibilityRole="alert" style={s.error}>Some restriction choices could not be read. Restart setup and review your restrictions before generating a workout.</Text><WorkoutButton title="Restart setup" onPress={() => router.replace('/screens/CreateWorkoutScreen')} /></View>}
      <Text style={s.label}>Workout name</Text><TextInput accessibilityLabel="Workout name" editable={!busy} value={plan.name} maxLength={120} placeholder="My upper-body session" placeholderTextColor={color(Colors.textSecondary)} style={s.input} onChangeText={name => change({ ...plan, name })} />
      <Text style={s.label}>Workout location</Text><Choice<string> disabled={busy} value={plan.location ?? ''} options={WORKOUT_LOCATIONS.map(option => ({ ...option, label: option.value === 'gym' ? 'Gym · Coming soon' : option.label, disabled: option.value === 'gym' }))} onChange={value => change({ ...plan, location: value as WorkoutLocation })} />
      <Text style={s.label}>Target duration</Text><Choice<number> disabled={busy} value={plan.targetMinutes ?? 0} options={WORKOUT_DURATIONS.map(value => ({ value, label: `${value} min` }))} onChange={targetMinutes => change({ ...plan, targetMinutes })} />
      <Text style={s.muted}>{Number.isFinite(estimatedMinutes) && estimatedMinutes > 0 ? `Rough estimate: ${estimatedMinutes} min for the current exercises and rests. ` : ''}Actual pace and pauses vary. Editing setup choices here keeps your exercises; edit or add movements below.</Text>
      {plan.intensity && <Text style={s.muted}>{WORKOUT_INTENSITIES.find(option => option.value === plan.intensity)?.label} starting targets · {(plan.availableEquipment ?? []).join(', ')}. Sets and reps remain editable.</Text>}
      {!!plan.cardioPreferences?.length && <Text style={s.muted}>Cardio selected: {CARDIO_TRAINING_OPTIONS.filter(option => plan.cardioPreferences?.includes(option.id)).map(option => option.label).join(', ')}</Text>}
      {!!plan.healthRestrictions?.length && <View style={s.card}><Text style={s.label}>Health Restrictions</Text>
        <Text style={s.text}>{HEALTH_RESTRICTION_OPTIONS.filter(option => plan.healthRestrictions?.includes(option.id)).map(option => option.label).join('\n')}</Text>
        <Text style={s.muted}>Selected filters exclude matching catalog movements from generated suggestions. Custom movements need your review.</Text>
      </View>}
      {!!preferenceConflicts.length && <View style={s.card}><Text style={s.label}>Review your exercise choices</Text>{preferenceConflicts.map((message, index) => <Text accessibilityRole="alert" key={index} style={s.error}>{message}</Text>)}</View>}
      <Text style={s.label}>Body focus</Text><Choice disabled={busy} value={plan.area} options={AREAS.map(area => ({ value: area.id, label: area.label }))} onChange={area => { if (area !== plan.area) change({ ...plan, ...parseWorkoutFocus(area, undefined) }); }} />
      <Text style={s.label}>Muscle focus</Text><Text style={s.muted}>Choose at least one group to filter exercise templates. Existing exercises stay in your workout.</Text>
      <View style={s.row}>{focusOptions.map(option => {
        const checked = selectedMuscles.includes(option.id);
        const disabled = busy || (checked && selectedMuscles.length === 1);
        return <TouchableOpacity key={option.id} accessibilityRole="checkbox" accessibilityLabel={option.label}
          accessibilityState={{ checked, disabled }} disabled={disabled} style={[s.chip, checked && s.selected, busy && s.disabled]}
          onPress={() => change({ ...plan, targetMuscles: checked ? selectedMuscles.filter(id => id !== option.id) : [...selectedMuscles, option.id] })}>
          <Text style={s.label}>{checked ? '✓ ' : ''}{option.label}</Text>
        </TouchableOpacity>;
      })}</View>
      <Text style={s.label}>Repeat on these days</Text><Text style={s.muted}>Choose days for your weekly schedule, or leave them empty for an on-demand workout.</Text>
      <View style={s.row}>{WEEKDAYS.map((day, index) => <WorkoutButton key={day} title={`${plan.weekdays.includes(index) ? '✓ ' : ''}${day}`} disabled={busy}
        onPress={() => change({ ...plan, weekdays: plan.weekdays.includes(index) ? plan.weekdays.filter(value => value !== index) : [...plan.weekdays, index] })} />)}</View>
      {STAGES.map(stage => <View key={stage.id} style={s.card}><Text style={s.heading}>{stage.label}</Text>
        <Text style={s.muted}>{stage.id === 'strength' ? 'Choose muscle groups and add each exercise in the order you want to perform it.' : `Optional. Add as many ${stage.label.toLowerCase()} movements as you need.`}</Text>
        {plan.exercises.filter(exercise => exercise.stage === stage.id).map((exercise, index, all) => <View key={exercise.id} style={[s.card, { backgroundColor: color(Colors.background) }]}>
          <Text style={s.label}>{index + 1}. {exercise.name}</Text><Text style={s.muted}>{exercise.muscle} · {exercise.sets.length} sets · {exercise.restSeconds}s default rest</Text>
          <Text style={s.muted}>{exercise.sets.map(formatSet).join('\n')}</Text>
          <Text style={s.muted}>{exercise.sets.map((set, index) => `Set ${index + 1}: ${set.restSeconds ?? exercise.restSeconds}s rest`).join(' · ')}</Text>
          {exercise.video && <WorkoutVideoReference url={exercise.video.url} title={exercise.name} compact disabled={busy} />}
          <View style={s.actions}><WorkoutButton title="Edit" disabled={busy} onPress={() => { setCreating(false); setEditing(exercise); }} />
            <WorkoutButton title="Move up" disabled={busy || index === 0} onPress={() => {
              const items = [...plan.exercises]; const from = items.findIndex(value => value.id === exercise.id); const to = items.findIndex(value => value.id === all[index - 1].id);
              [items[from], items[to]] = [items[to], items[from]]; change({ ...plan, exercises: items });
            }} />
            <WorkoutButton title="Move down" disabled={busy || index === all.length - 1} onPress={() => {
              const items = [...plan.exercises]; const from = items.findIndex(value => value.id === exercise.id); const to = items.findIndex(value => value.id === all[index + 1].id);
              [items[from], items[to]] = [items[to], items[from]]; change({ ...plan, exercises: items });
            }} />
            <WorkoutButton title="Remove" disabled={busy} onPress={() => Alert.alert('Remove exercise?', exercise.name, [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => change({ ...plan, exercises: plan.exercises.filter(value => value.id !== exercise.id) }) }])} />
          </View>
        </View>)}
        <WorkoutButton title={`Add ${stage.id === 'strength' ? 'exercise' : stage.label.toLowerCase()}`} disabled={busy || plan.exercises.length >= 100} onPress={() => { setCreating(true); setEditing(newExercise(stage.id)); }} />
      </View>)}
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      <WorkoutButton title={busy ? 'Saving…' : 'Save workout'} primary disabled={busy || !!plan.hasUnknownHealthRestrictions} onPress={() => void save()} />
    </ScrollView>}
    {editing && <ExerciseEditor key={editing.id} exercise={editing} muscles={exerciseMuscles}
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
