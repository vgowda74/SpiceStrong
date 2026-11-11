import { Stack } from 'expo-router';
import React from 'react';
import { useAppTheme } from '@/src/theme/AppTheme';
export const unstable_settings = { initialRouteName: 'index' };
export default function AuthLayout() {
  const { theme } = useAppTheme();
  return <Stack screenOptions={{ headerShown: false, gestureEnabled: false, contentStyle: { backgroundColor: theme === 'performance' ? '#FFFFFF' : '#0F0F0F' } }} />;
}
