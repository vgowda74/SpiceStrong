import React from 'react';
import { Text, View } from 'react-native';
import type { WorkoutSession } from '@/src/workouts/types';
import { runningClock, runningTimeline } from '@/src/workouts/running';
import { workoutStyles } from './WorkoutUi';
import { useThemedStyles } from '@/src/theme/AppTheme';
import { WorkoutHeartRateSummary } from './WorkoutHeartRateSummary';

export function RunningSummary({ session }: { session: WorkoutSession }) {
  const s = useThemedStyles(workoutStyles);
  const timeline = runningTimeline(session);
  const activeCalories = session.healthMetrics?.activeCalories;
  return <View style={s.card}>
    <Text style={s.heading}>Running summary</Text>
    <Text style={s.text}>Total {runningClock(timeline.totalSeconds)} · Running {runningClock(timeline.runSeconds)} · Recovery {runningClock(timeline.walkSeconds)}</Text>
    <Text style={s.text}>Active calories: {typeof activeCalories === 'number' && Number.isFinite(activeCalories) && activeCalories >= 0 ? `${Math.round(activeCalories)} kcal` : '-'}</Text>
    <Text style={s.label}>Your intervals</Text>
    {timeline.intervals.map((item, index) => <Text key={index} style={s.text}>{index + 1}. {item.phase === 'run' ? 'Run' : 'Walk / Recover'} · {runningClock(item.seconds)}</Text>)}
    <WorkoutHeartRateSummary metrics={session.healthMetrics ?? {}} />
    {!session.healthMetrics && <Text style={s.muted}>Watch measurements appear after syncing, when Health access and sensor readings are available.</Text>}
  </View>;
}
