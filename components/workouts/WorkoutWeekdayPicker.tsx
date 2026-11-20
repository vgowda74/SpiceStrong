import { Typography } from '@/src/theme/typography';
import React from 'react';
import { Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { WEEKDAYS } from '@/src/workouts/domain';
import { useThemedStyles } from '@/src/theme/AppTheme';
import { workoutStyles } from './WorkoutUi';

/** JavaScript day numbers are preserved; planner mode rotates labels from today. */
export function WorkoutWeekdayPicker({ value, onChange, multiple = true, disabled = false, startFromToday = false }: {
  value: number[]; onChange: (days: number[]) => void; multiple?: boolean; disabled?: boolean;
  startFromToday?: boolean;
}) {
  const s = useThemedStyles(workoutStyles);
  const { width, fontScale } = useWindowDimensions();
  const wrap = width < 350 || fontScale > 1.75;
  const wide = fontScale > 2.5;
  const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const today = new Date().getDay();
  const days = startFromToday
    ? Array.from({ length: 7 }, (_, offset) => (today + offset) % 7)
    : [1, 2, 3, 4, 5, 6, 0];
  return <View accessibilityRole={multiple ? undefined : 'radiogroup'} style={{ flexDirection: 'row', flexWrap: wrap ? 'wrap' : 'nowrap', gap: 4 }}>
    {days.map(day => <TouchableOpacity key={day} accessibilityRole={multiple ? 'checkbox' : 'radio'}
      accessibilityLabel={names[day]} accessibilityState={{ checked: value.includes(day), disabled }} disabled={disabled}
      onPress={() => onChange(multiple ? value.includes(day) ? value.filter(item => item !== day) : [...value, day] : [day])}
      style={[s.button, value.includes(day) && s.primary, disabled && s.disabled, { flex: wrap ? undefined : 1, width: wrap ? wide ? '48%' : '23%' : undefined, paddingHorizontal: 0, minWidth: 0, borderRadius: 22 }]}>
      <Text style={[value.includes(day) ? s.primaryText : s.label, { fontFamily: Typography.fontFamily, fontSize: Typography.caption }]}>{WEEKDAYS[day].slice(0, 3)}</Text>
    </TouchableOpacity>)}
  </View>;
}
