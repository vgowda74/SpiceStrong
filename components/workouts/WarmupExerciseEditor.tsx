import { Typography } from '@/src/theme/typography';
import React, { useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemedStyles } from '@/src/theme/AppTheme';
import { emptyPlan, newId, validatePlan } from '@/src/workouts/domain';
import type { WorkoutExercise } from '@/src/workouts/types';
import { WorkoutButton, workoutStyles } from './WorkoutUi';
import { WorkoutActionFooter } from './WorkoutActionFooter';
import { WorkoutMuscleImage } from './WorkoutMuscleImage';
import { getMoveKitStageTemplates } from '@/src/workouts/moveKitCatalog';
import { resolveMoveKitExercise } from '@/src/workouts/moveKitCompatibility';
import { avoidedMovementTags, getMovementProfile, movementProfileAllows, type HealthRestrictionId } from '@/src/workouts/preferences';

export type WarmupExerciseEditorProps = {
  owner?: string;
  exercise: WorkoutExercise;
  onSave: (exercise: WorkoutExercise) => void | Promise<void>;
  onCancel: () => void;
  onDelete?: () => void;
  availableEquipment?: readonly string[];
  healthRestrictions?: readonly HealthRestrictionId[];
  startWithLibraryOpen?: boolean;
};

/** Edit one movement's duration or replace it with a compatible library movement. */
export function WarmupExerciseEditor({ owner, exercise, onSave, onCancel, onDelete, availableEquipment, healthRestrictions, startWithLibraryOpen = false }: WarmupExerciseEditorProps) {
  const [original] = useState(exercise);
  const stage = exercise.stage === 'cardio' ? 'cardio' : exercise.stage === 'cooldown' ? 'cooldown' : 'warmup';
  const title = stage === 'cardio' ? 'Cardio' : stage === 'cooldown' ? 'Cool-down' : 'Warm-up';
  const creating = !original.name.trim();
  const [durationText, setDurationText] = useState(() => {
    if (stage === 'cardio') return String(original.sets[0]?.seconds ?? 30);
    const savedSeconds = original.sets.reduce((total, set) => total
      + (set.seconds !== null && Number.isFinite(set.seconds) && set.seconds > 0 ? set.seconds : 0), 0);
    return String(creating && stage === 'warmup' ? 20 : savedSeconds || 30);
  });
  const [durationChanged, setDurationChanged] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(startWithLibraryOpen || creating);
  const [movement, setMovement] = useState(() => resolveMoveKitExercise(exercise));
  const [replacementChosen, setReplacementChosen] = useState(false);
  const avoided = avoidedMovementTags(healthRestrictions ?? []);
  const compatibleChoices = getMoveKitStageTemplates(stage).filter(item => {
    const profile = getMovementProfile(item.id);
    const requiredEquipment = [...item.requiredEquipment, ...(profile?.requiredEquipment ?? [])];
    return movementProfileAllows(profile, avoided)
      && (availableEquipment === undefined || requiredEquipment.every(required => required === 'Bodyweight' || availableEquipment.includes(required)));
  });
  const originalMovement = resolveMoveKitExercise(original);
  const choices = startWithLibraryOpen ? compatibleChoices.filter(item => item.id !== originalMovement?.id) : compatibleChoices;
  const [error, setError] = useState('');
  const submitted = useRef(false);
  const [applying, setApplying] = useState(false);
  const s = useThemedStyles(workoutStyles);
  const insets = useSafeAreaInsets();

  const close = () => {
    if (submitted.current) return;
    if (!dirty) { onCancel(); return; }
    Alert.alert(`Discard ${title.toLowerCase()} edits?`, 'Return to your workout without applying these edits.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: onCancel },
    ]);
  };

  const save = async () => {
    if (submitted.current) return;
    try {
      const seconds = Number(durationText.trim());
      if (!/^\d+$/.test(durationText.trim()) || !Number.isInteger(seconds) || seconds < 1 || seconds > 7200) {
        throw new Error('Enter a duration from 1 to 7,200 whole seconds.');
      }
      if (creating && stage !== 'cardio' && (!replacementChosen || !movement)) throw new Error(`Choose a ${title.toLowerCase()} movement from the library.`);
      if (replacementChosen && (!movement || !compatibleChoices.some(item => item.id === movement.id))) {
        throw new Error('This movement no longer matches your equipment and movement restrictions. Choose another movement.');
      }
      const video = replacementChosen || creating ? null : original.video;
      const guided = stage !== 'cardio' && video?.source !== 'external'
        && (!!original.guidedRoutine || (replacementChosen && !!movement));
      // Main cardio keeps its saved set count and identities. Duration edits
      // apply per set; an unchanged save preserves differing saved durations.
      const sets = stage === 'cardio' && original.sets.length > 0
        ? durationChanged || replacementChosen ? original.sets.map(set => ({
          ...set, reps: null, seconds: durationChanged ? seconds : set.seconds ?? seconds,
          weight: null, basis: 'bodyweight' as const,
        })) : original.sets
        : guided || durationChanged ? [{
        id: original.sets[0]?.id || newId(), reps: null, seconds, weight: null,
        unit: original.sets[0]?.unit ?? 'lb', basis: 'bodyweight' as const,
        ...(guided ? { restSeconds: 0 } : {}),
      }] : original.sets;
      const result: WorkoutExercise = {
        ...original,
        ...(creating ? { name: title } : {}),
        ...(replacementChosen && movement ? { name: movement.name, stage, muscle: movement.muscle, equipment: movement.equipment,
          libraryId: movement.id, description: movement.description, warmupExerciseIds: undefined } : {}),
        ...(!replacementChosen && original.guidedRoutine ? { description: original.description.replace(
          /Follow the demonstration at a comfortable pace for \d+ seconds\./g,
          `Follow the demonstration at a comfortable pace for ${seconds} seconds.`) } : {}),
        guidedRoutine: guided ? { kind: stage as 'warmup' | 'cooldown',
          ...(!replacementChosen && original.guidedRoutine?.side ? { side: original.guidedRoutine.side } : {}) } : undefined,
        ...(guided ? { restSeconds: 0, warmupExerciseIds: undefined } : {}),
        sets, video,
      };
      validatePlan({ ...emptyPlan(), name: `${title} validation`, exercises: [result] });
      submitted.current = true; setApplying(true);
      await onSave(result);
    } catch (failure) {
      submitted.current = false;
      setError(failure instanceof Error ? failure.message : `Check the ${title.toLowerCase()} details.`);
    } finally { setApplying(false); }
  };

  return <Modal visible animationType="slide" presentationStyle="fullScreen" statusBarTranslucent onRequestClose={close}>
    <KeyboardAvoidingView pointerEvents={applying ? 'none' : 'auto'} accessibilityViewIsModal onAccessibilityEscape={close}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[s.screen, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <WorkoutButton title="Cancel" onPress={close} />
        <Text accessibilityRole="header" style={[s.title, local.title]}>{title}</Text>
      </View>
      <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, local.content, { paddingBottom: 24 }]}>
        <Text style={s.label}>{stage === 'cardio' ? 'Duration per set (seconds)' : 'Duration (seconds)'}</Text>
        {stage === 'cardio' && original.sets.length > 1 && <Text style={s.muted}>{original.sets.length} sets. Changing the duration updates each set.</Text>}
        <TextInput accessibilityLabel={`${title} duration${stage === 'cardio' ? ' per set' : ''} in seconds`} keyboardType="number-pad" maxLength={4}
          value={durationText} style={s.input} editable={!applying}
          onChangeText={value => { setDurationText(value); setDurationChanged(true); setDirty(true); setError(''); }} />
        <WorkoutButton title={libraryOpen ? 'Hide exercise library' : movement ? `Change ${movement.name}` : 'Choose from exercise library'} onPress={() => setLibraryOpen(value => !value)} />
        {libraryOpen && choices.map(item => <View key={item.id} style={[s.card, { flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
          <WorkoutMuscleImage muscle={item.muscle} exercise={item} size={64} decorative />
          <View style={{ flex: 1 }}><Text style={s.heading}>{item.name}</Text><Text style={s.muted}>{item.requiredEquipment.join(' + ')}</Text></View>
          <WorkoutButton title="Select" onPress={() => { setMovement(item); setReplacementChosen(true); setDirty(true); setLibraryOpen(false); }} />
        </View>)}
        {libraryOpen && !choices.length && <Text style={s.muted}>No {startWithLibraryOpen ? 'other ' : ''}library exercises match your equipment and movement restrictions.</Text>}
        {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
        {onDelete && <WorkoutButton title={`Delete ${title.toLowerCase()}`} onPress={onDelete} />}
      </ScrollView>
      <WorkoutActionFooter>
        <WorkoutButton title={applying ? 'Saving…' : `Apply ${title.toLowerCase()}`} disabled={applying} primary onPress={() => void save()} />
      </WorkoutActionFooter>
    </KeyboardAvoidingView>
  </Modal>;
}

const local = StyleSheet.create({
  title: { fontFamily: Typography.fontFamily, fontSize: Typography.sectionTitle },
  content: { paddingTop: 8, gap: 12 },
});
