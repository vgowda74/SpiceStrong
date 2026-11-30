import React from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppThemeColor } from '@/src/theme/AppTheme';
import { Colors } from '@/src/theme';

/** Sibling of the form ScrollView so its primary action stays visible. */
export function WorkoutActionFooter({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const color = useAppThemeColor();
  return <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: Math.max(insets.bottom, 12),
    gap: 8, backgroundColor: color(Colors.surface), borderTopColor: color(Colors.border), borderTopWidth: 1 }}>
    {children}
  </View>;
}
