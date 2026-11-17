import React, { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { Colors } from '@/src/theme';
import { formatSet } from '@/src/workouts/domain';
import type { WorkoutSession } from '@/src/workouts/types';
import { workoutStyles } from './WorkoutUi';

type Entry = { id: string; date: string; value: number; sets: string[] };
type Series = { name: string; equipment: string; metric: string; basis: string; entries: Entry[] };

export function WorkoutProgressCharts({ history }: { history: WorkoutSession[] }) {
  const s = useThemedStyles(workoutStyles); const color = useAppThemeColor();
  const [expanded, setExpanded] = useState<string | null>(null);
  const series = new Map<string, Series>();
  for (const session of history.filter(item => item.status === 'completed')) {
    for (const exercise of session.plan.exercises.filter(item => item.stage === 'strength')) {
      for (const result of session.results.filter(item => item.exerciseId === exercise.id)) {
        const weighted = result.weight !== null && result.weight > 0 && result.reps !== null;
        const bodyweight = result.basis === 'bodyweight' && (result.weight === null || result.weight === 0);
        const metric = weighted ? 'Volume (kg × reps)' : bodyweight && result.reps !== null ? 'Repetitions' : bodyweight && result.seconds !== null ? 'Time (seconds)' : null;
        if (!metric) continue;
        const basis = weighted ? result.basis : 'bodyweight';
        const key = `${exercise.libraryId ?? exercise.name.trim().toLowerCase()}:${exercise.equipment}:${basis}:${metric}`;
        const item: Series = series.get(key) ?? { name: exercise.name, equipment: exercise.equipment, metric, basis, entries: [] };
        let entry = item.entries.find(row => row.id === session.id);
        if (!entry) { entry = { id: session.id, date: session.finishedAt ?? session.startedAt, value: 0, sets: [] }; item.entries.push(entry); }
        entry.value += weighted ? result.weight! * (result.unit === 'lb' ? 0.45359237 : 1) * result.reps! : metric === 'Repetitions' ? result.reps! : result.seconds!;
        const index = exercise.sets.findIndex(set => set.id === result.setId);
        entry.sets.push(`Set ${index >= 0 ? index + 1 : entry.sets.length + 1} · ${formatSet(result)}`);
        series.set(key, item);
      }
    }
  }
  return <View style={s.section}>
    <Text style={s.heading}>Your progress</Text>
    <Text style={s.muted}>Trends show recorded workload, not a fitness score. Tap a chart for dated records.</Text>
    {[...series.entries()].map(([key, item]) => {
      const entries = item.entries.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
      const first = entries[0], last = entries[entries.length - 1];
      const change = first.value > 0 ? (last.value - first.value) / first.value * 100 : null;
      const trend = entries.length < 2 ? 'More sessions needed' : Math.abs(change ?? 100) < 1 ? 'Steady' : last.value > first.value ? 'Upward' : 'Downward';
      const maximum = Math.max(...entries.map(entry => entry.value), 1);
      const start = new Date(first.date).getTime(), span = new Date(last.date).getTime() - start;
      const points = entries.map((entry, index) => ({ x: entries.length === 1 ? 150 : span ? 12 + (new Date(entry.date).getTime() - start) / span * 276 : 12 + index / (entries.length - 1) * 276, y: 88 - entry.value / maximum * 72 }));
      const open = expanded === key;
      return <View key={key} style={s.card}>
        <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${item.name}, ${item.metric}, ${trend}. Show dated records`}
          onPress={() => setExpanded(open ? null : key)} style={{ gap: 8 }}>
          <Text style={s.heading}>{item.name}</Text>
          <Text style={s.muted}>{item.equipment} · {item.metric}{item.basis === 'per_hand' ? ' · per hand' : item.basis === 'total' ? ' · total load' : item.basis === 'unspecified' ? ' · load basis unspecified' : ''}</Text>
          <Text style={s.label}>{trend}{entries.length > 1 && change !== null ? ` · ${change > 0 ? '+' : ''}${change.toFixed(1)}%` : ''}</Text>
          <Svg width="100%" height={112} viewBox="0 0 300 100" accessible={false}>
            <Line x1={12} y1={88} x2={288} y2={88} stroke={color(Colors.border)} />
            <Polyline points={points.map(point => `${point.x},${point.y}`).join(' ')} fill="none" stroke={color(Colors.primaryLight)} strokeWidth={3} />
            {points.map((point, index) => <Circle key={index} cx={point.x} cy={point.y} r={3.5} fill={color(Colors.primaryLight)} />)}
          </Svg>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={s.muted}>{new Date(first.date).toLocaleDateString()}</Text><Text style={s.muted}>{entries.length > 1 ? new Date(last.date).toLocaleDateString() : ''}</Text></View>
        </TouchableOpacity>
        {open && entries.map(entry => <View key={entry.id} style={{ gap: 4, paddingTop: 8 }}>
          <Text style={s.label}>{new Date(entry.date).toLocaleString()} · {Number(entry.value.toFixed(1))} {item.metric === 'Repetitions' ? 'reps' : item.metric === 'Time (seconds)' ? 'sec' : 'kg × reps'}</Text>
          {entry.sets.map((set, index) => <Text key={index} style={s.text}>{set}</Text>)}
        </View>)}
      </View>;
    })}
    {!series.size && <Text style={s.muted}>Record strength sets to see progress charts.</Text>}
  </View>;
}
