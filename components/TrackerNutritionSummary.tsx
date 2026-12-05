import { NUTRIENT_STYLE, calorieRingColor } from '@/src/theme/nutrition';
import { CardButton } from '@/components/CardButton';
import { Typography } from '@/src/theme/typography';
import { cardDepth } from '@/src/theme/cardDepth';
import React, { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { aggregateMicronutrients } from '@/src/utils/micronutrients';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle } from 'react-native-svg';
import { useAppTheme } from '@/src/theme/AppTheme';
import { TrackerWaterLog } from './TrackerWaterLog';
import { TrackerBurnedCalories } from './TrackerBurnedCalories';
import { TrackerSupplementLog } from './TrackerSupplementLog';
import { ActivityAllowanceSettings } from './ActivityAllowanceSettings';
import { useActivityCalorieAllowance } from '@/hooks/useActivityCalorieAllowance';

interface NutritionTotals {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

const MACROS = [
  { key: 'proteinG', label: 'Protein', ...NUTRIENT_STYLE.proteinG },
  { key: 'carbsG', label: 'Carbs', ...NUTRIENT_STYLE.carbsG },
  { key: 'fatG', label: 'Fat', ...NUTRIENT_STYLE.fatG },
] as const;

const safeAmount = (value: number) => Number.isFinite(value) ? Math.max(0, value) : 0;
const PAGES = ['Calories and macros', 'Fiber, sugar and sodium'];

function NutritionRing({ consumed, target, size, color, track, icon }: {
  consumed: number;
  target: number;
  size: number;
  color: string;
  track: string;
  icon: keyof typeof Ionicons.glyphMap;
}) {
  const stroke = size > 90 ? 10 : 7;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = target > 0 ? Math.min(1, Math.max(0, consumed / target)) : 0;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessible={false}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={track} strokeWidth={stroke} />
        {progress > 0 && (
          <Circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={color} strokeWidth={stroke}
            strokeDasharray={`${circumference} ${circumference}`} strokeDashoffset={circumference * (1 - progress)}
            strokeLinecap="round" rotation={-90} origin={`${size / 2},${size / 2}`} />
        )}
      </Svg>
      <Ionicons name={icon} size={size > 90 ? 34 : 22} color={color} />
    </View>
  );
}

export function TrackerNutritionSummary({ date, totals, targets, micronutrients, hasSavedTargets = true }: { date: string; totals: NutritionTotals; targets: NutritionTotals; micronutrients: ReturnType<typeof aggregateMicronutrients>; hasSavedTargets?: boolean }) {
  const { cardStyle: selectedCardStyle } = useAppTheme();
  const pager = useRef<ScrollView>(null);
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(0);
  const [toggleHeight, setToggleHeight] = useState(52);
  const [pageSizes, setPageSizes] = useState<Record<number, { width: number; height: number }>>({});
  const recordPageSize = (index: number, size: { width: number; height: number }) => {
    setPageSizes(previous => previous[index]?.width === size.width && previous[index]?.height === size.height
      ? previous : { ...previous, [index]: { width: size.width, height: size.height } });
  };
  const [mode, setMode] = useState<'left' | 'consumed' | 'burned'>('left');
  const [macroMode, setMacroMode] = useState<'left' | 'consumed'>('left');
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const allowance = useActivityCalorieAllowance(date);
  const palette = light
    ? { card: '#FFFFFF', ink: '#19191D', secondary: '#74747C', track: '#F0F0F2', border: '#ECECF0' }
    : { card: '#1D1814', ink: '#F8F1E8', secondary: '#D8C8B8', track: '#352C25', border: '#44352B' };
  const calories = safeAmount(totals.calories);
  const baseCalorieGoal = safeAmount(targets.calories);
  const activityExtra = hasSavedTargets && baseCalorieGoal > 0 && allowance?.status === 'ready' ? allowance.extraCalories : 0;
  const calorieGoal = baseCalorieGoal + activityExtra;
  const adjusted = activityExtra > 0;
  const adjustmentColor = light ? '#1664D9' : '#E8A87C';
  const allowanceSummary = adjusted ? `Base ${Math.round(baseCalorieGoal).toLocaleString()} + ${activityExtra.toLocaleString()} estimated activity cal`
    : allowance?.enabled && !hasSavedTargets ? 'Set a base calorie goal to use an activity allowance.'
    : allowance?.enabled && allowance.status === 'unavailable' ? 'Activity allowance unavailable · base goal shown'
    : 'Extra activity allowance';
  const displayValue = (consumed: number, target: number) => macroMode === 'left' ? Math.abs(target - consumed) : consumed;
  const displayLabel = (consumed: number, target: number) => macroMode === 'left' ? (consumed > target ? 'over' : 'left') : 'consumed';
  const cardStyle = { backgroundColor: palette.card, ...cardDepth(theme, selectedCardStyle) };
  return (
    <View style={styles.summary} onLayout={event => {
      const next = event.nativeEvent.layout.width;
      if (next !== width) { setWidth(next); pager.current?.scrollTo({ x: page * next, animated: false }); }
    }}>
      <ScrollView ref={pager} horizontal pagingEnabled nestedScrollEnabled showsHorizontalScrollIndicator={false}
        style={{ height: Math.max(0, ...Object.values(pageSizes).filter(size => size.width === width).map(size => size.height)) || undefined, flexGrow: 0 }}
        contentContainerStyle={{ alignItems: 'flex-start' }}
        onMomentumScrollEnd={event => { if (width) setPage(Math.max(0, Math.min(PAGES.length - 1, Math.round(event.nativeEvent.contentOffset.x / width)))); }}>
      <View onLayout={event => recordPageSize(0, event.nativeEvent.layout)} style={{ width: width || undefined, gap: 12, paddingBottom: 10 }}>
      <View onLayout={event => setToggleHeight(event.nativeEvent.layout.height)} style={[styles.toggle, { backgroundColor: palette.track }]} accessibilityRole="radiogroup" accessibilityLabel="Nutrition display">
        {(['left', 'consumed', 'burned'] as const).map(option => <TouchableOpacity key={option} accessibilityRole="radio" accessibilityState={{ checked: mode === option }} accessibilityLabel={option === 'burned' ? 'Calories burned' : option === 'left' ? 'Nutrition left' : 'Nutrition consumed'} onPress={() => { setMode(option); if (option !== 'burned') setMacroMode(option); }}
          style={[styles.toggleOption, mode === option && { backgroundColor: light ? '#1664D9' : '#8F3A1F' }]}>
          <Text style={{ fontFamily: Typography.fontFamily, color: mode === option ? '#FFFFFF' : palette.ink, fontWeight: '700', fontSize: Typography.label }}>{option === 'left' ? 'Left' : option === 'consumed' ? 'Consumed' : 'Burned'}</Text>
        </TouchableOpacity>)}
      </View>
      <View style={[styles.calorieCard, cardStyle]}>
        {mode === 'burned' ? (
          <TrackerBurnedCalories key={date} date={date} ink={palette.ink} secondary={palette.secondary} />
        ) : (
          <ActivityAllowanceSettings key={date} summary={allowanceSummary} renderTrigger={open => <CardButton
            style={styles.calorieGroup} onPress={open} disabled={!open} activeOpacity={0.75}
            accessible accessibilityRole={open ? 'button' : undefined} accessibilityHint={open ? 'Opens calorie allowance settings' : undefined}
            accessibilityLabel={`${Math.round(displayValue(calories, calorieGoal))} calories ${displayLabel(calories, calorieGoal)}. ${Math.round(calories)} of ${Math.round(calorieGoal)} consumed.${adjusted ? ` Adjusted with ${activityExtra} estimated activity calories above the base goal of ${Math.round(baseCalorieGoal)}.` : ''}`}>
            <View style={styles.calorieCopy}>
              <Text style={[styles.calorieNumber, { color: palette.ink }]} adjustsFontSizeToFit numberOfLines={1} minimumFontScale={0.7}>{Math.round(displayValue(calories, calorieGoal)).toLocaleString()}</Text>
              <Text style={[styles.calorieLabel, { color: palette.ink }]} numberOfLines={mode === 'left' ? 1 : undefined} adjustsFontSizeToFit={mode === 'left'} minimumFontScale={0.8}>{mode === 'left' ? 'Cal' : 'Calories'} {displayLabel(calories, calorieGoal)}</Text>
              {adjusted && <Text style={[styles.adjustmentLabel, { color: adjustmentColor }]}>(Adjusted)</Text>}
              <Text style={[styles.goalCaption, { color: palette.secondary }]}>{`${Math.round(calories).toLocaleString()} / ${Math.round(calorieGoal).toLocaleString()}`}</Text>
            </View>
            <NutritionRing consumed={calories} target={calorieGoal} size={width < 345 ? 58 : 78} color={calorieRingColor(light)} track={palette.track} icon="flame" />
          </CardButton>} />
        )}
        {mode !== 'burned' && <View style={[styles.divider, { backgroundColor: light ? '#A9CFFA' : '#C9713D' }]} />}
        {mode !== 'burned' && <TrackerSupplementLog key={date + '-supplements'} date={date} ink={palette.ink} secondary={palette.secondary} track={palette.track}
          card={palette.card} border={palette.border} accent={light ? '#1664D9' : '#8F3A1F'} />}
        {mode !== 'burned' && <View style={[styles.divider, { backgroundColor: light ? '#A9CFFA' : '#C9713D', transform: [{ translateX: 8 }] }]} />}
        <TrackerWaterLog key={date + '-water'} date={date} ink={palette.ink} secondary={palette.secondary} track={palette.track}
          card={palette.card} border={palette.border} accent={light ? '#1664D9' : '#8F3A1F'} waterColor={light ? '#287CB9' : '#86BBED'} />
      </View>
      <View style={styles.macros}>
        {MACROS.map(macro => {
          const consumed = safeAmount(totals[macro.key]);
          const target = safeAmount(targets[macro.key]);
          return (
            <View key={macro.key} style={[styles.macroCard, cardStyle]} accessible accessibilityLabel={`${macro.label}: ${Math.round(displayValue(consumed, target))} grams ${displayLabel(consumed, target)}. ${Math.round(consumed)} of ${Math.round(target)} grams consumed.`}>
              <Text style={[styles.macroNumber, { color: palette.ink }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{Math.round(displayValue(consumed, target))}<Text style={styles.unit}>g</Text></Text>
              <Text style={[styles.macroLabel, { color: palette.secondary }]}>{macro.label} {displayLabel(consumed, target)}</Text>
              <NutritionRing consumed={consumed} target={target} size={54} color={macro.color} track={palette.track} icon={macro.icon} />
            </View>
          );
        })}
      </View>
      </View>
      <View onLayout={event => recordPageSize(1, event.nativeEvent.layout)} style={{ width: width || undefined, gap: 12, paddingBottom: 10 }}>
        <View style={{ height: toggleHeight, justifyContent: 'center', paddingHorizontal: 4 }}>
          <Text accessibilityRole="header" style={{ fontFamily: Typography.fontFamily, color: palette.ink, fontSize: Typography.cardTitle, fontWeight: '700' }}>Fiber, Sugar & Sodium</Text>
        </View>
        <View style={[styles.nutrientPage, cardStyle]}>
          <Text style={{ color: palette.secondary }}>Consumed · selected day</Text>
          {micronutrients.filter(field => ['fiberG', 'sugarG', 'sodiumMg'].includes(field.key)).map(field => <View key={field.key} style={[styles.nutrientRow, { borderColor: palette.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: Typography.fontFamily, color: palette.ink, fontSize: Typography.body, fontWeight: '600' }}>{field.label}</Text>
              <Text style={{ fontFamily: Typography.fontFamily, color: palette.secondary, fontSize: Typography.caption, marginTop: 3 }}>{field.total === 0 ? 'No meals logged' : field.known === 0 ? 'Data unavailable' : `${field.known} of ${field.total} entries${field.known < field.total ? ' · partial total' : ''}`}</Text>
            </View>
            <Text style={{ fontFamily: Typography.fontFamily, color: palette.ink, fontSize: 22, fontWeight: '700' }}>{field.amount === null ? '—' : `${Number(field.amount.toFixed(1)).toLocaleString()} ${field.unit}`}</Text>
          </View>)}
          <Text style={{ fontFamily: Typography.fontFamily, color: palette.secondary, fontSize: Typography.caption, lineHeight: 18 }}>Based on available recipe nutrition. Missing nutrients are not counted as zero. These totals have no daily targets.</Text>
        </View>
      </View>
      </ScrollView>
      <View style={{ flexDirection: 'row', justifyContent: 'center', marginTop: -6 }}>
        {PAGES.map((label, index) => <TouchableOpacity key={label}
          accessibilityRole="button" accessibilityLabel={`Show ${label}, page ${index + 1} of ${PAGES.length}`} accessibilityState={{ selected: page === index }}
          onPress={() => { setPage(index); pager.current?.scrollTo({ x: index * width, animated: true }); }}
          hitSlop={{ top: 8, bottom: 8 }} style={{ width: 44, height: 28, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: page === index ? palette.ink : palette.border }} />
        </TouchableOpacity>)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { marginBottom: 0 },
  nutrientPage: { paddingHorizontal: 14, paddingVertical: 10, gap: 6 },
  nutrientRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 1, paddingVertical: 6 },
  toggle: { flexDirection: 'row', padding: 4, borderRadius: 6, gap: 4 },
  toggleOption: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 6, paddingHorizontal: 6 },
  calorieCard: { borderWidth: 1, borderRadius: 6, paddingHorizontal: 10, paddingTop: 4, paddingBottom: 10, minHeight: 118, flexDirection: 'row', alignItems: 'center', gap: 7 },
  divider: { width: 1, alignSelf: 'stretch', marginTop: -4, marginBottom: -10 },
  calorieGroup: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6 },
  calorieCopy: { flex: 1, minWidth: 0 },
  calorieNumber: { fontFamily: Typography.fontFamily, fontSize: 31, fontWeight: '700', letterSpacing: -1.5, fontVariant: ['tabular-nums'] },
  calorieLabel: { fontFamily: Typography.fontFamily, fontSize: Typography.body - 1, fontWeight: '500', marginTop: 3 },
  goalCaption: { fontFamily: Typography.fontFamily, fontSize: Typography.caption - 1, marginTop: 6, fontVariant: ['tabular-nums'] },
  adjustmentLabel: { fontFamily: Typography.fontFamily, fontSize: Typography.caption - 1, fontWeight: '700', marginTop: 2 },
  macros: { flexDirection: 'row', gap: 10 },
  macroCard: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 8, alignItems: 'center', gap: 4 },
  macroNumber: { fontFamily: Typography.fontFamily, fontSize: 20, fontWeight: '700', letterSpacing: -0.7, fontVariant: ['tabular-nums'] },
  unit: { fontFamily: Typography.fontFamily, fontSize: Typography.body, fontWeight: '500' },
  macroLabel: { fontFamily: Typography.fontFamily, fontSize: 11, lineHeight: 14, minHeight: 28, fontWeight: '500', textAlign: 'center', marginTop: -7 },
});
