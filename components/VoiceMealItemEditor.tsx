import { Typography } from '@/src/theme/typography';
import { NutritionInputPager, extraNutritionFrom, extraNutritionKeys, readExtraNutrition, type ExtraNutritionFields } from '@/components/NutritionInputPager';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '@/src/theme/AppTheme';
import type { VoiceMealItem } from '@/services/voiceMealService';

export function VoiceMealItemEditor({ item, onCancel, onSave }: {
  item: VoiceMealItem; onCancel: () => void; onSave: (item: VoiceMealItem) => void;
}) {
  const { theme } = useAppTheme();
  const insets = useSafeAreaInsets();
  const light = theme === 'performance';
  const color = { bg: light ? '#FFFFFF' : '#1D1814', ink: light ? '#172334' : '#F8F1E8', secondary: light ? '#536174' : '#D8C8B8', field: light ? '#F3F6FA' : '#352C25', border: light ? '#D7E0EC' : '#49382D', primary: light ? '#1664D9' : '#8F3A1F' };
  const [draft, setDraft] = useState({ name: item.name, portion: item.portion, calories: String(item.calories), proteinG: String(item.proteinG), carbsG: String(item.carbsG), fatG: String(item.fatG) });
  const [extras, setExtras] = useState<ExtraNutritionFields>(() => extraNutritionFrom(item.micronutrients));
  const [error, setError] = useState('');
  const apply = () => {
    const keys = ['calories', 'proteinG', 'carbsG', 'fatG'] as const;
    if (!draft.name.trim() || !draft.portion.trim() || keys.some(key => !draft[key].trim() || !Number.isFinite(Number(draft[key])) || Number(draft[key]) < 0)) {
      setError('Enter a food name, portion, and valid nutrition values.'); return;
    }
    let visibleExtras;
    try { visibleExtras = readExtraNutrition(extras); } catch (error) { setError((error as Error).message); return; }
    const sameFood = draft.name.trim() === item.name && draft.portion.trim() === item.portion;
    const sameMacros = keys.every(key => Number(draft[key]) === item[key]);
    // A no-op save preserves database fields not exposed by this editor.
    // Clearing an exposed field deliberately removes it. Changed food/amount
    // or macros invalidate old extras, except values explicitly corrected here.
    const micronutrients: NonNullable<VoiceMealItem['micronutrients']> = sameFood && sameMacros ? { ...item.micronutrients } : {};
    for (const key of extraNutritionKeys) {
      delete micronutrients[key];
      const value = visibleExtras[key];
      if (value !== undefined && ((sameFood && sameMacros) || value !== item.micronutrients?.[key])) micronutrients[key] = value;
    }
    onSave({ ...item, imageDescription: sameFood ? item.imageDescription : undefined, micronutrients, name: draft.name.trim(), portion: draft.portion.trim(), assumption: sameFood && sameMacros ? item.assumption : '', calories: Number(draft.calories), proteinG: Number(draft.proteinG), carbsG: Number(draft.carbsG), fatG: Number(draft.fatG) });
  };
  return <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onCancel}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: color.bg }}>
      <View style={{ padding: 18, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: color.border }}>
        <Text style={{ fontFamily: Typography.fontFamily, flex: 1, color: color.ink, fontSize: 22, fontWeight: '700' }}>Edit Food</Text>
        <TouchableOpacity accessibilityRole="button" onPress={onCancel} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 }}><Text style={{ fontFamily: Typography.fontFamily, color: color.primary, fontWeight: '700' }}>Cancel</Text></TouchableOpacity>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 24, gap: 16 }}>
        {(['name', 'portion'] as const).map(key => <View key={key} style={{ gap: 6 }}>
          <Text style={{ color: color.secondary }}>{key === 'name' ? 'Food name' : 'Portion eaten'}</Text>
          <TextInput accessibilityLabel={key === 'name' ? 'Food name' : 'Portion eaten'} value={draft[key]} maxLength={160} onChangeText={text => setDraft(current => ({ ...current, [key]: text }))}
            style={{ fontFamily: Typography.fontFamily, minHeight: 48, padding: 12, borderWidth: 1, borderColor: color.border, borderRadius: 12, backgroundColor: color.field, color: color.ink, fontSize: 17 }} />
        </View>)}
        <NutritionInputPager value={extras} onChange={setExtras}><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {([{ key: 'calories', label: 'Calories (kcal)' }, { key: 'proteinG', label: 'Protein (g)' }, { key: 'carbsG', label: 'Carbs (g)' }, { key: 'fatG', label: 'Fat (g)' }] as const).map(field => <View key={field.key} style={{ width: '47%', gap: 6 }}>
            <Text style={{ color: color.secondary }}>{field.label}</Text>
            <TextInput accessibilityLabel={field.label} value={draft[field.key]} keyboardType="decimal-pad" selectTextOnFocus maxLength={8}
              onChangeText={text => { if (/^\d*(\.\d{0,2})?$/.test(text)) setDraft(current => ({ ...current, [field.key]: text })); }}
              style={{ fontFamily: Typography.fontFamily, minHeight: 60, padding: 12, borderWidth: 1, borderColor: color.border, borderRadius: 12, backgroundColor: color.field, color: color.ink, fontSize: 26, fontWeight: '700' }} />
          </View>)}
        </View></NutritionInputPager>
        <Text style={{ fontFamily: Typography.fontFamily, color: color.secondary, fontSize: 13, lineHeight: 19 }}>Nutrition is for the full portion eaten. Changing the portion text does not recalculate the numbers.</Text>
        {!!error && <Text accessibilityRole="alert" style={{ color: light ? '#A51D24' : '#FF9D9D' }}>{error}</Text>}
        <TouchableOpacity accessibilityRole="button" onPress={apply} style={{ minHeight: 54, backgroundColor: color.primary, borderRadius: 14, justifyContent: 'center', alignItems: 'center' }}>
          <Text style={{ fontFamily: Typography.fontFamily, color: '#FFFFFF', fontWeight: '700', fontSize: 17 }}>Save Changes</Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  </Modal>;
}
