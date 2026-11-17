import { Typography } from '@/src/theme/typography';
import React, { useRef, useState } from 'react';
import { ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useAppTheme } from '@/src/theme/AppTheme';

export const extraNutritionKeys = ['sodiumMg', 'fiberG', 'sugarG'] as const;
export type ExtraNutritionFields = Partial<Record<typeof extraNutritionKeys[number], string>>;
export function extraNutritionFrom(value?: Partial<Record<typeof extraNutritionKeys[number], number>>): ExtraNutritionFields {
  return Object.fromEntries(extraNutritionKeys.map(key => [key, value?.[key] === undefined ? '' : String(value[key]) ]));
}
export function readExtraNutrition(fields: ExtraNutritionFields) {
  const result: Partial<Record<typeof extraNutritionKeys[number], number>> = {};
  for (const key of extraNutritionKeys) {
    const text = fields[key]?.trim().replace(',', '.') ?? '';
    if (!text) continue;
    if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(text) || !Number.isFinite(Number(text))) throw new Error('Enter valid nonnegative sodium, fiber, and sugar values, or leave them blank.');
    result[key] = Number(text);
  }
  return result;
}

/** Keep both pages mounted so swiping never discards an unfinished input. */
export function NutritionInputPager({ children, value, onChange, disabled = false }: {
  children: React.ReactNode; value: ExtraNutritionFields; onChange: (value: ExtraNutritionFields) => void; disabled?: boolean;
}) {
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const ink = light ? '#172334' : '#F8F1E8';
  const secondary = light ? '#536174' : '#D8C8B8';
  const primary = light ? '#1664D9' : '#E85D26';
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(0);
  const scroll = useRef<ScrollView>(null);
  return <View onLayout={event => {
    const next = event.nativeEvent.layout.width;
    if (next !== width) setWidth(next);
  }}>
    <ScrollView ref={scroll} horizontal pagingEnabled directionalLockEnabled nestedScrollEnabled showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled" onContentSizeChange={() => scroll.current?.scrollTo({ x: page * width, animated: false })} onMomentumScrollEnd={event => width && setPage(Math.round(event.nativeEvent.contentOffset.x / width))}>
      <View style={{ width: width || undefined, paddingVertical: 4 }}>{children}</View>
      <View style={{ width: width || undefined, padding: 4, gap: 12 }}>
        <Text style={{ color: secondary }}>Additional nutrition · optional</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {([{ key: 'sodiumMg', label: 'Sodium (mg)' }, { key: 'fiberG', label: 'Fiber (g)' }, { key: 'sugarG', label: 'Sugar (g)' }] as const).map(field => <View key={field.key} style={{ width: '47%', gap: 6 }}>
            <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontWeight: '700' }}>{field.label}</Text>
            <TextInput accessibilityLabel={field.label} value={value[field.key] ?? ''} editable={!disabled} keyboardType="decimal-pad"
              onChangeText={text => onChange({ ...value, [field.key]: text })} placeholder="Optional" placeholderTextColor={secondary} maxLength={10}
              style={{ fontFamily: Typography.fontFamily, minHeight: 52, padding: 12, fontSize: Typography.cardTitle, borderWidth: 1, borderRadius: 12, color: ink, borderColor: light ? '#D7E0EC' : '#49382D', backgroundColor: light ? '#FFFFFF' : '#1D1814' }} />
          </View>)}
        </View>
      </View>
    </ScrollView>
    <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
      {['Calories and macros', 'Sodium, fiber and sugar'].map((label, index) => <TouchableOpacity key={label} accessibilityRole="button"
        accessibilityLabel={label} accessibilityState={{ selected: page === index }} onPress={() => { setPage(index); scroll.current?.scrollTo({ x: index * width, animated: true }); }}
        style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: page === index ? primary : light ? '#A8B5C6' : '#6F6258' }} />
      </TouchableOpacity>)}
    </View>
  </View>;
}
