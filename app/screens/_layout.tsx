import { Stack, usePathname } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import { useAppTheme } from '@/src/theme/AppTheme';
import { FloatingMainNavigation, MAIN_NAVIGATION_ROUTES } from '@/components/FloatingMainNavigation';
export default function AppScreensLayout() {
  const { theme } = useAppTheme();
  const pathname = usePathname();
  const backgroundColor = theme === 'performance' ? '#FFFFFF' : '#0F0F0F';
  return <View style={{ flex: 1, backgroundColor }}><View style={{ flex: 1 }}><Stack screenOptions={{ headerShown: false, orientation: 'portrait_up', contentStyle: { backgroundColor } }}>
    <Stack.Screen name="WorkoutSessionScreen" options={{ orientation: 'default' }} />
  </Stack></View>{MAIN_NAVIGATION_ROUTES.includes(pathname) && <FloatingMainNavigation />}</View>;
}
