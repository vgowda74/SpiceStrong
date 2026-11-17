import { Typography } from '@/src/theme/typography';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useAppTheme } from '@/src/theme/AppTheme';
import { HomeButton } from '@/components/HomeButton';

export function useRecipeCreationTheme() {
  const { theme } = useAppTheme();
  return theme === 'performance'
    ? { background: '#FFFFFF', card: '#F5F7FB', text: '#172334', secondary: '#526175', border: '#DCE4EF', primary: '#1664D9', onPrimary: '#FFFFFF', danger: '#B42332' }
    : { background: '#0D0B09', card: '#1D1814', text: '#F8F1E8', secondary: '#D8C8B8', border: '#44352B', primary: '#A94724', onPrimary: '#FFFFFF', danger: '#F39A9A' };
}
export function RecipeCreationHeader({ title, titleSize = 25 }: { title: string; titleSize?: number }) {
  const router = useRouter();
  const color = useRecipeCreationTheme();
  return <View style={styles.header}>
    <View style={styles.control}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={[styles.back, { backgroundColor: color.card, borderColor: color.border }]}>
        <Ionicons name="arrow-back" size={24} color={color.text} />
      </TouchableOpacity>
    </View>
    <Text accessibilityRole="header" accessibilityLabel={title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}
      style={[styles.title, { fontFamily: Typography.fontFamily, color: color.text, fontSize: titleSize }]}>{title}</Text>
    <View style={styles.control}><HomeButton /></View>
  </View>;
}
const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 16, gap: 10 },
  control: { width: 46, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  back: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, minWidth: 0, fontWeight: '700', textAlign: 'center', fontFamily: Typography.fontFamily },
});
