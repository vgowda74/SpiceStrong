import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';
import type { WorkoutSession } from '@/src/workouts/types';

type HealthMetrics = NonNullable<WorkoutSession['healthMetrics']>;
const ZONES = [
  { light: '#1664D9', dark: '#61ADFF' },
  { light: '#237B4B', dark: '#55D48A' },
  { light: '#926000', dark: '#F4C24D' },
  { light: '#B34E13', dark: '#FF9A57' },
  { light: '#BA3048', dark: '#FF7188' },
];

function zoneDuration(minutes: number): string {
  const seconds = Math.round(minutes * 60);
  const wholeMinutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return remainder ? `${wholeMinutes}m ${remainder}s` : `${wholeMinutes} min`;
}

function zoneRange(maximum: number | undefined, index: number): string {
  if (maximum === undefined || !Number.isFinite(maximum) || maximum < 100 || maximum > 240) return 'Range unavailable';
  // Use the maximum saved with this workout, so later profile edits cannot
  // change historical ranges. Multiply before dividing to keep integer bounds.
  const lower = Math.ceil(maximum * (5 + index) / 10);
  if (index === 4) return `${lower}+ BPM`;
  return `${lower}–${Math.ceil(maximum * (6 + index) / 10) - 1} BPM`;
}

export function WorkoutHeartRateSummary({ metrics }: { metrics: HealthMetrics }) {
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const palette = light
    ? { ink: '#172334', muted: '#46566B', surface: '#FFFFFF', border: '#CBD5E1', track: '#D7E0EC' }
    : { ink: '#F8F1E8', muted: '#B8B1AA', surface: '#252525', border: '#49413B', track: '#49413B' };
  const zones = metrics.heartRateZoneMinutes;
  const recordedZones = Array.isArray(zones) && zones.length === 5
    && zones.every(minutes => Number.isFinite(minutes) && minutes >= 0 && minutes <= 1440) ? zones : undefined;
  const recordedMinutes = recordedZones?.reduce((total, minutes) => total + minutes, 0) ?? 0;
  const statistics = [
    { label: 'Average', value: metrics.averageHeartRate, icon: 'heart' as const },
    { label: 'Peak', value: metrics.maxHeartRate, icon: 'pulse' as const },
  ];

  return <View style={styles.section}>
    <Text style={[styles.heading, { color: palette.ink }]}>Heart rate summary</Text>
    <View style={styles.statistics}>
      {statistics.map(statistic => <View key={statistic.label} accessible
        accessibilityLabel={`${statistic.label} heart rate: ${statistic.value === undefined ? 'unavailable' : `${statistic.value} beats per minute`}`}
        style={[styles.statistic, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <View style={styles.statisticLabel}>
          <Ionicons accessible={false} name={statistic.icon} size={18} color={light ? '#BA3048' : '#FF7188'} />
          <Text style={[styles.caption, { color: palette.muted }]}>{statistic.label}</Text>
        </View>
        <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.statisticValue, { color: palette.ink }]}>
          {statistic.value ?? '—'} <Text style={[styles.bpm, { color: palette.muted }]}>BPM</Text>
        </Text>
      </View>)}
    </View>
    <Text style={[styles.caption, { color: palette.muted }]}>Time in zones{metrics.heartRateZonesEstimated ? ' · age-based estimates' : ''}</Text>
    <View style={styles.zones}>
      {ZONES.map((zone, index) => {
        const accent = light ? zone.light : zone.dark;
        const minutes = recordedZones?.[index];
        const duration = minutes === undefined ? '—' : zoneDuration(minutes);
        const range = zoneRange(metrics.estimatedMaxHeartRate, index);
        const share = minutes !== undefined && recordedMinutes > 0 ? Math.min(100, minutes / recordedMinutes * 100) : 0;
        return <View key={index} accessible accessibilityLabel={`Zone ${index + 1}, ${range}, ${minutes === undefined ? 'time unavailable' : duration}`}
          style={[styles.zone, { backgroundColor: `${accent}${light ? '0D' : '14'}`, borderColor: `${accent}55`, borderLeftColor: accent }]}>
          <View style={styles.zoneDetails}>
            <Text style={[styles.zoneName, { color: palette.ink }]}>Zone {index + 1}</Text>
            <Text style={[styles.range, { color: palette.muted }]}>{range}</Text>
            <Text style={[styles.duration, { color: palette.ink }]}>{duration}</Text>
          </View>
          <View style={[styles.track, { backgroundColor: palette.track }]}>
            <View style={[styles.fill, { backgroundColor: accent, width: `${share}%` }]} />
          </View>
        </View>;
      })}
    </View>
    {!recordedZones && <Text style={[styles.note, { color: palette.muted }]}>Zone times weren’t recorded for this workout.</Text>}
    {recordedZones && recordedMinutes === 0 && <Text style={[styles.note, { color: palette.muted }]}>No time recorded in these zones. Readings below Zone 1 are not included.</Text>}
  </View>;
}

const styles = StyleSheet.create({
  section: { marginTop: 16, gap: 12 },
  heading: { fontFamily: Typography.fontFamily, fontSize: 20, fontWeight: '800' },
  statistics: { flexDirection: 'row', gap: 10 },
  statistic: { flex: 1, minWidth: 0, paddingHorizontal: 13, paddingVertical: 14, borderRadius: 16, borderWidth: 1, gap: 9 },
  statisticLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  caption: { fontFamily: Typography.fontFamily, fontSize: 13, fontWeight: '600' },
  statisticValue: { fontFamily: Typography.fontFamily, fontSize: 34, fontWeight: '800', fontVariant: ['tabular-nums'] },
  bpm: { fontFamily: Typography.fontFamily, fontSize: 12, fontWeight: '700' },
  zones: { gap: 8 },
  zone: { borderRadius: 13, borderWidth: 1, borderLeftWidth: 4, paddingHorizontal: 12, paddingVertical: 11, gap: 9 },
  zoneDetails: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 4 },
  zoneName: { fontFamily: Typography.fontFamily, fontSize: 14, fontWeight: '800' },
  range: { flexGrow: 1, fontFamily: Typography.fontFamily, fontSize: 12, fontWeight: '600' },
  duration: { fontFamily: Typography.fontFamily, fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
  note: { fontFamily: Typography.fontFamily, fontSize: 12, lineHeight: 18 },
});
