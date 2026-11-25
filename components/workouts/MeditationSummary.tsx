import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '@/src/theme';
import { Typography } from '@/src/theme/typography';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import type { WorkoutVideoCompletion } from '@/src/workouts/calendar';
import { meditationMinutes, meditationSummary } from '@/src/workouts/meditation';

export function MeditationSummary({ records, period }: { records: WorkoutVideoCompletion[]; period?: string }) {
  const s = useThemedStyles(styles); const color = useAppThemeColor();
  const summary = meditationSummary(records);
  if (!summary.completed) return null;
  const missing = summary.completed - summary.recorded;
  return <View style={s.card}>
    <View style={s.heading}>
      <Ionicons name="flower-outline" size={22} color={color(Colors.primary)} accessible={false} />
      <Text accessibilityRole="header" style={s.title}>Meditation</Text>
      {period && <Text style={s.caption}>{period}</Text>}
    </View>
    <View style={s.metrics}>
      <View style={s.metric}><Text style={s.number}>{summary.completed}</Text><Text style={s.caption}>Completed</Text></View>
      <View style={s.metric}><Text style={s.number}>{summary.recorded ? meditationMinutes(summary.seconds) : '—'}</Text><Text style={s.caption}>Minutes</Text></View>
    </View>
    {!!missing && <Text style={s.caption}>Time wasn’t recorded for {missing} earlier {missing === 1 ? 'session' : 'sessions'}.</Text>}
  </View>;
}

const styles = StyleSheet.create({
  card: { padding: 14, borderRadius: 16, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface, gap: 10 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  title: { fontFamily: Typography.fontFamily, fontSize: 17, fontWeight: '700', color: Colors.text, flexGrow: 1 },
  caption: { fontFamily: Typography.fontFamily, fontSize: 13, lineHeight: 19, color: Colors.textSecondary },
  metrics: { flexDirection: 'row', gap: 16 }, metric: { flex: 1, gap: 2 },
  number: { fontFamily: Typography.fontFamily, fontSize: 24, fontWeight: '700', color: Colors.primary, fontVariant: ['tabular-nums'] },
});
