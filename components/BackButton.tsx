import React from 'react';
import { StyleSheet, TouchableOpacity, type TouchableOpacityProps } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useAppTheme } from '@/src/theme/AppTheme';

/** One navigation-back control: bold arrow, outlined circle, transparent center. */
export function BackButton({ style, disabled, accessibilityLabel = 'Back', ...props }: Omit<TouchableOpacityProps, 'children'>) {
  const { theme } = useAppTheme();
  const ink = theme === 'performance' ? '#172334' : '#F8F1E8';
  return <TouchableOpacity {...props} disabled={disabled} accessibilityRole="button" accessibilityLabel={accessibilityLabel}
    accessibilityState={{ ...props.accessibilityState, disabled: !!disabled }} activeOpacity={0.65}
    style={[style, styles.circle, { borderColor: ink, opacity: disabled ? 0.45 : 1 }]}>
    <MaterialIcons name="arrow-back" size={25} color={ink} accessible={false} />
  </TouchableOpacity>;
}

const styles = StyleSheet.create({
  circle: { width: 44, height: 44, minWidth: 44, minHeight: 44, maxWidth: 44, maxHeight: 44,
    flexGrow: 0, flexShrink: 0, alignItems: 'center', justifyContent: 'center', padding: 0,
    paddingHorizontal: 0, paddingVertical: 0, borderRadius: 22, borderWidth: 1.5,
    borderTopWidth: 1.5, borderRightWidth: 1.5, borderBottomWidth: 1.5, borderLeftWidth: 1.5,
    backgroundColor: 'transparent', shadowOpacity: 0, elevation: 0 },
});
