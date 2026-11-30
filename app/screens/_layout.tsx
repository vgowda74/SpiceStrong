import { Stack } from 'expo-router';
import React from 'react';
import { useAppTheme } from '@/src/theme/AppTheme';
export default function AppScreensLayout() {
  const { theme } = useAppTheme();
  return <Stack screenOptions={{ headerShown: false, orientation: 'portrait_up', contentStyle: { backgroundColor: theme === 'performance' ? '#FFFFFF' : '#0F0F0F' } }}>
    <Stack.Screen name="WorkoutSessionScreen" options={{ orientation: 'default' }} />
  </Stack>;
}
