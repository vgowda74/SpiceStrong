import { HeaderFrame } from '@/components/HeaderFrame';
import { BackButton } from '@/components/BackButton';
import { Typography } from '@/src/theme/typography';
import { BrandName } from '@/components/BrandName';
import { useThemedStyles, useAppThemeColor } from '@/src/theme/AppTheme';
/**
 * DietaryRestrictionsScreen.tsx
 * Lets users set dietary preferences and allergen-free requirements.
 * Settings are saved to Supabase (via dietaryService) and applied globally.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ProcessingRing } from '../../components/ProcessingRing';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import {
  getDietaryRestrictions,
  saveDietaryRestrictions,
} from '../../services/dietaryService';
import { PremiumScreen } from '../../components/PremiumScreen';
import { getDietPreference, setDietPreference, type DietPreference } from '../../src/utils/dietPreference';
import { HomeButton } from '../../components/HomeButton';

const ORANGE = '#8F3A1F';
const SURFACE = 'rgba(248,241,232,0.08)';
const BORDER = 'rgba(248,241,232,0.12)';

const DIETARY_OPTIONS = [
  { key: 'High protein', emoji: '💪', desc: '≥30g protein per serving' },
  { key: 'Low fat',      emoji: '🥗', desc: '<10g fat per serving' },
  { key: 'Low carb',     emoji: '🌾', desc: '<25g carbs per serving' },
  { key: 'Keto',         emoji: '🥑', desc: 'Low carb + fat-dominant' },
  { key: 'Low calorie',  emoji: '⚖️', desc: '<400 cal per serving' },
  { key: 'Low sodium',   emoji: '🧂', desc: 'Reduced sodium recipes' },
  { key: 'Low sugar',    emoji: '🍬', desc: 'Minimal added sugars' },
  { key: 'High fiber',   emoji: '🌿', desc: '≥5g fiber per serving' },
];

const ALLERGEN_OPTIONS = [
  { key: 'Vegan',        emoji: '🌱' },
  { key: 'Gluten free',  emoji: '🌾' },
  { key: 'Dairy free',   emoji: '🥛' },
  { key: 'Egg free',     emoji: '🥚' },
  { key: 'Nut free',     emoji: '🥜' },
  { key: 'Soy free',     emoji: '🫘' },
  { key: 'Shellfish free', emoji: '🦐' },
  { key: 'Paleo',        emoji: '🍖' },
  { key: 'Whole30',      emoji: '🥕' },
];

function getHiddenAllergenTags(preference: DietPreference | null): string[] {
  // Veg users: hide redundant veg-axis/shellfish tags, but keep "Egg free"
  // (vegetarians eat eggs, so it's a valid restriction for them).
  if (preference === 'veg') return ['Vegetarian', 'Shellfish free'];
  // Non-veg users: hide the veg-axis tags entirely — that lifestyle is set on
  // the landing screen. Offering "Vegan" here would filter out their whole catalog.
  return ['Vegetarian', 'Vegan'];
}

function Chip({
  label,
  emoji,
  desc,
  selected,
  onPress,
}: {
  label: string;
  emoji: string;
  desc?: string;
  selected: boolean;
  onPress: () => void;
}) {
  const styles = useThemedStyles(baseStyles);
  return (
    <TouchableOpacity
      style={[styles.chip, selected && styles.chipSelected]}
      onPress={onPress}
      activeOpacity={0.75}
    >
      <Text style={styles.chipEmoji}>{emoji}</Text>
      <View style={styles.chipTextBlock}>
        <Text style={[styles.chipLabel, selected && styles.chipLabelSelected]}>{label}</Text>
        {desc ? <Text style={styles.chipDesc}>{desc}</Text> : null}
      </View>
      <View style={[styles.chipCheck, selected && styles.chipCheckSelected]}>
        {selected && <Text style={styles.chipCheckMark}>✓</Text>}
      </View>
    </TouchableOpacity>
  );
}

export default function DietaryRestrictionsScreen() {
  const themeColor = useAppThemeColor();
  const styles = useThemedStyles(baseStyles);
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [dietaryTags, setDietaryTags] = useState<string[]>([]);
  const [allergenTags, setAllergenTags] = useState<string[]>([]);
  const [dietPreference, setDietPreferenceState] = useState<DietPreference | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getDietaryRestrictions(), getDietPreference()]).then(([r, preference]) => {
      if (cancelled) return;
      setDietPreferenceState(preference);
      setDietaryTags(r.dietaryTags);
      setAllergenTags(r.allergenTags);
    }).catch(() => {
      if (cancelled) return;
      setLoadFailed(true);
      Alert.alert('Could not load preferences', 'Please go back and try again. Your saved preferences have not changed.');
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, []);

  const hiddenAllergenTags = useMemo(() => getHiddenAllergenTags(dietPreference), [dietPreference]);
  const visibleAllergenOptions = useMemo(
    () => ALLERGEN_OPTIONS.filter((option) => (option.key !== 'Vegan' || dietPreference === 'veg')
      && (!hiddenAllergenTags.includes(option.key) || allergenTags.includes(option.key))),
    [hiddenAllergenTags, allergenTags, dietPreference],
  );

  const toggle = useCallback((list: string[], setList: (v: string[]) => void, key: string) => {
    setList(list.includes(key) ? list.filter((k) => k !== key) : [...list, key]);
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveDietaryRestrictions({ dietaryTags, allergenTags: dietPreference === 'nonveg'
        ? allergenTags.filter(tag => tag !== 'Vegan' && tag !== 'Vegetarian') : allergenTags });
      if (dietPreference) await setDietPreference(dietPreference);
      router.back();
    } catch {
      Alert.alert('Could not save preferences', 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleClear = () => {
    setDietaryTags([]);
    setAllergenTags([]);
  };

  const totalSelected = dietaryTags.length + allergenTags.length;

  return (
    <PremiumScreen style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <HeaderFrame style={styles.header}>
        <BackButton style={styles.backBtn} onPress={() => router.back()} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} />
        <Text style={styles.headerTitle}>Dietary Choices</Text>
        {totalSelected > 0 ? (
          <TouchableOpacity onPress={handleClear}>
            <Text style={styles.clearBtn}>Clear all</Text>
          </TouchableOpacity>
        ) : (
          <HomeButton />
        )}
      </HeaderFrame>

      {loading ? (
        <View style={styles.center}>
          <ProcessingRing label="Loading preferences…" expectedMs={2000} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 100 }]}
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.chipLabel}>Diet preference</Text>
          {(['veg', 'nonveg'] as const).map((preference) => (
            <Chip key={preference} label={preference === 'veg' ? 'Vegetarian' : 'Non-Vegetarian'}
              emoji={preference === 'veg' ? '🥦' : '🍗'} selected={dietPreference === preference}
              onPress={() => setDietPreferenceState(preference)} />
          ))}

          <Text style={styles.intro}>
            Set your preferences and <BrandName /> will only show recipes that match — including AI-generated recipes.
          </Text>

          <Text style={styles.sectionLabel}>LIFESTYLE & DIET GOALS</Text>
          {DIETARY_OPTIONS.map((o) => (
            <Chip
              key={o.key}
              label={o.key}
              emoji={o.emoji}
              desc={o.desc}
              selected={dietaryTags.includes(o.key)}
              onPress={() => toggle(dietaryTags, setDietaryTags, o.key)}
            />
          ))}

          <Text style={[styles.sectionLabel, { marginTop: 24 }]}>ALLERGENS & LIFESTYLE</Text>
          <Text style={styles.sectionHint}>Only recipes that are free from your selected items will appear.</Text>
          {visibleAllergenOptions.map((o) => (
            <Chip
              key={o.key}
              label={o.key}
              emoji={o.emoji}
              selected={allergenTags.includes(o.key)}
              onPress={() => toggle(allergenTags, setAllergenTags, o.key)}
            />
          ))}
        </ScrollView>
      )}

      {/* Save button */}
      <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
        <Pressable onPress={handleSave} disabled={loading || saving || loadFailed} style={styles.saveWrapper}>
          <LinearGradient
            colors={themeColor(['#A94724', '#742B17'])}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.saveBtn}
          >
            {saving ? (
              <ActivityIndicator color={themeColor("#fff")} />
            ) : (
              <Text style={styles.saveBtnText}>
                Save{totalSelected > 0 ? ` (${totalSelected} selected)` : ' Choices'}
              </Text>
            )}
          </LinearGradient>
        </Pressable>
      </View>
    </PremiumScreen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },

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
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#FFFFFF',
    fontFamily: Typography.fontFamily,
  },
  clearBtn: { fontFamily: Typography.fontFamily, fontSize: Typography.label, color: ORANGE, fontWeight: '600' },

  scroll: { paddingHorizontal: 20, paddingTop: 20 },

  intro: { fontFamily: Typography.fontFamily,
    fontSize: Typography.label,
    color: 'rgba(255,255,255,0.65)',
    lineHeight: 21,
    marginBottom: 24,
  },

  sectionLabel: { fontFamily: Typography.fontFamily,
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.45)',
    letterSpacing: 1.5,
    marginBottom: 12,
    textTransform: 'uppercase',
  },
  sectionHint: { fontFamily: Typography.fontFamily,
    fontSize: 13,
    color: 'rgba(255,255,255,0.50)',
    marginTop: -8,
    marginBottom: 12,
  },

  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: SURFACE,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: BORDER,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 8,
    gap: 12,
  },
  chipSelected: {
    borderColor: ORANGE,
    backgroundColor: 'rgba(143,58,31,0.12)',
  },
  chipEmoji: { fontSize: 22 },
  chipTextBlock: { flex: 1 },
  chipLabel: { fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '600', color: 'rgba(255,255,255,0.75)' },
  chipLabelSelected: { color: '#FFFFFF' },
  chipDesc: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, color: 'rgba(255,255,255,0.40)', marginTop: 2 },
  chipCheck: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipCheckSelected: {
    backgroundColor: ORANGE,
    borderColor: ORANGE,
  },
  chipCheckMark: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.caption, fontWeight: '700' },

  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 20,
    paddingTop: 12,
    backgroundColor: 'rgba(13,11,9,0.92)',
    borderTopWidth: 1,
    borderTopColor: BORDER,
  },
  saveWrapper: {
    shadowColor: ORANGE,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 6,
  },
  saveBtn: {
    height: 56,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.body, fontWeight: '600' },
});

// Share the original palette with themed component styles.
const baseStyles = styles;
