import React from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/src/theme/AppTheme';
import { NutritionWidgetControl } from '@/components/NutritionWidgetControl';

export default function PreferencesScreen() {
  const router = useRouter();
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const ink = light ? '#172334' : '#F8F1E8';
  return <SafeAreaView style={{ flex: 1, backgroundColor: light ? '#FFFFFF' : '#0F0F0F' }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', padding: 16, gap: 12 }}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={{ padding: 10 }}><Ionicons name="arrow-back" size={26} color={ink} /></TouchableOpacity>
      <Text style={{ color: ink, fontSize: 26, fontWeight: '800' }}>Preferences</Text>
    </View>
    <ScrollView contentContainerStyle={{ padding: 20 }}>
      <Text style={{ color: ink, fontSize: 20, fontWeight: '800' }}>Live Activity</Text>
      <NutritionWidgetControl />
    </ScrollView>
  </SafeAreaView>;
}
