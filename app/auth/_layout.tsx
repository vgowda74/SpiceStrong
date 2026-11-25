import { Redirect, Stack, usePathname } from 'expo-router';
import React from 'react';
import { useAppTheme } from '@/src/theme/AppTheme';
import { useAuth } from '@/src/auth/AuthProvider';
export const unstable_settings = { initialRouteName: 'index' };
export default function AuthLayout() {
  const { theme } = useAppTheme();
  const auth = useAuth();
  const path = usePathname();
  const previewRoute = ['/auth/fitness-profile', '/auth/meal-choice', '/auth/meal-plan', '/auth/meal-preview', '/auth/workout-plan', '/auth/workout-preview', '/auth/join'].includes(path);
  if (previewRoute && (!auth.introSeen || !auth.termsAccepted)) return <Redirect href="/auth" />;
  return <Stack screenOptions={{ headerShown: false, gestureEnabled: false, contentStyle: { backgroundColor: theme === 'performance' ? '#FFFFFF' : '#0F0F0F' } }} />;
}
