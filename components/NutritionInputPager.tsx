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
export function NutritionInputPager({ children, value, onChange, disabled = false, compact = false }: {
  children: React.ReactNode; value: ExtraNutritionFields; onChange: (value: ExtraNutritionFields) => void; disabled?: boolean; compact?: boolean;
}) {
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const ink = light ? '#172334' : '#F8F1E8';
  const secondary = light ? '#536174' : '#D8C8B8';
  const primary = light ? '#1664D9' : '#E85D26';
  const [expanded, setExpanded] = useState(false);
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(0);
  const scroll = useRef<ScrollView>(null);
  if (compact) return <View style={{ gap: 8 }}>
    {children}
    <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)} style={{ minHeight: 44, justifyContent: 'center' }}>
      <Text style={{ color: primary, fontFamily: Typography.fontFamily, fontWeight: '600' }}>{expanded ? 'Hide extra nutrients' : '+ Extra nutrients (optional)'}</Text>
    </TouchableOpacity>
    {expanded && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingBottom: 8 }}>
      {([{ key: 'sodiumMg', label: 'Sodium (mg)' }, { key: 'fiberG', label: 'Fiber (g)' }, { key: 'sugarG', label: 'Sugar (g)' }] as const).map(field => <View key={field.key} style={{ width: '47%', gap: 4 }}>
        <Text style={{ color: secondary, fontFamily: Typography.fontFamily, fontSize: 12 }}>{field.label}</Text>
        <TextInput accessibilityLabel={field.label} value={value[field.key] ?? ''} editable={!disabled} keyboardType="decimal-pad" maxLength={10}
          onChangeText={text => onChange({ ...value, [field.key]: text })} placeholder="Optional" placeholderTextColor={secondary}
          style={{ minHeight: 44, padding: 10, borderWidth: 1, borderRadius: 6, borderColor: light ? '#D7E0EC' : '#49382D', color: ink, fontFamily: Typography.fontFamily }} />
      </View>)}
    </View>}
  </View>;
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
              style={{ fontFamily: Typography.fontFamily, minHeight: 52, padding: 12, fontSize: Typography.cardTitle, borderWidth: 1, borderRadius: 6, color: ink, borderColor: light ? '#D7E0EC' : '#49382D', backgroundColor: light ? '#FFFFFF' : '#1D1814' }} />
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
