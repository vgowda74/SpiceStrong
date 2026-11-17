import { Typography } from '@/src/theme/typography';
import React from 'react';
import { NutritionInputPager, extraNutritionFrom, readExtraNutrition } from './NutritionInputPager';
import { Switch, Text, TextInput, View } from 'react-native';
import { useAppTheme } from '@/src/theme/AppTheme';
import type { ManualNutrition } from '@/src/store/recipes';

export type NutritionFields = Record<'calories' | 'proteinG' | 'carbsG' | 'fatG', string> & Partial<Record<'sodiumMg' | 'fiberG' | 'sugarG', string>>;
export const emptyNutritionFields = (): NutritionFields => ({ calories: '', proteinG: '', carbsG: '', fatG: '' });
export const nutritionFieldsFrom = (nutrition: ManualNutrition): NutritionFields => ({ calories: String(nutrition.calories), proteinG: String(nutrition.proteinG), carbsG: String(nutrition.carbsG), fatG: String(nutrition.fatG), ...extraNutritionFrom(nutrition) });
export function readManualNutrition(enabled: boolean, fields: NutritionFields): ManualNutrition | undefined {
  if (!enabled) return undefined;
  const result = {} as ManualNutrition;
  for (const key of ['calories', 'proteinG', 'carbsG', 'fatG'] as const) {
    const text = fields[key].trim().replace(',', '.');
    if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(text) || !Number.isFinite(Number(text))) throw new Error('Enter calories, protein, carbs, and fat per serving. Use 0 for a macro with none.');
    result[key] = Number(text);
  }
  if (result.calories <= 0) throw new Error('Enter calories greater than zero per serving.');
  return { ...result, ...readExtraNutrition(fields) };
}
export function ManualNutritionFields({ enabled, onEnabledChange, value, onChange, disabled = false }: { enabled: boolean; onEnabledChange: (enabled: boolean) => void; value: NutritionFields; onChange: (fields: NutritionFields) => void; disabled?: boolean }) {
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const ink = light ? '#172334' : '#F8F1E8';
  const secondary = light ? '#46566B' : '#D8C8B8';
  return <View style={{ marginVertical: 16, padding: 16, borderRadius: 16, gap: 12, backgroundColor: light ? '#F3F6FA' : '#1D1814' }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Text style={{ fontFamily: Typography.fontFamily, flex: 1, color: ink, fontSize: Typography.cardTitle, fontWeight: '700' }}>Enter nutrition manually</Text>
      <Switch accessibilityLabel="Enter nutrition manually" value={enabled} onValueChange={onEnabledChange} disabled={disabled} />
    </View>
    <Text style={{ color: secondary, lineHeight: 21 }}>{enabled ? 'Enter values for ONE serving. These stay the same when you change how many servings to prepare and override automatic estimates.' : 'Optional. Leave this off to calculate nutrition from your ingredients.'}</Text>
    {enabled && <NutritionInputPager value={value} onChange={extra => onChange({ ...value, ...extra })} disabled={disabled}><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
      {([{ key: 'calories', label: 'Calories (kcal)' }, { key: 'proteinG', label: 'Protein (g)' }, { key: 'carbsG', label: 'Carbs (g)' }, { key: 'fatG', label: 'Fat (g)' }] as const).map(field => <View key={field.key} style={{ width: '47%', gap: 6 }}>
        <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontWeight: '700' }}>{field.label}</Text>
        <TextInput accessibilityLabel={`${field.label} per serving`} keyboardType="decimal-pad" editable={!disabled} value={value[field.key]} onChangeText={text => onChange({ ...value, [field.key]: text })} maxLength={8} placeholder="0" placeholderTextColor={secondary}
          style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: 17, padding: 12, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: light ? '#D7E0EC' : '#49382D', backgroundColor: light ? '#FFFFFF' : '#0D0B09' }} />
      </View>)}
    </View></NutritionInputPager>}
  </View>;
}
