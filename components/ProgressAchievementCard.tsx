import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';
import type { WorkoutProgressRange } from './workouts/WorkoutProgressCharts';

const RANGE_LABELS: Record<WorkoutProgressRange, string> = {
  '7D': 'Last 7 days', '30D': 'Last 30 days', '6M': 'Last 6 months', '12M': 'Last 12 months', All: 'All time',
};

export type TrainingSessionCount = { label: string; count: number };

/** Recognition of recorded activity, not a fitness score or a leaderboard rank. */
export function ProgressAchievementCard({ section, period, count, totalDays, loading, trainingSessions }: {
  section: 'nutrition' | 'training';
  period: WorkoutProgressRange;
  count: number | null;
  totalDays?: number;
  loading: boolean;
  trainingSessions?: readonly TrainingSessionCount[];
}) {
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const nutrition = section === 'nutrition';
  const palette = nutrition
    ? { background: light ? '#FFF4E7' : '#302016', border: light ? '#F0C691' : '#87502F', accent: light ? '#9A3D13' : '#FFBE72' }
    : { background: light ? '#EDF5FF' : '#17283E', border: light ? '#B9D5FB' : '#315A8A', accent: light ? '#1854A8' : '#9ECBFF' };
  const ready = !loading && count !== null;
  const amount = ready ? Math.max(0, count) : 0;
  const consistent = nutrition && !!totalDays && amount / totalDays >= 0.8;
  const award = !ready ? 'Your progress' : amount === 0 ? 'A fresh start'
    : amount === 1 ? 'First step' : consistent ? 'Consistency star'
    : amount >= 25 ? 'Milestone maker' : amount >= 5 ? 'Building momentum' : 'Great work';
  const headline = loading ? 'Loading your activity…' : !ready ? 'Activity unavailable'
    : nutrition
      ? period === 'All' ? `${amount.toLocaleString()} ${amount === 1 ? 'day' : 'days'} logged`
        : `${amount.toLocaleString()} of ${(totalDays ?? 0).toLocaleString()} days logged`
      : `${amount.toLocaleString()} ${amount === 1 ? 'workout' : 'workouts'} completed`;
  const encouragement = loading ? 'Gathering your saved progress.' : !ready ? 'Reopen the report to try again.'
    : amount === 0 ? nutrition ? 'Your next meal can be your first step.' : 'Your next workout can be your first step.'
    : nutrition ? 'Great job showing up. Keep it going!' : 'Keep going strong, at your own pace!';
  const sessions = !nutrition && ready && trainingSessions?.length ? trainingSessions : null;
  const sessionDescription = sessions?.map(row => `${row.label}, ${row.count.toLocaleString()} ${row.count === 1 ? 'session' : 'sessions'}`).join('. ');

  return <View accessible accessibilityLabel={`${award}. ${RANGE_LABELS[period]}. ${sessionDescription ?? headline}. ${encouragement}`}
    style={[styles.card, { backgroundColor: palette.background, borderColor: palette.border }]}>
    <View style={[styles.medal, { backgroundColor: ready && amount > 0 ? '#FFE4A3' : light ? '#E2E8EF' : '#34404D' }]}>
      <Ionicons name={ready && amount > 0 ? 'trophy' : nutrition ? 'nutrition' : 'barbell'} size={24}
        color={ready && amount > 0 ? '#935400' : light ? '#526273' : '#CFD8E2'} accessible={false} />
    </View>
    <View style={styles.copy}>
      <Text style={[styles.eyebrow, { color: palette.accent }]}>{award} · {RANGE_LABELS[period]}</Text>
      {sessions ? <View style={styles.table}>
        <View style={[styles.tableHeader, { borderBottomColor: palette.border }]}>
          <Text style={[styles.columnHeading, styles.exerciseCell, { color: palette.accent }]}>Exercise</Text>
          <Text style={[styles.columnHeading, styles.sessionsCell, { color: palette.accent }]}>Sessions</Text>
        </View>
        {sessions.map(row => <View key={row.label} style={styles.tableRow}>
          <Text style={[styles.tableValue, styles.exerciseCell, { color: light ? '#172334' : '#F8F1E8' }]}>{row.label}</Text>
          <Text style={[styles.tableValue, styles.sessionsCell, { color: light ? '#172334' : '#F8F1E8' }]}>{row.count.toLocaleString()}</Text>
        </View>)}
      </View>
        : <Text style={[styles.headline, { color: light ? '#172334' : '#F8F1E8' }]}>{headline}</Text>}
      <Text style={[styles.message, { color: light ? '#46566B' : '#D8C8B8' }]}>{encouragement}</Text>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 20, marginTop: 10,
    paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderRadius: 16, flexShrink: 0 },
  medal: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, minWidth: 0, gap: 3 },
  eyebrow: { fontFamily: Typography.fontFamily, fontSize: 10, lineHeight: 14, fontWeight: '700' },
  headline: { fontFamily: Typography.fontFamily, fontSize: 16, lineHeight: 21, fontWeight: '800', fontVariant: ['tabular-nums'] },
  table: { paddingTop: 3, paddingBottom: 2 },
  tableHeader: { flexDirection: 'row', gap: 12, paddingBottom: 5, borderBottomWidth: StyleSheet.hairlineWidth },
  tableRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 28, paddingVertical: 3 },
  columnHeading: { fontFamily: Typography.fontFamily, fontSize: 12, lineHeight: 17, fontWeight: '700' },
  tableValue: { fontFamily: Typography.fontFamily, fontSize: 14, lineHeight: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
  exerciseCell: { flex: 1, minWidth: 0 },
  sessionsCell: { minWidth: 64, textAlign: 'right' },
  message: { fontFamily: Typography.fontFamily, fontSize: 12, lineHeight: 17 },
});
