import React, { useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/src/theme';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { emptyPlan, readNumber, validReference, validatePlan } from '@/src/workouts/domain';
import type { WorkoutExercise } from '@/src/workouts/types';
import { WARMUP_EXERCISES, type WarmupExerciseId } from '@/src/workouts/warmups';
import { WorkoutButton, workoutStyles } from './WorkoutUi';

export type WarmupExerciseEditorProps = {
  exercise: WorkoutExercise;
  onSave: (exercise: WorkoutExercise) => void;
  onCancel: () => void;
};

/** Mount for one warm-up bundle. Choices never reset its hidden set targets. */
export function WarmupExerciseEditor({ exercise, onSave, onCancel }: WarmupExerciseEditorProps) {
  const [original] = useState(exercise);
  const [selectedIds, setSelectedIds] = useState<WarmupExerciseId[]>(() => {
    const initialIds = exercise.warmupExerciseIds ?? (exercise.libraryId ? [exercise.libraryId] : []);
    return WARMUP_EXERCISES.filter(item => initialIds.includes(item.id)).map(item => item.id);
  });
  const [url, setUrl] = useState(exercise.video?.url ?? '');
  const [rest, setRest] = useState(String(exercise.restSeconds));
  const [restEdited, setRestEdited] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const submitted = useRef(false);
  const s = useThemedStyles(workoutStyles);
  const color = useAppThemeColor();
  const insets = useSafeAreaInsets();

  const close = () => {
    if (!dirty) { onCancel(); return; }
    Alert.alert('Discard warm-up edits?', 'Return to your workout without applying these edits.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: onCancel },
    ]);
  };

  const save = () => {
    if (submitted.current) return;
    try {
      const selected = WARMUP_EXERCISES.filter(item => selectedIds.includes(item.id));
      if (!selected.length) throw new Error('Select at least one warm-up.');
      const trimmedUrl = url.trim();
      const video: WorkoutExercise['video'] = !trimmedUrl ? null
        : trimmedUrl === original.video?.url.trim() ? original.video
          : { source: 'external', url: validReference(trimmedUrl) };
      // Existing individual rests keep their meaning until the user explicitly
      // edits the default. Then every hidden set inherits that new default.
      const sets = restEdited ? original.sets.map(set => {
        const inherited = { ...set };
        delete inherited.restSeconds;
        return inherited;
      }) : original.sets;
      const result: WorkoutExercise = {
        ...original, name: 'Warm-up', stage: 'warmup', muscle: 'Full body', equipment: 'Bodyweight',
        libraryId: undefined, description: selected.map(item => item.name).join(', '),
        warmupExerciseIds: selected.map(item => item.id), video, sets,
        restSeconds: rest.trim() ? readNumber(rest) ?? NaN : 0,
      };
      validatePlan({ ...emptyPlan(), name: 'Warm-up validation', exercises: [result] });
      submitted.current = true;
      onSave(result);
    } catch (failure) {
      submitted.current = false;
      setError(failure instanceof Error ? failure.message : 'Check the warm-up details.');
    }
  };

  return <Modal visible animationType="slide" presentationStyle="fullScreen" statusBarTranslucent onRequestClose={close}>
    <KeyboardAvoidingView accessibilityViewIsModal onAccessibilityEscape={close}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[s.screen, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <WorkoutButton title="Cancel" onPress={close} />
        <Text accessibilityRole="header" style={[s.title, local.title]}>Warm-up</Text>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, local.content, { paddingBottom: insets.bottom + 24 }]}>
        <Text style={s.label}>Choose your warm-ups</Text>
        <View style={local.choices}>
          {WARMUP_EXERCISES.map(item => {
            const selected = selectedIds.includes(item.id);
            return <TouchableOpacity key={item.id} accessibilityRole="checkbox" accessibilityLabel={item.name}
              accessibilityState={{ checked: selected }} activeOpacity={0.7}
              style={[s.chip, local.choice, selected && s.selected]} onPress={() => {
                setSelectedIds(current => current.includes(item.id) ? current.filter(id => id !== item.id) : [...current, item.id]);
                setDirty(true); setError('');
              }}>
              <Ionicons accessible={false} name={selected ? 'checkbox' : 'square-outline'} size={20} color={color(Colors.text)} />
              <Text style={[s.label, local.choiceLabel]}>{item.name}</Text>
            </TouchableOpacity>;
          })}
        </View>
        {!selectedIds.length && <Text accessibilityLiveRegion="polite" style={s.muted}>Select at least one warm-up.</Text>}
        <Text style={s.label}>Video link (optional)</Text>
        <TextInput accessibilityLabel="Warm-up video link, optional" value={url} maxLength={2000} keyboardType="url"
          autoCapitalize="none" autoCorrect={false} placeholder="https://…" placeholderTextColor={color(Colors.textSecondary)} style={s.input}
          onChangeText={value => { setUrl(value); setDirty(true); setError(''); }} />
        <Text style={s.label}>Default rest (seconds)</Text>
        <TextInput accessibilityLabel="Warm-up default rest seconds" value={rest} maxLength={8} keyboardType="number-pad"
          placeholder="0" placeholderTextColor={color(Colors.textSecondary)} style={s.input}
          onChangeText={value => { setRest(value); setRestEdited(true); setDirty(true); setError(''); }} />
        {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
        <WorkoutButton title="Apply warm-up" primary disabled={!selectedIds.length} onPress={save} />
      </ScrollView>
    </KeyboardAvoidingView>
  </Modal>;
}

const local = StyleSheet.create({
  title: { fontSize: 20 },
  content: { paddingTop: 8, gap: 12 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { flexDirection: 'row', alignItems: 'center', flexGrow: 1, flexBasis: '45%', gap: 8, paddingHorizontal: 10, borderRadius: 12 },
  choiceLabel: { flex: 1, minWidth: 0, fontSize: 14, lineHeight: 20 },
});
