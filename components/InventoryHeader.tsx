import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useAppThemeColor } from '@/src/theme/AppTheme';
import { BrandLockup } from './BrandName';
import { HomeButton } from './HomeButton';

export function InventoryHeader({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const color = useAppThemeColor();
  return <View>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 }}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()}
        style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="arrow-back" size={24} color={color('#F8F1E8')} />
      </TouchableOpacity>
      <View style={{ flex: 1, minWidth: 0, alignItems: 'center' }}><BrandLockup /></View>
      <HomeButton />
    </View>
    <View style={{ paddingHorizontal: 16, paddingBottom: 14 }}>{children}</View>
  </View>;
}
