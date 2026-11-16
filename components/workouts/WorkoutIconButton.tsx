import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '@/src/theme';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';

export type WorkoutIconButtonProps = {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  disabled?: boolean;
  destructive?: boolean;
};

export function WorkoutIconButton({ icon, label, onPress, disabled = false, destructive = false }: WorkoutIconButtonProps) {
  const s = useThemedStyles(styles);
  const color = useAppThemeColor();
  return <TouchableOpacity accessible accessibilityRole="button" accessibilityLabel={label}
    accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} activeOpacity={0.7}
    style={[s.button, disabled && s.disabled]}>
    <View pointerEvents="none" style={s.slot}>
      <Ionicons accessible={false} name={icon} size={20} allowFontScaling={false}
        color={color(destructive ? Colors.primary : Colors.text)} style={s.glyph} />
    </View>
  </TouchableOpacity>;
}

const styles = StyleSheet.create({
  button: {
    width: 44, height: 44, minWidth: 44, minHeight: 44, maxWidth: 44, maxHeight: 44,
    flexShrink: 0, padding: 0, paddingHorizontal: 0, paddingVertical: 0,
    borderRadius: 22, borderWidth: 1, borderColor: Colors.border,
    alignItems: 'center', justifyContent: 'center', overflow: 'visible',
  },
  slot: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  glyph: { width: 24, height: 24, lineHeight: 24, textAlign: 'center', includeFontPadding: false, overflow: 'visible' },
  disabled: { opacity: 0.45 },
});
