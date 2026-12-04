import { HeaderFrame } from '@/components/HeaderFrame';
import { BackButton } from '@/components/BackButton';
import { Typography } from '@/src/theme/typography';
import { cardDepth } from '@/src/theme/cardDepth';
import { BrandLockup } from '@/components/BrandName';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { APP_THEMES, CARD_STYLES, useAppTheme, useThemedStyles } from '@/src/theme/AppTheme';
import { Premium } from '@/src/theme/premium';

export default function ThemeScreen() {
  const router = useRouter();
  const { theme, cardStyle, setTheme, setCardStyle } = useAppTheme();
  const styles = useThemedStyles(baseStyles);
  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar style={theme === 'classic' ? 'light' : 'dark'} />
      <HeaderFrame style={styles.header}>
        <BackButton accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={styles.back} />
        <Text style={styles.title}>Theme</Text>
      </HeaderFrame>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.subtitle}>Choose your theme and card style. Saved automatically.</Text>
        {APP_THEMES.map(option => (
          <View key={option.id} style={[styles.option, cardDepth(theme, cardStyle), theme === option.id && styles.selected]}>
            <Pressable accessibilityRole="radio" accessibilityState={{ checked: theme === option.id }} accessibilityLabel={option.name} onPress={() => void setTheme(option.id)}>
              <View style={[styles.preview, { backgroundColor: option.swatches[0], borderRadius: cardStyle === 'rounded' ? 16 : 6 }]}>
                <View style={styles.previewTop}>
                  <View style={{ flex: 1, minWidth: 0 }}><BrandLockup variant="preview" theme={option.id} /></View>
                  <View style={styles.swatches}>{option.swatches.map(color => <View key={color} style={[styles.swatch, { backgroundColor: color }]} />)}</View>
                </View>
              </View>
              <View style={styles.optionHeader}><Text style={styles.optionTitle}>{option.name}</Text><Text style={styles.selection}>{theme === option.id ? '✓ Selected' : 'Choose'}</Text></View>
              <Text style={styles.description}>{option.description}</Text>
            </Pressable>
            <View accessibilityRole="radiogroup" accessibilityLabel={`${option.name} card style`} style={styles.styleChoices}>
              {CARD_STYLES.map(choice => <Pressable key={choice.id} accessibilityRole="radio" accessibilityLabel={`${option.name}, ${choice.name}`} accessibilityState={{ checked: theme === option.id && cardStyle === choice.id }}
                onPress={() => { void (async () => { if (theme !== option.id) await setTheme(option.id); await setCardStyle(choice.id); })(); }}
                style={({ pressed }) => [styles.styleChoice, {
                  borderColor: theme === option.id && cardStyle === choice.id ? option.swatches[1] : theme === 'performance' ? '#B7C6DA' : '#796656',
                  backgroundColor: theme === option.id && cardStyle === choice.id ? `${option.swatches[1]}18` : theme === 'performance' ? '#FFFFFF' : '#241D17',
                  opacity: pressed ? 0.7 : 1,
                }]}>
                <View style={[styles.radio, { borderColor: theme === option.id && cardStyle === choice.id ? option.swatches[1] : theme === 'performance' ? '#65758A' : '#C0AB97' }]}>
                  {theme === option.id && cardStyle === choice.id && <View style={[styles.radioDot, { backgroundColor: option.swatches[1] }]} />}
                </View>
                <Text style={[styles.styleLabel, theme === option.id && cardStyle === choice.id && { color: option.swatches[1] }]}>{choice.name}</Text>
              </Pressable>)}
            </View>
          </View>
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
  preview: { borderRadius: 6, padding: 10 },
  previewTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  swatches: { flexDirection: 'row', gap: 5 },
  swatch: { width: 12, height: 12, borderRadius: 12, borderWidth: 1, borderColor: '#CBD5E1' },
  optionHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 10 },
  optionTitle: { fontFamily: Typography.fontFamily, color: Premium.color.cream, fontSize: 17, fontWeight: '700' },
  selection: { fontFamily: Typography.fontFamily, color: Premium.color.creamMuted, fontSize: 13, fontWeight: '700' },
  styleChoices: { flexDirection: 'row', gap: 6, marginTop: 8 },
  styleChoice: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, minHeight: 44, borderWidth: 1, borderRadius: 8, paddingHorizontal: 4 },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  radioDot: { width: 8, height: 8, borderRadius: 4 },
  styleLabel: { fontFamily: Typography.fontFamily, color: Premium.color.cream, fontSize: 13, fontWeight: '600', flexShrink: 1 },
  description: { fontFamily: Typography.fontFamily, color: Premium.color.creamMuted, fontSize: Typography.label, lineHeight: 21, marginTop: 8 },
});
