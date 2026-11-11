import { Stack } from 'expo-router';
import React from 'react';
import { useAppTheme } from '@/src/theme/AppTheme';
export default function AppScreensLayout() {
  const { theme } = useAppTheme();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme === 'performance' ? '#FFFFFF' : '#0F0F0F' } }} />;
}
