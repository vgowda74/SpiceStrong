import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Polyline } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import type { BodyStatsEntry, FitnessProfile } from '@/services/fitnessProfileService';
import { Colors } from '@/src/theme';
import { Typography } from '@/src/theme/typography';
import { useAppTheme, useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { cardDepth } from '@/src/theme/cardDepth';
import type { WorkoutProgressRange } from './workouts/WorkoutProgressCharts';

type Props = {
  history: BodyStatsEntry[]; profile: FitnessProfile | null;
  range: WorkoutProgressRange; progress: number | null; loading?: boolean;
};
type Reading = { date: string; value: number; timestamp: number };
type Metric = 'weightKg' | 'bodyFatPercent';
const RANGE_DAYS = { '7D': 7, '30D': 30, '6M': 183, '12M': 365 } as const;
const POUNDS_PER_KG = 2.20462;

function localDay(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function isRealDay(day: unknown): day is string {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const parsed = new Date(`${day}T12:00:00`);
  return Number.isFinite(parsed.getTime()) && localDay(parsed) === day;
}

function readingsFor(history: BodyStatsEntry[], metric: Metric, range: WorkoutProgressRange): Reading[] {
  const today = new Date(); const end = localDay(today);
  const start = new Date(today); if (range !== 'All') start.setDate(start.getDate() - RANGE_DAYS[range] + 1);
  const cutoff = range === 'All' ? '' : localDay(start);
  const days = new Map<string, Reading>();
  for (const entry of history) {
    if (!isRealDay(entry.date) || entry.date > end || entry.date < cutoff) continue;
    const value = entry[metric];
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || (metric === 'bodyFatPercent' && value > 100)) continue;
    const timestamp = Number.isFinite(entry.timestamp) ? entry.timestamp : 0;
    const previous = days.get(entry.date);
    // Deduplicate each metric independently: a later missing/invalid body-fat
    // value must not erase an earlier valid reading from the same local day.
    if (!previous || timestamp > previous.timestamp) days.set(entry.date, { date: entry.date, value, timestamp });
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function trendLabel(readings: Reading[], unit: string, loading: boolean) {
  if (loading) return 'Loading';
  if (!readings.length) return 'No check-ins';
  if (readings.length === 1) return 'Add another check-in';
  const change = readings[readings.length - 1].value - readings[0].value;
  if (change === 0) return 'Unchanged';
  const magnitude = Math.abs(change);
  const amount = magnitude < 0.05 ? '<0.1' : magnitude.toFixed(1);
  return `${change < 0 ? 'Down' : 'Up'} ${amount} ${unit}`;
}

function Sparkline({ readings, color }: { readings: Reading[]; color: string }) {
  const width = 100, height = 34, pad = 4;
  const values = readings.map(reading => reading.value);
  const low = values.length ? Math.min(...values) : 0, high = values.length ? Math.max(...values) : 0;
  const start = readings.length ? Date.parse(`${readings[0].date}T00:00:00Z`) : 0;
  const end = readings.length ? Date.parse(`${readings[readings.length - 1].date}T00:00:00Z`) : start;
  const points = readings.map(reading => ({
    x: end === start ? width / 2 : pad + (Date.parse(`${reading.date}T00:00:00Z`) - start) / (end - start) * (width - pad * 2),
    y: high === low ? height / 2 : height - pad - (reading.value - low) / (high - low) * (height - pad * 2),
  }));
  return <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} accessible={false}>
    {points.length > 1 && <Polyline points={points.map(point => `${point.x},${point.y}`).join(' ')} fill="none" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />}
    {!!points.length && <Circle cx={points[points.length - 1].x} cy={points[points.length - 1].y} r={2.8} fill={color} />}
  </Svg>;
}

/** Saved body trends plus the user's weight-goal progress, never a health score. */
export function BodyProgressSummary({ history, profile, range, progress, loading = false }: Props) {
  const { cardStyle: selectedCardStyle } = useAppTheme();
  const s = useThemedStyles(styles); const color = useAppThemeColor(); const { theme } = useAppTheme();
  const neutral = color(Colors.textSecondary);
  const green = theme === 'performance' ? '#237B62' : '#55D18E';
  const red = theme === 'performance' ? '#BE3845' : '#FF7382';
  const weight = loading ? [] : readingsFor(history, 'weightKg', range).map(reading => ({ ...reading, value: reading.value * POUNDS_PER_KG }));
  const fat = loading ? [] : readingsFor(history, 'bodyFatPercent', range);
  const metrics = [
    { title: 'Weight', readings: weight, suffix: ' lb', changeUnit: 'lb' },
    { title: 'Fat', readings: fat, suffix: '%', changeUnit: 'pts' },
  ];
  const hasGoal = typeof profile?.targetWeightKg === 'number' && Number.isFinite(profile.targetWeightKg) && profile.targetWeightKg > 0;
  const fraction = !loading && hasGoal && progress !== null && Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : null;
  const percent = fraction === null ? null : Math.round(fraction * 100);
  const size = 64, stroke = 5, radius = (size - stroke) / 2, circumference = 2 * Math.PI * radius;

  return <View style={[s.box, cardDepth(theme, selectedCardStyle)]}>
    <Text accessibilityRole="header" style={s.title}>Overall body progress</Text>
    <View style={s.columns}>
      {metrics.map((metric, index) => {
        const first = metric.readings[0], last = metric.readings[metric.readings.length - 1];
        const change = metric.readings.length > 1 ? last.value - first.value : null;
        const trendColor = change === null || change === 0 ? neutral : change < 0 ? green : red;
        const current = last ? `${last.value.toFixed(1)}${metric.suffix}` : '—';
        const assessment = trendLabel(metric.readings, metric.changeUnit, loading);
        return <View key={metric.title} accessible accessibilityLabel={`${metric.title}: ${loading ? 'Loading' : current}. ${assessment}. Selected range ${range}.`}
          style={[s.metric, index > 0 && s.separated]}>
          <View style={s.sparkline} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Sparkline readings={metric.readings} color={trendColor} />
          </View>
          <Text style={s.metricLabel}>{metric.title}</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={s.value}>{current}</Text>
          <View style={s.change}>
            {change !== null && change !== 0 && <Ionicons name={change < 0 ? 'arrow-down' : 'arrow-up'} size={11} color={trendColor} />}
            <Text style={[s.assessment, { color: trendColor }]}>{assessment}</Text>
          </View>
        </View>;
      })}
      <View accessible accessibilityRole={percent === null ? 'text' : 'progressbar'}
        accessibilityLabel="Weight goal progress"
        accessibilityValue={percent === null ? { text: loading ? 'Loading' : hasGoal ? 'Progress unavailable' : 'No saved weight goal' } : { min: 0, max: 100, now: percent, text: `${percent} percent` }}
        style={[s.metric, s.separated]}>
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <Svg width={size} height={size} style={StyleSheet.absoluteFill} accessible={false}>
            <Circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={color(Colors.border)} strokeWidth={stroke} />
            {fraction !== null && fraction > 0 && <Circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={color(Colors.primaryLight)} strokeWidth={stroke}
              strokeDasharray={`${circumference} ${circumference}`} strokeDashoffset={circumference * (1 - fraction)} strokeLinecap="round" rotation={-90} origin={`${size / 2},${size / 2}`} />}
          </Svg>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={s.percent}>{percent === null ? '—' : `${percent}%`}</Text>
        </View>
        <Text style={s.metricLabel}>Weight goal</Text>
        {percent === null && <Text style={s.assessment}>{loading ? 'Loading' : hasGoal ? 'Not available' : 'Set a weight goal'}</Text>}
      </View>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  box: { backgroundColor: Colors.surface, borderColor: Colors.border, borderWidth: 1, borderRadius: 6, padding: 12, gap: 10 },
  title: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 15, fontWeight: '700' },
  columns: { flexDirection: 'row', gap: 4, alignItems: 'stretch' },
  metric: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, gap: 4 },
  separated: { borderLeftWidth: 1, borderLeftColor: Colors.border },
  metricLabel: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 11, lineHeight: 15, textAlign: 'center' },
  value: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 19, fontWeight: '700', fontVariant: ['tabular-nums'] },
  sparkline: { width: '100%', maxWidth: 110, height: 34 },
  assessment: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 11, lineHeight: 15, textAlign: 'center' },
  change: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 2 },
  percent: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
