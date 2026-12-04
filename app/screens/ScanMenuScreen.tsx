import { HeaderFrame } from '@/components/HeaderFrame';
import { BackButton } from '@/components/BackButton';
import { Typography } from '@/src/theme/typography';
import { useThemedStyles, useAppThemeColor } from '@/src/theme/AppTheme';
/**
 * ScanMenuScreen.tsx — SpiceStrong
 * Restaurant menu scanner — photograph a menu, get high-protein recommendations.
 * - Claude identifies menu items + estimates macros
 * - Color-coded: green (high protein), yellow (moderate), red (avoid)
 * - Dietary restriction flags
 * - "Best choice for your goals" recommendation
 */

import React, { useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { getDietaryRestrictions } from '../../services/dietaryService';
import { trackEvent } from '../../services/analyticsService';
import { PremiumScreen } from '../../components/PremiumScreen';
import { getDietPreference, hasNonVegText } from '../../src/utils/dietPreference';
import { HomeButton } from '../../components/HomeButton';
import { ProcessingRing } from '../../components/ProcessingRing';
import { invokeAnthropicMessages } from '../../services/anthropicService';

const ORANGE = '#8F3A1F';
const SURFACE = 'rgba(248,241,232,0.08)';
const BORDER = 'rgba(248,241,232,0.12)';
const GREEN = '#22C55E';
const YELLOW = '#F59E0B';
const RED = '#EF4444';
const MIN_SPICESTRONG_PROTEIN_DENSITY = 6.4;

interface MenuItem {
  name: string;
  description: string;
  estimatedCalories: number;
  estimatedProteinG: number;
  estimatedCarbsG: number;
  estimatedFatG: number;
  proteinDensity: number;
  rating: 'excellent' | 'good' | 'poor' | 'avoid';
  dietaryFlags: string[];
  recommendation: string;
}

function getProteinDensity(item: Pick<MenuItem, 'estimatedCalories' | 'estimatedProteinG'>): number {
  return item.estimatedCalories > 0 ? (item.estimatedProteinG / item.estimatedCalories) * 100 : 0;
}

function isVegetarianSafeMenuItem(item: Pick<MenuItem, 'name' | 'description'>): boolean {
  return !hasNonVegText(`${item.name ?? ''} ${item.description ?? ''}`);
}

export default function ScanMenuScreen() {
  const themeColor = useAppThemeColor();
  const styles = useThemedStyles(baseStyles);
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [imageUri, setImageUri] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [bestChoice, setBestChoice] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [restaurantName, setRestaurantName] = useState('');

  const pickImage = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return;
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 0.8,
    });
    if (!result.canceled && result.assets?.[0]) {
      setImageUri(result.assets[0].uri);
      setMenuItems([]);
      setError(null);
      setBestChoice('');
      analyzeMenu(result.assets[0].uri);
    }
  };

  const analyzeMenu = async (uri: string) => {
    setScanning(true);
    setError(null);
    trackEvent('scan_menu', { screen: 'ScanMenuScreen' });
    try {
      const manipulated = await manipulateAsync(
        uri,
        [{ resize: { width: 1024 } }],
        { compress: 0.5, format: SaveFormat.JPEG, base64: true },
      );
      const b64 = manipulated.base64 || '';

      // Get dietary restrictions
      const dietary = await getDietaryRestrictions();
      const dietaryContext = dietary.allergenTags.length > 0
        ? `User's dietary restrictions: ${dietary.allergenTags.join(', ')}.`
        : '';
      const dietPreference = await getDietPreference();
      const foodPreferenceContext = dietPreference === 'veg'
        ? 'The user selected Vegetarian as their default dietary choice. Do not list meat, eggs, fish, prawns, shrimp, seafood, gelatin, or any other non-vegetarian dishes. Only return vegetarian items; if no vegetarian item is visible, return an empty items array and a vegetarian-safe bestChoice message.'
        : dietPreference === 'nonveg'
          ? 'The user selected Non-vegetarian as their default dietary choice. Vegetarian and non-vegetarian dishes are allowed, but every suggested item must still satisfy the SpiceStrong protein-density floor.'
          : 'The user has not selected a default vegetarian/non-vegetarian dietary choice. Do not assume a preference, but every suggested item must still satisfy the SpiceStrong protein-density floor.';

      const data = await invokeAnthropicMessages({
        model: 'claude-sonnet-4-6',
        max_tokens: 3000,
        system: `You are a fitness nutrition expert analyzing a restaurant menu. For each menu item visible, estimate macros and rate it for a high-protein fitness diet.

${dietaryContext}
${foodPreferenceContext}

Only suggest menu options that pass SpiceStrong's minimum nutrition criteria:
- estimatedProteinG / estimatedCalories * 100 must be >= ${MIN_SPICESTRONG_PROTEIN_DENSITY}
- Do not include items below this threshold in "items"
- "bestChoice" must be selected from the returned items only

Return ONLY this JSON:
{
  "restaurantName": "Restaurant name if visible, or 'Restaurant Menu'",
  "bestChoice": "Name of the single best item for high-protein fitness goals with a brief reason why",
  "items": [
    {
      "name": "Dish name",
      "description": "Brief description from menu",
      "estimatedCalories": number,
      "estimatedProteinG": number,
      "estimatedCarbsG": number,
      "estimatedFatG": number,
      "rating": "excellent|good|poor|avoid",
      "dietaryFlags": ["Contains dairy", "High sodium"],
      "recommendation": "One sentence — why it's good or bad for fitness"
    }
  ]
}

RATING RULES:
- "excellent": proteinG/calories*100 >= ${MIN_SPICESTRONG_PROTEIN_DENSITY} AND reasonable macros
- "good": proteinG/calories*100 >= ${MIN_SPICESTRONG_PROTEIN_DENSITY} but macros are less balanced than excellent
- "poor": low protein density OR very high fat/carbs
- "avoid": fried, heavy cream, excessive sugar, very low protein

Because sub-threshold items are not valid SpiceStrong suggestions, returned items should normally be rated "excellent". Only use lower ratings if you need to preserve visible menu context, but never choose them as bestChoice.

If the image is NOT a menu, return: {"error": "not_menu"}
Estimate portions as typically served at restaurants (larger than home portions).`,
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } },
            { type: 'text', text: 'Analyze this restaurant menu. Rate each item for high-protein fitness nutrition.' },
          ],
        }],
      });
      const text = data.content?.[0]?.text || '';
      const start = text.indexOf('{');
      let depth = 0, end = -1;
      for (let i = start; i < text.length; i++) {
        if (text[i] === '{') depth++;
        if (text[i] === '}') { depth--; if (depth === 0) { end = i + 1; break; } }
      }
      if (end === -1) throw new Error('Could not parse menu');
      const parsed = JSON.parse(text.slice(start, end));

      if (parsed.error === 'not_menu') {
        setError('This doesn\'t look like a restaurant menu. Try a clearer photo of the menu.');
        setScanning(false);
        return;
      }

      setRestaurantName(parsed.restaurantName || 'Restaurant Menu');

      const items: MenuItem[] = (parsed.items || [])
        .map((item: any) => ({
          ...item,
          estimatedCalories: Number(item.estimatedCalories) || 0,
          estimatedProteinG: Number(item.estimatedProteinG) || 0,
          estimatedCarbsG: Number(item.estimatedCarbsG) || 0,
          estimatedFatG: Number(item.estimatedFatG) || 0,
        }))
        .map((item: MenuItem) => ({
          ...item,
          proteinDensity: getProteinDensity(item),
        }))
        .filter((item: MenuItem) => {
          const passesDefaultDiet = dietPreference !== 'veg' || isVegetarianSafeMenuItem(item);
          return passesDefaultDiet && item.proteinDensity >= MIN_SPICESTRONG_PROTEIN_DENSITY;
        });

      // Sort: excellent first, then good, poor, avoid
      const ratingOrder = { excellent: 0, good: 1, poor: 2, avoid: 3 };
      items.sort((a: MenuItem, b: MenuItem) => (ratingOrder[a.rating] ?? 3) - (ratingOrder[b.rating] ?? 3));

      const parsedBestChoice = String(parsed.bestChoice || '');
      const bestChoiceAllowed =
        parsedBestChoice &&
        (dietPreference !== 'veg' || isVegetarianSafeMenuItem({ name: parsedBestChoice, description: '' })) &&
        items.some((item) => parsedBestChoice.toLowerCase().includes(item.name.toLowerCase()));

      if (items.length === 0) {
        setBestChoice('');
        setError(
          dietPreference === 'veg'
            ? `No vegetarian menu options passed SpiceStrong's ${MIN_SPICESTRONG_PROTEIN_DENSITY}g protein per 100 calorie minimum.`
            : `No menu options passed SpiceStrong's ${MIN_SPICESTRONG_PROTEIN_DENSITY}g protein per 100 calorie minimum.`
        );
        setScanning(false);
        return;
      }

      setBestChoice(bestChoiceAllowed ? parsedBestChoice : `${items[0].name} - highest-ranked option that passes SpiceStrong's ${MIN_SPICESTRONG_PROTEIN_DENSITY}g protein per 100 calorie minimum.`);
      setMenuItems(items);
    } catch (err: any) {
      setError(err?.message || 'Could not analyze the menu.');
    } finally {
      setScanning(false);
    }
  };

  const ratingConfig = {
    excellent: { color: themeColor(GREEN), emoji: '🟢', label: 'Excellent' },
    good: { color: themeColor(YELLOW), emoji: '🟡', label: 'Good' },
    poor: { color: themeColor(ORANGE), emoji: '🟠', label: 'Poor' },
    avoid: { color: themeColor(RED), emoji: '🔴', label: 'Avoid' },
  };

  return (
    <PremiumScreen style={[styles.container, { paddingTop: insets.top }]}>
      <HeaderFrame style={styles.header}>
        <BackButton style={styles.backBtn} onPress={() => router.back()} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} />
        <Text style={styles.headerTitle}>Scan Menu</Text>
        <HomeButton />
      </HeaderFrame>

      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 40 }]} showsVerticalScrollIndicator={false}>

        {/* Upload */}
        {!imageUri && !scanning && menuItems.length === 0 && (
          <View style={styles.uploadSection}>
            <Text style={styles.uploadEmoji}>🍽</Text>
            <Text style={styles.uploadTitle}>Eating Out?</Text>
            <Text style={styles.uploadSub}>Photograph the menu and we'll find the best high-protein options for you</Text>
            <TouchableOpacity style={styles.cameraBtn} onPress={pickImage} activeOpacity={0.8}>
              <Text style={styles.cameraBtnText}>📷 Photograph Menu</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Scanning */}
        {scanning && (
          <View style={styles.scanningWrap}>
            <ProcessingRing
              label="Analyzing menu..."
              sublabel="Finding the best options for your fitness goals"
              expectedMs={10000}
            />
          </View>
        )}

        {/* Error */}
        {error && (
          <View style={styles.errorWrap}>
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity style={styles.retryBtn} onPress={() => { setImageUri(null); setError(null); }}>
              <Text style={styles.retryBtnText}>Try Again</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Results */}
        {menuItems.length > 0 && (
          <>
            {/* Menu preview */}
            {imageUri && <Image source={{ uri: imageUri }} style={styles.menuPreview} contentFit="cover" />}

            {/* Restaurant name */}
            <Text style={styles.restaurantName}>{restaurantName}</Text>
            <Text style={styles.itemCount}>{menuItems.length} items analyzed</Text>

            {/* Best choice card */}
            {bestChoice && (
              <View style={styles.bestChoiceCard}>
                <Text style={styles.bestChoiceTitle}>⭐ Best Choice for Your Goals</Text>
                <Text style={styles.bestChoiceText}>{bestChoice}</Text>
              </View>
            )}

            {/* Legend */}
            <View style={styles.legend}>
              <Text style={[styles.legendItem, { color: themeColor(GREEN) }]}>🟢 Excellent</Text>
              <Text style={[styles.legendItem, { color: themeColor(YELLOW) }]}>🟡 Good</Text>
              <Text style={[styles.legendItem, { color: themeColor(ORANGE) }]}>🟠 Poor</Text>
              <Text style={[styles.legendItem, { color: themeColor(RED) }]}>🔴 Avoid</Text>
            </View>

            {/* Menu items */}
            {menuItems.map((item, i) => {
              const config = ratingConfig[item.rating] || ratingConfig.poor;
              return (
                <View key={i} style={[styles.itemCard, { borderLeftColor: themeColor(config.color), borderLeftWidth: 3 }]}>
                  <View style={styles.itemHeader}>
                    <Text style={styles.itemName}>{item.name}</Text>
                    <View style={[styles.ratingBadge, { backgroundColor: themeColor(config.color + '20') }]}>
                      <Text style={[styles.ratingText, { color: themeColor(config.color) }]}>{config.emoji} {config.label}</Text>
                    </View>
                  </View>
                  {item.description && <Text style={styles.itemDesc}>{item.description}</Text>}

                  {/* Macros */}
                  <View style={styles.itemMacros}>
                    <Text style={styles.itemMacroCal}>🔥 {item.estimatedCalories} cal</Text>
                    <Text style={[styles.itemMacro, { color: themeColor(ORANGE) }]}>💪 {item.estimatedProteinG}g P</Text>
                    <Text style={styles.itemMacro}>{item.estimatedCarbsG}g C</Text>
                    <Text style={styles.itemMacro}>{item.estimatedFatG}g F</Text>
                  </View>

                  {/* Protein density */}
                  <Text style={[styles.itemDensity, { color: themeColor(item.proteinDensity >= 6.4 ? GREEN : item.proteinDensity >= 4 ? YELLOW : RED) }]}>
                    {item.proteinDensity.toFixed(1)}g protein/100 cal {item.proteinDensity >= 6.4 ? '✅' : ''}
                  </Text>

                  {/* Recommendation */}
                  <Text style={styles.itemRec}>{item.recommendation}</Text>

                  {/* Dietary flags */}
                  {item.dietaryFlags?.length > 0 && (
                    <View style={styles.flagsRow}>
                      {item.dietaryFlags.map((flag, fi) => (
                        <Text key={fi} style={styles.flagText}>⚠️ {flag}</Text>
                      ))}
                    </View>
                  )}
                </View>
              );
            })}

            {/* Scan another */}
            <TouchableOpacity style={styles.scanAnotherBtn} onPress={() => { setImageUri(null); setMenuItems([]); setBestChoice(''); setError(null); }}>
              <Text style={styles.scanAnotherText}>Scan Another Menu</Text>
            </TouchableOpacity>
          </>
        )}
      </ScrollView>
    </PremiumScreen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: BORDER,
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
  scroll: { paddingHorizontal: 20, paddingTop: 20 },

  // Upload
  uploadSection: { alignItems: 'center', paddingTop: 40, gap: 10 },
  uploadEmoji: { fontSize: 64 },
  uploadTitle: { fontSize: Typography.pageTitle, fontWeight: '700', color: '#FFFFFF', fontFamily: Typography.fontFamily },
  uploadSub: { fontFamily: Typography.fontFamily, fontSize: Typography.label, color: 'rgba(255,255,255,0.50)', textAlign: 'center', lineHeight: 22, paddingHorizontal: 10 },
  cameraBtn: { marginTop: 20, backgroundColor: ORANGE, borderRadius: 6, paddingVertical: 14, paddingHorizontal: 32 },
  cameraBtnText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.body, fontWeight: '600' },

  // Scanning
  scanningWrap: { alignItems: 'center', paddingTop: 60, paddingBottom: 20 },

  // Error
  errorWrap: { alignItems: 'center', paddingTop: 40, gap: 12 },
  errorText: { fontFamily: Typography.fontFamily, fontSize: Typography.label, color: RED, textAlign: 'center' },
  retryBtn: { backgroundColor: ORANGE, borderRadius: 6, paddingVertical: 12, paddingHorizontal: 24 },
  retryBtnText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.label, fontWeight: '600' },

  // Results
  menuPreview: { width: '100%', height: 140, borderRadius: 6, marginBottom: 12 },
  restaurantName: { fontSize: 22, fontWeight: '700', color: '#FFFFFF', fontFamily: Typography.fontFamily },
  itemCount: { fontFamily: Typography.fontFamily, fontSize: 13, color: 'rgba(255,255,255,0.40)', marginBottom: 12 },

  // Best choice
  bestChoiceCard: { backgroundColor: 'rgba(34,197,94,0.10)', borderRadius: 6, borderWidth: 1, borderColor: 'rgba(34,197,94,0.30)', padding: 16, marginBottom: 14 },
  bestChoiceTitle: { fontFamily: Typography.fontFamily, fontSize: Typography.label, fontWeight: '700', color: GREEN, marginBottom: 6 },
  bestChoiceText: { fontFamily: Typography.fontFamily, fontSize: Typography.label, color: 'rgba(255,255,255,0.80)', lineHeight: 20 },

  // Legend
  legend: { flexDirection: 'row', gap: 12, marginBottom: 14, justifyContent: 'center' },
  legendItem: { fontFamily: Typography.fontFamily, fontSize: 11, fontWeight: '700' },

  // Item cards
  itemCard: { backgroundColor: SURFACE, borderRadius: 6, borderWidth: 1, borderColor: BORDER, padding: 16, marginBottom: 10 },
  itemHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 },
  itemName: { fontFamily: Typography.fontFamily, fontSize: Typography.body, fontWeight: '700', color: '#FFFFFF', flex: 1, marginRight: 8 },
  ratingBadge: { borderRadius: 6, paddingHorizontal: 10, paddingVertical: 4 },
  ratingText: { fontFamily: Typography.fontFamily, fontSize: 11, fontWeight: '700' },
  itemDesc: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, color: 'rgba(255,255,255,0.45)', marginBottom: 8 },
  itemMacros: { flexDirection: 'row', gap: 8, marginBottom: 6 },
  itemMacroCal: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, fontWeight: '700', color: '#FFFFFF', backgroundColor: 'rgba(143,58,31,0.20)', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  itemMacro: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, fontWeight: '600', color: 'rgba(255,255,255,0.60)' },
  itemDensity: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, fontWeight: '700', marginBottom: 6 },
  itemRec: { fontFamily: Typography.fontFamily, fontSize: 13, color: 'rgba(255,255,255,0.65)', lineHeight: 19, marginBottom: 6 },
  flagsRow: { gap: 3 },
  flagText: { fontFamily: Typography.fontFamily, fontSize: 11, color: RED, fontWeight: '600' },

  // Scan another
  scanAnotherBtn: { backgroundColor: 'rgba(255,255,255,0.10)', borderRadius: 6, paddingVertical: 14, alignItems: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)', marginTop: 8 },
  scanAnotherText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});

// Share the original palette with themed component styles.
const baseStyles = styles;
