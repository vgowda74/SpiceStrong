import { Typography } from '@/src/theme/typography';
import { cardDepth } from '@/src/theme/cardDepth';
import { CardButton } from '@/components/CardButton';
import { Ionicons } from '@expo/vector-icons';
import { BrandLockup } from '@/components/BrandName';
import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { APP_THEMES, useAppTheme, useThemedStyles } from '@/src/theme/AppTheme';
import { Premium } from '@/src/theme/premium';

export default function ThemeScreen() {
  const router = useRouter();
  const { theme, setTheme } = useAppTheme();
  const styles = useThemedStyles(baseStyles);
  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar style={theme === 'classic' ? 'light' : 'dark'} />
      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={styles.back}><Ionicons name="arrow-back" size={24} color={theme === 'performance' ? '#172334' : '#F8F1E8'} /></TouchableOpacity>
        <Text style={styles.title}>Theme</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.subtitle}>Choose your cooking atmosphere. Your choice is saved automatically.</Text>
        {APP_THEMES.map(option => (
          <CardButton key={option.id} accessibilityRole="radio" accessibilityState={{ checked: theme === option.id }} accessibilityLabel={option.name} onPress={() => void setTheme(option.id)} activeOpacity={0.8} style={[styles.option, cardDepth(theme), theme === option.id && styles.selected]}>
            <View style={[styles.preview, { backgroundColor: option.swatches[0] }]}>
              <View style={styles.previewTop}><BrandLockup variant="preview" theme={option.id} /><View style={[styles.previewBadge, { backgroundColor: option.swatches[1] }]}><Text style={[styles.badgeText, { color: '#FFFFFF' }]}>Today</Text></View></View>
              <Text style={{ fontFamily: Typography.fontFamily, color: option.swatches[2], fontSize: Typography.label }}>Your next high-protein meal</Text>
              <View style={styles.swatches}>{option.swatches.map(color => <View key={color} style={[styles.swatch, { backgroundColor: color }]} />)}</View>
            </View>
            <View style={styles.optionHeader}><Text style={styles.optionTitle}>{option.name}</Text><Text style={styles.selection}>{theme === option.id ? '✓ Selected' : 'Choose'}</Text></View>
            <Text style={styles.description}>{option.description}</Text>
          </CardButton>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
const baseStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Premium.color.ink },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, gap: 12 },
  back: { minWidth: 44, minHeight: 44, justifyContent: 'center' },
  backText: { fontFamily: Typography.fontFamily, color: Premium.color.cream, fontSize: 38 },
  title: { color: Premium.color.cream, fontSize: Typography.pageTitle, fontFamily: Typography.fontFamily },
  content: { padding: 20, gap: 20 },
  subtitle: { fontFamily: Typography.fontFamily, color: Premium.color.creamMuted, fontSize: 15, lineHeight: 23 },
  option: { padding: 16, borderRadius: 6, backgroundColor: Premium.color.surface, borderWidth: 2, borderColor: Premium.color.line },
  selected: { borderColor: Premium.color.spice },
  preview: { borderRadius: 6, padding: 18, gap: 16 },
  previewTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  previewBadge: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 6 },
  badgeText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.caption, fontWeight: '700' },
  swatches: { flexDirection: 'row', gap: 8 },
  swatch: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: '#CBD5E1' },
  optionHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 16 },
  optionTitle: { fontFamily: Typography.fontFamily, color: Premium.color.cream, fontSize: 17, fontWeight: '700' },
  selection: { fontFamily: Typography.fontFamily, color: Premium.color.creamMuted, fontSize: 13, fontWeight: '700' },
  description: { fontFamily: Typography.fontFamily, color: Premium.color.creamMuted, fontSize: Typography.label, lineHeight: 21, marginTop: 8 },
});
