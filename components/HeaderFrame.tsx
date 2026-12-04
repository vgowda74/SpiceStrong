import React from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import { useAppTheme } from '@/src/theme/AppTheme';

/** A consistent, theme-aware separator below navigation headers. */
export function HeaderFrame({ style, ...props }: ViewProps) {
  const { theme } = useAppTheme();
  return <View {...props} style={[style, {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme === 'performance' ? '#DCE4EF' : '#44352B',
  }]} />;
}
