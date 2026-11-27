import { Typography } from '@/src/theme/typography';
import React, { useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/src/theme';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { emptyPlan, validReference, validatePlan } from '@/src/workouts/domain';
import type { WorkoutExercise } from '@/src/workouts/types';
import { WorkoutButton, workoutStyles } from './WorkoutUi';
import { WorkoutVideoSuggestions } from './WorkoutVideoSuggestions';
import { WorkoutVideoReference } from './WorkoutVideoReference';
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
};

/** Mount for one warm-up bundle. Video changes preserve its existing targets. */
export function WarmupExerciseEditor({ owner, exercise, onSave, onCancel, onDelete, availableEquipment, healthRestrictions }: WarmupExerciseEditorProps) {
  const [original] = useState(exercise);
  const stage = exercise.stage === 'cardio' ? 'cardio' : exercise.stage === 'cooldown' ? 'cooldown' : 'warmup';
  const title = stage === 'cardio' ? 'Cardio' : stage === 'cooldown' ? 'Cool-down' : 'Warm-up';
  const [url, setUrl] = useState(exercise.video?.url ?? '');
  const [dirty, setDirty] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [movement, setMovement] = useState(() => resolveMoveKitExercise(exercise));
  const [replacementChosen, setReplacementChosen] = useState(false);
  const avoided = avoidedMovementTags(healthRestrictions ?? []);
  const choices = getMoveKitStageTemplates(stage).filter(item => movementProfileAllows(getMovementProfile(item.id), avoided)
    && (availableEquipment === undefined || item.requiredEquipment.every(required => required === 'Bodyweight' || availableEquipment.includes(required))));
  const [error, setError] = useState('');
  const submitted = useRef(false);
  const [applying, setApplying] = useState(false);
  const s = useThemedStyles(workoutStyles);
  const color = useAppThemeColor();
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
      const trimmedUrl = url.trim();
      const video: WorkoutExercise['video'] = !trimmedUrl ? null
        : trimmedUrl === original.video?.url.trim() ? original.video
          : { source: 'external', url: validReference(trimmedUrl) };
      const result: WorkoutExercise = {
        ...original,
        ...(!original.name.trim() ? { name: title } : {}),
        ...(replacementChosen && movement ? { name: movement.name, stage, muscle: movement.muscle, equipment: movement.equipment,
          libraryId: movement.id, description: movement.description, warmupExerciseIds: undefined } : {}),
        guidedRoutine: replacementChosen || video?.source === 'external' ? undefined : original.guidedRoutine,
        video,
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
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, local.content, { paddingBottom: insets.bottom + 24 }]}>
        <WorkoutButton title={libraryOpen ? 'Hide exercise library' : movement ? `Change ${movement.name}` : 'Choose from exercise library'} onPress={() => setLibraryOpen(value => !value)} />
        {libraryOpen && choices.map(item => <View key={item.id} style={[s.card, { flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
          <WorkoutMuscleImage muscle={item.muscle} exercise={item} size={64} decorative />
          <View style={{ flex: 1 }}><Text style={s.heading}>{item.name}</Text><Text style={s.muted}>{item.requiredEquipment.join(' + ')}</Text></View>
          <WorkoutButton title="Select" onPress={() => { setMovement(item); setReplacementChosen(true); setUrl(''); setDirty(true); setLibraryOpen(false); }} />
        </View>)}
        {libraryOpen && !choices.length && <Text style={s.muted}>No library exercises match your equipment and movement restrictions.</Text>}
        <WorkoutVideoSuggestions exercise={{ ...original, libraryId: undefined, stage,
          name: title, description: '', equipment: 'Bodyweight', muscle: 'Full body' }}
          onSaveVideoUrl={value => { setUrl(value); setDirty(true); setError(''); }} />
        <Text style={s.label}>Video link (optional)</Text>
        <TextInput accessibilityLabel={`${title} video link, optional`} value={url} maxLength={2000} keyboardType="url"
          autoCapitalize="none" autoCorrect={false} placeholder="https://…" placeholderTextColor={color(Colors.textSecondary)} style={s.input}
          onChangeText={value => { setUrl(value); setDirty(true); setError(''); }} />
        <WorkoutVideoReference url={url.trim()} title={`${title} video`} compact />
        {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
        <WorkoutButton title={applying ? 'Saving…' : `Apply ${title.toLowerCase()}`} disabled={applying} primary onPress={() => void save()} />
        {onDelete && <WorkoutButton title={`Delete ${title.toLowerCase()}`} onPress={onDelete} />}
      </ScrollView>
    </KeyboardAvoidingView>
  </Modal>;
}

const local = StyleSheet.create({
  title: { fontFamily: Typography.fontFamily, fontSize: Typography.sectionTitle },
  content: { paddingTop: 8, gap: 12 },
});
