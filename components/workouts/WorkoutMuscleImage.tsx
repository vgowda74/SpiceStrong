import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Colors } from '@/src/theme';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { MUSCLE_FOCUS_OPTIONS } from '@/src/workouts/muscleFocus';
import { MuscleFocusIcon } from './MuscleFocusIcon';

export type WorkoutMuscleImageProps = {
  muscle: string;
  /** Total square size, including the frame. */
  size?: number;
  /** Use when the surrounding card already announces the muscle group. */
  decorative?: boolean;
  style?: StyleProp<ViewStyle>;
};

const normalize = (value: string) => value.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
const ALIASES: Record<string, string> = {
  quadriceps: 'quads', quadricep: 'quads', quad: 'quads',
  hamstring: 'hamstrings', calf: 'calves',
  bicep: 'biceps', tricep: 'triceps', shoulder: 'shoulders', forearm: 'forearms',
  abdominals: 'abs', abdomen: 'abs', abdominal: 'abs', core: 'abs', obliques: 'abs',
};

/** Small local schematic from the same anatomy family used in workout setup. */
export function WorkoutMuscleImage({ muscle, size = 64, decorative = false, style }: WorkoutMuscleImageProps) {
  const s = useThemedStyles(styles);
  const color = useAppThemeColor();
  const name = normalize(muscle);
  const alias = ALIASES[name] ?? name;
  const focus = MUSCLE_FOCUS_OPTIONS.find(option => normalize(option.id) === alias
    || normalize(option.label) === alias || option.muscles.some(value => normalize(value) === alias));
  // Unknown/custom or whole-body labels retain a neutral figure. Never
  // highlight an unrelated muscle just to fill an empty catalog mapping.
  return <View accessible={!decorative} accessibilityRole={decorative ? undefined : 'image'}
    accessibilityLabel={decorative ? undefined : `${muscle.trim() || 'Muscle group'} diagram`}
    accessibilityElementsHidden={decorative} importantForAccessibility={decorative ? 'no-hide-descendants' : 'auto'}
    style={[s.frame, { width: size, height: size }, style]}>
    <MuscleFocusIcon muscle={focus?.id ?? ''} selected={!!focus} accent={color(Colors.primaryLight)} size={Math.max(1, size - 8)} />
  </View>;
}

const styles = StyleSheet.create({
  frame: { flexShrink: 0, borderWidth: 1, borderColor: Colors.border, borderRadius: 14,
    backgroundColor: Colors.surfaceLight, alignItems: 'center', justifyContent: 'center' },
});
