import { HeaderFrame } from '@/components/HeaderFrame';
import { BackButton } from '@/components/BackButton';
import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAppThemeColor } from '@/src/theme/AppTheme';
import { BrandLockup } from './BrandName';
import { HomeButton } from './HomeButton';

export function InventoryHeader({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const color = useAppThemeColor();
  return <View>
    <HeaderFrame style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 }}>
      <BackButton accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }} />
      <View style={{ flex: 1, minWidth: 0, alignItems: 'center' }}><BrandLockup /></View>
      <HomeButton />
    </HeaderFrame>
    <View style={{ paddingHorizontal: 16, paddingBottom: 14 }}>{children}</View>
  </View>;
}
