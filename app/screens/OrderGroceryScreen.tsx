import { Typography } from '@/src/theme/typography';
import { useThemedStyles, useAppThemeColor } from '@/src/theme/AppTheme';
/**
 * OrderGroceryScreen.tsx — SpiceStrong
 * Coming soon: order groceries from Amazon Fresh, Instacart, Walmart.
 */

import React from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { PremiumScreen } from '../../components/PremiumScreen';
import { HomeButton } from '../../components/HomeButton';

const SURFACE = 'rgba(248,241,232,0.08)';
const BORDER = 'rgba(248,241,232,0.12)';
const ACCENT = '#E8A87C';

const SERVICES = [
  { name: 'Amazon Fresh', emoji: '📦', color: ACCENT },
  { name: 'Instacart', emoji: '🥕', color: ACCENT },
  { name: 'Walmart', emoji: '🏪', color: ACCENT },
];

export default function OrderGroceryScreen() {
  const themeColor = useAppThemeColor();
  const styles = useThemedStyles(baseStyles);
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <PremiumScreen style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
          <Text style={styles.back}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Order Groceries</Text>
        <HomeButton />
      </View>

      <View style={styles.content}>
        <Text style={styles.emoji}>🛍</Text>
        <Text style={styles.title}>Order Directly</Text>
        <Text style={styles.subtitle}>We're integrating with popular grocery delivery services so you can order ingredients directly from your list.</Text>

        {SERVICES.map((s) => (
          <View key={s.name} style={styles.serviceCard}>
            <Text style={styles.serviceEmoji}>{s.emoji}</Text>
            <Text style={styles.serviceName}>{s.name}</Text>
            <View style={[styles.comingSoonBadge, { backgroundColor: themeColor(s.color + '20') }]}>
              <Text style={[styles.comingSoonText, { color: themeColor(s.color) }]}>Coming Soon</Text>
            </View>
          </View>
        ))}

        <Text style={styles.note}>We'll notify you when ordering is available in your area.</Text>
      </View>
    </PremiumScreen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(248,241,232,0.12)',
  },
  backBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(13,11,9,0.54)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.32)',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.32, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
      android: { elevation: 6 },
    }),
  },
  back: { fontFamily: Typography.fontFamily, fontSize: 28, lineHeight: 30, color: '#FFFFFF', fontWeight: '700' },
  headerTitle: { fontSize: Typography.cardTitle, fontWeight: '700', color: '#FFFFFF', fontFamily: Typography.fontFamily },
  content: { flex: 1, alignItems: 'center', paddingTop: 50, paddingHorizontal: 30 },
  emoji: { fontSize: 64, marginBottom: 16 },
  title: { fontSize: Typography.pageTitle, fontWeight: '700', color: '#FFFFFF', fontFamily: Typography.fontFamily, marginBottom: 10 },
  subtitle: { fontFamily: Typography.fontFamily, fontSize: Typography.label, color: 'rgba(255,255,255,0.50)', textAlign: 'center', lineHeight: 22, marginBottom: 30 },
  serviceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    backgroundColor: SURFACE,
    borderRadius: 14,
    paddingVertical: 16,
    paddingHorizontal: 18,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: BORDER,
    gap: 14,
  },
  serviceEmoji: { fontSize: 28 },
  serviceName: { fontFamily: Typography.fontFamily, flex: 1, fontSize: Typography.body, fontWeight: '700', color: '#FFFFFF' },
  comingSoonBadge: {
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  comingSoonText: { fontFamily: Typography.fontFamily, fontSize: 11, fontWeight: '700' },
  note: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, color: 'rgba(255,255,255,0.30)', textAlign: 'center', marginTop: 20 },
});

// Share the original palette with themed component styles.
const baseStyles = styles;
