import { Typography } from '@/src/theme/typography';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useAppTheme } from '@/src/theme/AppTheme';
import { cardDepth, cardPressedDepth } from '@/src/theme/cardDepth';

const BUTTONS = {
  nutrition: { title: 'Nutrition IQ', emoji: '🧠', trailing: '✨' },
  receipt: { title: 'Scan Receipt', emoji: '🧾', trailing: '📷' },
};

/** A short, raised action with a visible press-down state in both app themes. */
export function InventoryActionButton({ kind, disabled = false, onPress }: {
  kind: keyof typeof BUTTONS;
  disabled?: boolean;
  onPress: () => void;
}) {
  const button = BUTTONS[kind];
  const { theme, cardStyle } = useAppTheme();
  const light = theme === 'performance';
  const rounded = cardStyle === 'rounded';
  const colors: readonly [string, string, string] = light ? ['#F8FAFE', '#EAF1FA', '#D9E6F8'] : ['#30261F', '#241B15', '#1D1814'];
  return <Pressable accessibilityRole="button" accessibilityLabel={button.title}
    accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.base, cardDepth(theme, cardStyle), { backgroundColor: light ? '#EAF1FA' : '#241B15', opacity: disabled ? 0.5 : 1 }, pressed && !disabled && cardPressedDepth(cardStyle)]}>
    <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.face, { minHeight: rounded ? 59 : 54, borderRadius: rounded ? 21 : 5 }]}>
      <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.emojiBubble}>
        <Text style={styles.emoji}>{button.emoji}</Text>
      </View>
      <Text style={[styles.title, { color: light ? '#172334' : '#F8F1E8', textShadowColor: light ? 'transparent' : '#00000033' }]}>{button.title}</Text>
      <Text accessible={false} accessibilityElementsHidden importantForAccessibility="no" style={styles.emoji}>{button.trailing}</Text>
    </LinearGradient>
  </Pressable>;
}

const styles = StyleSheet.create({
  base: { marginBottom: 14 },
  face: { minHeight: 56, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 6, flexDirection: 'row', alignItems: 'center', gap: 10 },
  emojiBubble: { width: 32, height: 32, borderRadius: 6, backgroundColor: '#FFFFFF26', alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 21 },
  title: { fontFamily: Typography.fontFamily, flex: 1, flexShrink: 1, color: '#FFFFFF', fontSize: Typography.sectionTitle, fontWeight: '700', textAlign: 'center', textShadowColor: '#00000033', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
});
