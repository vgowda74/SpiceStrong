import { HeaderFrame } from '@/components/HeaderFrame';
import { BackButton } from '@/components/BackButton';
import { Typography } from '@/src/theme/typography';
import { NutritionInputPager, extraNutritionFrom, readExtraNutrition, type ExtraNutritionFields } from '@/components/NutritionInputPager';
import { useThemedStyles, useAppThemeColor, useAppTheme } from '@/src/theme/AppTheme';
import React, { useEffect, useRef, useState } from 'react';
import { ProcessingRing } from '../../components/ProcessingRing';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PremiumScreen } from '../../components/PremiumScreen';

export const INGREDIENT_EDIT_IN = 'spicestrong_ingredient_edit_in';
export const INGREDIENT_EDIT_OUT = 'spicestrong_ingredient_edit_out';

export interface IngredientEditPayload {
  index: number;
  name: string;
  calories: string;
  quantity: string;
  proteinG: number;
  carbsG: number;
  fatG: number;
  micronutrients?: Partial<Record<"sodiumMg" | "fiberG" | "sugarG", number>>;
  deleted?: boolean;
}

function num(v: string) {
  return Math.max(0, Math.round(Number(v.replace(/[^\d]/g, '')) || 0));
}

function quantityAmount(v: string): number | null {
  const mixedFraction = v.match(/(\d+(?:\.\d+)?)\s+(\d+)\/(\d+)/);
  if (mixedFraction) {
    const whole = Number(mixedFraction[1]);
    const numerator = Number(mixedFraction[2]);
    const denominator = Number(mixedFraction[3]);
    if (denominator > 0) return whole + numerator / denominator;
  }

  const fraction = v.match(/(\d+)\/(\d+)/);
  if (fraction) {
    const numerator = Number(fraction[1]);
    const denominator = Number(fraction[2]);
    if (denominator > 0) return numerator / denominator;
  }

  const decimal = v.match(/\d+(?:\.\d+)?/);
  return decimal ? Number(decimal[0]) : null;
}

export default function EditIngredientScreen() {
  const themeColor = useAppThemeColor();
  const styles = useThemedStyles(baseStyles, ['doneBtnText']);
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [extras, setExtras] = useState<ExtraNutritionFields>({});
  const originalExtras = useRef<ExtraNutritionFields>({});
  const [index, setIndex] = useState(-1);
  const [name, setName] = useState('');
  const [calories, setCalories] = useState('');
  const [quantity, setQuantity] = useState('');
  const [proteinG, setProteinG] = useState('');
  const [carbsG, setCarbsG] = useState('');
  const [fatG, setFatG] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const qtyRef = useRef<TextInput>(null);
  const calRef = useRef<TextInput>(null);
  const proteinRef = useRef<TextInput>(null);
  const carbsRef = useRef<TextInput>(null);
  const fatRef = useRef<TextInput>(null);
  const originalRef = useRef<{
    quantityAmount: number | null;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
  } | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(INGREDIENT_EDIT_IN).then((raw) => {
      if (!raw) {
        Alert.alert('Error', 'Could not load ingredient.');
        router.back();
        return;
      }
      const data: IngredientEditPayload = JSON.parse(raw);
      setIndex(data.index);
      setExtras(extraNutritionFrom(data.micronutrients));
      originalExtras.current = extraNutritionFrom(data.micronutrients);
      setName(data.name);
      setCalories(data.calories.replace(/[^\d]/g, ''));
      setQuantity(data.quantity);
      setProteinG(String(data.proteinG ?? 0));
      setCarbsG(String(data.carbsG ?? 0));
      setFatG(String(data.fatG ?? 0));
      originalRef.current = {
        quantityAmount: quantityAmount(data.quantity),
        calories: num(data.calories),
        proteinG: Math.max(0, Math.round(data.proteinG ?? 0)),
        carbsG: Math.max(0, Math.round(data.carbsG ?? 0)),
        fatG: Math.max(0, Math.round(data.fatG ?? 0)),
      };
      setLoading(false);
    }).catch(() => {
      Alert.alert('Error', 'Could not load ingredient.');
      router.back();
    });
  }, []);

  const handleDelete = () => {
    Alert.alert('Remove ingredient?', `Remove "${name}" from this meal?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          await AsyncStorage.setItem(INGREDIENT_EDIT_OUT, JSON.stringify({ index, deleted: true }));
          router.back();
        },
      },
    ]);
  };

  const handleSave = async () => {
    Keyboard.dismiss();
    setSaving(true);
    try {
      const micronutrients = readExtraNutrition(extras);
      const payload: IngredientEditPayload = {
        index,
        micronutrients,
        name: name.trim() || 'Ingredient',
        calories: `${num(calories)} cal`,
        quantity: quantity.trim() || 'qty',
        proteinG: num(proteinG),
        carbsG: num(carbsG),
        fatG: num(fatG),
      };
      await AsyncStorage.setItem(INGREDIENT_EDIT_OUT, JSON.stringify(payload));
      router.back();
    } catch (err: any) {
      Alert.alert('Save failed', err?.message ?? 'Could not save changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuantityChange = (value: string) => {
    setQuantity(value);

    const original = originalRef.current;
    const nextAmount = quantityAmount(value);
    if (!original?.quantityAmount || !nextAmount) return;

    const scale = nextAmount / original.quantityAmount;
    setExtras(Object.fromEntries(Object.entries(originalExtras.current).map(([key, amount]) => [key, amount ? String(Math.round(Number(amount) * scale * 100) / 100) : ""])));
    setCalories(String(Math.round(original.calories * scale)));
    setProteinG(String(Math.round(original.proteinG * scale)));
    setCarbsG(String(Math.round(original.carbsG * scale)));
    setFatG(String(Math.round(original.fatG * scale)));
  };

  if (loading) {
    return (
      <PremiumScreen style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.center}>
          <ProcessingRing label="Loading…" expectedMs={2000} />
        </View>
      </PremiumScreen>
    );
  }

  return (
    <PremiumScreen style={[styles.container, { paddingTop: insets.top }]}>
      <HeaderFrame style={styles.header}>
        <BackButton style={styles.headerBtn} onPress={() => router.back()} activeOpacity={0.8} />
        <Text style={styles.headerTitle}>Edit Ingredient</Text>
        <TouchableOpacity style={styles.headerBtn} onPress={handleDelete} activeOpacity={0.8}>
          <Ionicons name="trash-outline" size={20} color={themeColor("#EF6A6A")} />
        </TouchableOpacity>
      </HeaderFrame>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 96 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <TextInput
          style={styles.nameInput}
          value={name}
          onChangeText={setName}
          placeholder="Ingredient name"
          placeholderTextColor={themeColor("rgba(248,241,232,0.28)")}
          returnKeyType="next"
          onSubmitEditing={() => qtyRef.current?.focus()}
        />

        <Text style={styles.fieldLabel}>Portion / Quantity</Text>
        <View style={styles.fieldCard}>
          <TextInput
            ref={qtyRef}
            style={styles.fieldInput}
            value={quantity}
            onChangeText={handleQuantityChange}
            placeholder="e.g. 2 large, 1 cup, 100g"
            placeholderTextColor={themeColor("rgba(248,241,232,0.34)")}
            returnKeyType="next"
            onSubmitEditing={() => calRef.current?.focus()}
          />
        </View>

        <NutritionInputPager value={extras} onChange={setExtras}>
        <Text style={styles.fieldLabel}>Calories</Text>
        <View style={styles.calorieCard}>
          <View style={styles.calorieIcon}>
            <Ionicons name="flame" size={22} color="#FFFFFF" />
          </View>
          <TextInput
            ref={calRef}
            style={styles.calorieInput}
            value={calories}
            onChangeText={(v) => setCalories(v.replace(/[^\d]/g, ''))}
            keyboardType="number-pad"
            placeholder="0"
            placeholderTextColor={themeColor("rgba(248,241,232,0.28)")}
            selectTextOnFocus
            returnKeyType="next"
            onSubmitEditing={() => proteinRef.current?.focus()}
          />
          <Text style={styles.calorieUnit}>cal</Text>
        </View>

        <Text style={[styles.fieldLabel, { marginTop: 24 }]}>Macros</Text>
        <View style={styles.macroRow}>
          <MacroTile
            ref={proteinRef}
            icon="barbell-outline"
            label="Protein"
            color={themeColor("#EF6A6A")}
            value={proteinG}
            onChangeText={(v) => setProteinG(v.replace(/[^\d]/g, ''))}
            onSubmitEditing={() => carbsRef.current?.focus()}
          />
          <MacroTile
            ref={carbsRef}
            icon="leaf-outline"
            label="Carbs"
            color={themeColor("#E8A87C")}
            value={carbsG}
            onChangeText={(v) => setCarbsG(v.replace(/[^\d]/g, ''))}
            onSubmitEditing={() => fatRef.current?.focus()}
          />
          <MacroTile
            ref={fatRef}
            icon="water-outline"
            label="Fat"
            color={themeColor("#60A5FA")}
            value={fatG}
            onChangeText={(v) => setFatG(v.replace(/[^\d]/g, ''))}
            onSubmitEditing={handleSave}
          />
        </View>
        </NutritionInputPager>
      </ScrollView>

      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 12 }]}>
        <TouchableOpacity style={styles.doneBtn} onPress={handleSave} disabled={saving} activeOpacity={0.86}>
          {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.doneBtnText}>Done</Text>}
        </TouchableOpacity>
      </View>
    </PremiumScreen>
  );
}

const MacroTile = React.forwardRef<TextInput, {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  color: string;
  value: string;
  onChangeText: (v: string) => void;
  onSubmitEditing?: () => void;
}>(({ icon, label, color, value, onChangeText, onSubmitEditing }, ref) => {
  const { theme } = useAppTheme();
  const themedStyles = useThemedStyles(baseStyles);
  const light = theme === 'performance';
  const styles = light ? {
    ...themedStyles,
    macroTile: { ...themedStyles.macroTile, backgroundColor: '#F3F6FA', borderColor: '#D7E0EC' },
    macroLabel: { ...themedStyles.macroLabel, color: '#46566B' },
    macroInput: { ...themedStyles.macroInput, color: '#172334' },
    macroUnit: { ...themedStyles.macroUnit, color: '#46566B' },
  } : themedStyles;
  return (
  <View style={styles.macroTile}>
    <Ionicons name={icon} size={18} color={color} />
    <Text style={styles.macroLabel}>{label}</Text>
    <View style={styles.macroInputRow}>
      <TextInput
        ref={ref}
        accessibilityLabel={`${label} in grams`}
        style={styles.macroInput}
        value={value}
        onChangeText={onChangeText}
        keyboardType="number-pad"
        selectTextOnFocus
        returnKeyType="next"
        onSubmitEditing={onSubmitEditing}
        placeholder="0"
        placeholderTextColor={light ? '#64748B' : 'rgba(248,241,232,0.50)'}
        selectionColor={light ? '#1664D9' : '#E8A87C'}
      />
      <Text style={styles.macroUnit}>g</Text>
    </View>
  </View>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 14,
  },
  headerBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  headerTitle: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.cardTitle, fontWeight: '700' },
  body: {
    paddingHorizontal: 18,
    paddingTop: 8,
  },
  nameInput: { fontFamily: Typography.fontFamily,
    color: '#FFFFFF',
    fontSize: 30,
    lineHeight: 38,
    fontWeight: '700',
    padding: 0,
    marginBottom: 26,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(248,241,232,0.14)',
    paddingBottom: 12,
  },
  fieldLabel: { fontFamily: Typography.fontFamily,
    color: 'rgba(248,241,232,0.56)',
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1.0,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  fieldCard: {
    borderRadius: 6,
    backgroundColor: 'rgba(248,241,232,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(248,241,232,0.12)',
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 20,
  },
  fieldInput: { fontFamily: Typography.fontFamily,
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
    padding: 0,
  },
  calorieCard: {
    borderRadius: 6,
    backgroundColor: 'rgba(248,241,232,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(248,241,232,0.12)',
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  calorieIcon: {
    width: 38,
    height: 38,
    borderRadius: 6,
    backgroundColor: '#8F3A1F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  calorieInput: { fontFamily: Typography.fontFamily,
    flex: 1,
    color: '#FFFFFF',
    fontSize: 32,
    fontWeight: '700',
    padding: 0,
  },
  calorieUnit: { fontFamily: Typography.fontFamily,
    color: 'rgba(248,241,232,0.54)',
    fontSize: 15,
    fontWeight: '700',
  },
  macroRow: {
    flexDirection: 'row',
    gap: 10,
  },
  macroTile: {
    flex: 1,
    borderRadius: 6,
    backgroundColor: 'rgba(248,241,232,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(248,241,232,0.12)',
    padding: 12,
    minHeight: 90,
    justifyContent: 'space-between',
  },
  macroLabel: { fontFamily: Typography.fontFamily,
    color: 'rgba(248,241,232,0.56)',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  macroInputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginTop: 4,
  },
  macroInput: { fontFamily: Typography.fontFamily,
    flex: 1,
    color: '#FFFFFF',
    fontSize: Typography.pageTitle,
    fontWeight: '700',
    padding: 0,
  },
  macroUnit: { fontFamily: Typography.fontFamily,
    color: 'rgba(248,241,232,0.50)',
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 2,
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 18,
    paddingTop: 12,
    backgroundColor: 'rgba(15,13,11,0.94)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(248,241,232,0.10)',
  },
  doneBtn: {
    minHeight: 56,
    borderRadius: 6,
    backgroundColor: '#8F3A1F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneBtnText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.body, fontWeight: '600' },
});

// Share the original palette with themed component styles.
const baseStyles = styles;
