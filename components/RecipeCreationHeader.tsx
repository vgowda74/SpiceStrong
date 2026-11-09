import React from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useAppTheme } from '@/src/theme/AppTheme';

export function useRecipeCreationTheme() {
  const { theme } = useAppTheme();
  return theme === 'performance'
    ? { background: '#FFFFFF', card: '#F5F7FB', text: '#172334', secondary: '#526175', border: '#DCE4EF', primary: '#1664D9', onPrimary: '#FFFFFF', danger: '#B42332' }
    : { background: '#0D0B09', card: '#1D1814', text: '#F8F1E8', secondary: '#D8C8B8', border: '#44352B', primary: '#A94724', onPrimary: '#FFFFFF', danger: '#F39A9A' };
}
export function RecipeCreationHeader({ title }: { title: string }) {
  const router = useRouter();
  const color = useRecipeCreationTheme();
  return <View style={styles.header}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={[styles.back, { backgroundColor: color.card, borderColor: color.border }]}>
      <Ionicons name="arrow-back" size={24} color={color.text} />
    </TouchableOpacity>
    <Text style={[styles.title, { color: color.text }]}>{title}</Text>
  </View>;
}
const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 16, gap: 14 },
  back: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 25, fontWeight: '700', fontFamily: Platform.select({ ios: 'PlayfairDisplay_700Bold', android: 'serif', default: 'serif' }) },
});
