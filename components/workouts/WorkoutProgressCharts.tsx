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

function OverallProgress({ series }: { series: Series[] }) {
  const s = useThemedStyles(workoutStyles); const color = useAppThemeColor();
  const [expanded, setExpanded] = useState(false);
  const comparable = series.map(item => ({ ...item, entries: [...item.entries].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()) }))
    .filter(item => item.entries.length >= 2 && item.entries[0].value > 0);
  const dates = [...new Set(comparable.flatMap(item => item.entries.map(entry => entry.date)))].sort((a, b) => new Date(a).getTime() - new Date(b).getTime());
  // Equal-weight relative changes avoid adding incompatible kilograms, reps and seconds.
  // Use a fixed exercise cohort; an exercise not yet started contributes its baseline.
  const entries = dates.map(date => ({ date, value: comparable.reduce((sum, item) => {
    const latest = item.entries.filter(entry => new Date(entry.date).getTime() <= new Date(date).getTime()).at(-1);
    return sum + (latest ? latest.value / item.entries[0].value : 1);
  }, 0) / comparable.length * 100 }));
  const first = entries[0], last = entries.at(-1);
  const change = last ? last.value - 100 : 0;
  const trend = !last ? 'More sessions needed' : Math.abs(change) < 1 ? 'Steady' : change > 0 ? 'Upward' : 'Downward';
  const maximum = Math.max(100, ...entries.map(entry => entry.value));
  const minimum = Math.min(100, ...entries.map(entry => entry.value));
  const padding = Math.max((maximum - minimum) * 0.2, 5);
  const y = (value: number) => 88 - (value - minimum + padding) / (maximum - minimum + padding * 2) * 72;
  const start = first ? new Date(first.date).getTime() : 0;
  const span = last ? new Date(last.date).getTime() - start : 0;
  const points = entries.map((entry, index) => ({ x: entries.length === 1 ? 150 : span ? 12 + (new Date(entry.date).getTime() - start) / span * 276 : 12 + index / (entries.length - 1) * 276, y: y(entry.value) }));
  return <View style={s.card}>
    <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded }} accessibilityLabel={`Overall progress, ${trend}. Show dated summary`}
      onPress={() => setExpanded(value => !value)} style={{ gap: 8 }}>
      <Text style={s.heading}>Overall progress</Text>
      <Text style={s.label}>{trend}{last ? ` · ${change > 0 ? '+' : ''}${change.toFixed(1)}%` : ''}</Text>
      <Text style={s.muted}>{last ? `Across ${comparable.length} comparable exercise trends. Includes weight, reps and recorded sets.` : 'Record the same exercise in at least two sessions.'}</Text>
      {!!last && <>
        <Svg width="100%" height={120} viewBox="0 0 300 100" accessible={false}>
          <Line x1={12} x2={288} y1={y(100)} y2={y(100)} stroke={color(Colors.border)} strokeDasharray="4 4" />
          <Polyline points={points.map(point => `${point.x},${point.y}`).join(' ')} fill="none" stroke={color(Colors.primaryLight)} strokeWidth={3} />
          {points.map((point, index) => <Circle key={index} cx={point.x} cy={point.y} r={3} fill={color(Colors.primaryLight)} />)}
        </Svg>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={s.muted}>{new Date(first.date).toLocaleDateString()}</Text><Text style={s.muted}>{new Date(last.date).toLocaleDateString()}</Text></View>
      </>}
    </TouchableOpacity>
    {!!last && <Text style={s.muted}>Average workload change from each exercise’s first recorded session. Different exercises count equally; unrecorded sessions are not treated as zero.</Text>}
    {expanded && entries.map(entry => <View key={entry.date} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, paddingTop: 6 }}>
      <Text style={s.text}>{new Date(entry.date).toLocaleString()}</Text><Text style={s.label}>{(entry.value - 100).toFixed(1)}%</Text>
    </View>)}
  </View>;
}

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
    <OverallProgress series={[...series.values()]} />
    <Text style={s.heading}>Each exercise</Text>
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
