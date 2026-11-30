import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing } from '@/src/theme';
import { useThemedStyles } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';
import type { WorkoutExercise } from '@/src/workouts/types';
import { startingLoadNote } from '@/src/workouts/startingLoads';
import { WorkoutMuscleImage } from './WorkoutMuscleImage';

/** Planned values only; live progress and completed-set comparisons belong elsewhere. */
export function WorkoutPlanExerciseCard({ exercise, disabled = false, swapDisabled = false, onInfo, onEdit, onSwap }: {
  exercise: WorkoutExercise;
  disabled?: boolean;
  swapDisabled?: boolean;
  onInfo: () => void;
  onEdit: () => void;
  onSwap?: () => void;
}) {
  const s = useThemedStyles(styles, ['actionLabel']);
  const { width } = useWindowDimensions();
  const stacked = width < 360;
  // Match the completed record: 178 x 160 at 414 pt. Small screens keep full-width rows.
  const posterWidth = Math.min(240, Math.max(112, stacked ? width - 50 : Math.floor((width - 58) / 2)));
  const posterHeight = Math.max(144, Math.round(posterWidth * 0.9));
  const durationOnly = exercise.stage === 'warmup' || exercise.stage === 'cooldown';
  const durationSeconds = durationOnly ? exercise.sets.reduce((total, set) =>
    total + (set.seconds !== null && Number.isFinite(set.seconds) && set.seconds > 0 ? set.seconds : 0), 0) : 0;
  const title = exercise.name.trim() || (exercise.stage === 'warmup' ? 'Warm-up' : exercise.stage === 'cooldown' ? 'Cool-down' : exercise.stage === 'cardio' ? 'Cardio' : 'Exercise');
  const renderActions = () => <View style={s.actions}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Edit ${title}`} accessibilityState={{ disabled }}
      disabled={disabled} onPress={onEdit} activeOpacity={0.75} style={[s.action, s.editAction, disabled && s.disabled]}>
      <Ionicons accessible={false} name="create-outline" size={16} color="#FFFFFF" />
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={s.actionLabel}>Edit</Text>
    </TouchableOpacity>
    {onSwap && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Swap ${title}`}
      accessibilityState={{ disabled: disabled || swapDisabled }} disabled={disabled || swapDisabled} onPress={onSwap}
      activeOpacity={0.75} style={[s.action, s.swapAction, (disabled || swapDisabled) && s.disabled]}>
      <Ionicons accessible={false} name="swap-horizontal-outline" size={16} color="#FFFFFF" />
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={s.actionLabel}>Swap</Text>
    </TouchableOpacity>}
  </View>;

  return <View style={s.card}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`View form for ${title}`}
      accessibilityHint="Opens exercise instructions and demonstration." accessibilityState={{ disabled }}
      disabled={disabled} onPress={onInfo} style={s.titleButton}>
      <Text style={s.title}>{title}</Text>
    </TouchableOpacity>
    {!!startingLoadNote(exercise) && <Text style={s.details}>{startingLoadNote(exercise)}</Text>}
    <View style={[s.setsWithPoster, stacked && s.stacked]}>
      <View style={[s.setRows, !durationOnly && !stacked && exercise.sets.length === 3 && { minHeight: posterHeight, justifyContent: 'space-between' }, stacked && s.fullWidthRows]}>
        {renderActions()}
        {durationOnly ? durationSeconds > 0 && <View style={s.setRow}>
          <Text style={[s.setText, s.durationText]}>{durationSeconds} {durationSeconds === 1 ? 'second' : 'seconds'}</Text>
        </View> : exercise.sets.map((set, index) => {
          const effort = [set.reps !== null ? `${set.reps} reps` : '', set.seconds !== null ? `${set.seconds}s` : ''].filter(Boolean).join(' · ') || '—';
          const load = set.basis === 'bodyweight' ? 'Bodyweight'
            : set.weight !== null ? `${set.weight} ${set.unit}${set.basis === 'per_hand' ? '/hand' : set.basis === 'total' ? ' total' : ''}` : 'Choose load';
          return <View key={set.id} style={s.setRow}>
            <Text style={[s.setText, s.setLabel]}>Set {index + 1}</Text>
            <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.85} style={[s.setText, s.setValue]}>{effort}</Text>
            <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.85} style={[s.setText, s.setValue]}>{load}</Text>
          </View>;
        })}
        {!durationOnly && !exercise.sets.length && <Text style={s.details}>No sets planned. Tap Edit to add them.</Text>}
      </View>
      <View style={[s.posterColumn, { width: posterWidth }, stacked && { alignSelf: 'center' }]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`View ${title} demonstration and form. ${exercise.muscle || 'Full body'} muscle group.`}
          accessibilityState={{ disabled }} disabled={disabled} onPress={onInfo} style={s.posterButton}>
          <WorkoutMuscleImage muscle={exercise.muscle || 'Full body'} exercise={exercise}
            width={posterWidth} height={posterHeight} contentFit="contain" decorative />
          <View pointerEvents="none" style={s.muscleInset}>
            <WorkoutMuscleImage muscle={exercise.muscle || 'Full body'} size={48} useMoveKitMedia={false} decorative />
          </View>
        </TouchableOpacity>
      </View>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: Colors.surface, borderColor: Colors.border, borderWidth: 1, borderRadius: Spacing.md,
    paddingVertical: Spacing.md, paddingHorizontal: 12, gap: Spacing.sm },
  titleButton: { minHeight: 44, justifyContent: 'center' },
  title: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: Typography.sectionTitle, fontWeight: '700' },
  details: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 13, lineHeight: 20 },
  setsWithPoster: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  stacked: { flexDirection: 'column', alignItems: 'stretch' },
  setRows: { flex: 1, minWidth: 0, gap: 4 },
  fullWidthRows: { flex: 0, width: '100%' },
  setRow: { minHeight: 30, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6, paddingVertical: 4,
    borderRadius: 10, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surfaceLight },
  setText: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 12, fontWeight: '700' },
  durationText: { flex: 1, textAlign: 'center' },
  setLabel: { width: 34, color: Colors.textSecondary, fontSize: 11 },
  setValue: { flex: 1, minWidth: 0 },
  posterButton: { alignSelf: 'center', position: 'relative' },
  muscleInset: { position: 'absolute', right: 6, bottom: 6, borderRadius: 18, backgroundColor: Colors.surface },
  posterColumn: { alignSelf: 'flex-start', gap: 8 },
  actions: { flexDirection: 'row', gap: 6 },
  action: { flex: 1, minWidth: 0, minHeight: 44, paddingHorizontal: 5, paddingVertical: 6, borderRadius: 10,
    borderWidth: 1, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'center', gap: 4 },
  editAction: { backgroundColor: Colors.primary, borderColor: Colors.primaryLight },
  swapAction: { backgroundColor: '#164E63', borderColor: '#0E7490' },
  actionLabel: { flexShrink: 1, fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  disabled: { opacity: 0.5 },
});
