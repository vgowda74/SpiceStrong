import React from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemedStyles } from '@/src/theme/AppTheme';
import type { PlannedSet, WorkoutExercise } from '@/src/workouts/types';
import { ExerciseVoiceNote } from './ExerciseVoiceNote';
import { WorkoutButton, workoutStyles } from './WorkoutUi';

/** Voice interpretation changes one local draft; only the later set Save logs it. */
export function WorkoutSetVoiceDraft({ visible, owner, exercise, setId, setNumber, onApply, onClose, onDismiss }: {
  visible: boolean; owner: string; exercise: WorkoutExercise; setId: string; setNumber: number;
  onApply: (set: PlannedSet) => void; onClose: () => void; onDismiss: () => void;
}) {
  const s = useThemedStyles(workoutStyles); const insets = useSafeAreaInsets();
  return <Modal visible={visible} animationType="fade" onRequestClose={onClose} onDismiss={onDismiss}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[s.screen, { paddingTop: insets.top }]}>
      <View style={s.header}><Text style={s.title}>Voice note for Set {setNumber}</Text></View>
      {visible && <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={s.content}>
        <Text style={s.heading}>{exercise.name}</Text>
        <Text style={s.muted}>Say “Set {setNumber}” with your completed reps and weight, or hold duration. Only this set is applied. Review it next, then Save.</Text>
        <ExerciseVoiceNote owner={owner} exercise={exercise} onClose={onClose} onApply={sets => {
          const target = sets.find(item => item.id === setId);
          if (!target) throw new Error('This set is no longer available. Close voice notes and reopen the current set.');
          onApply(target);
        }} />
      </ScrollView>}
      <View style={{ paddingHorizontal: 12, paddingBottom: insets.bottom + 12, paddingTop: 8 }}>
        <WorkoutButton title={`Review Set ${setNumber}`} primary onPress={onClose} />
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}
