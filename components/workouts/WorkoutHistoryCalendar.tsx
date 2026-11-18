import { Typography } from '@/src/theme/typography';
import React, { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useThemedStyles } from '@/src/theme/AppTheme';
import { localDay, sessionTotals } from '@/src/workouts/domain';
import type { WorkoutSession } from '@/src/workouts/types';
import { WorkoutButton, workoutStyles } from './WorkoutUi';
import { WorkoutIconButton } from './WorkoutIconButton';
import { WorkoutMuscleImage } from './WorkoutMuscleImage';

export function WorkoutHistoryCalendar({ history, busy = false, onDelete }: {
  history: WorkoutSession[]; busy?: boolean; onDelete: (session: WorkoutSession) => void;
}) {
  const s = useThemedStyles(workoutStyles); const router = useRouter();
  const [selected, setSelected] = useState(() => localDay(new Date().toISOString()));
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const completed = history.filter(item => item.status === 'completed');
  const dayOf = (item: WorkoutSession) => localDay(item.finishedAt ?? item.startedAt);
  const counts = new Map<string, number>();
  completed.forEach(item => counts.set(dayOf(item), (counts.get(dayOf(item)) ?? 0) + 1));
  const sessions = completed.filter(item => dayOf(item) === selected);
  const offset = (month.getDay() + 6) % 7;
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((offset + days) / 7) * 7 }, (_, index) => {
    const day = index - offset + 1;
    return day > 0 && day <= days ? new Date(month.getFullYear(), month.getMonth(), day, 12) : null;
  });
  const move = (amount: number) => setMonth(current => new Date(current.getFullYear(), current.getMonth() + amount, 1));
  const selectedDate = new Date(`${selected}T12:00:00`);
  return <View style={s.section}>
    <View style={s.row}>
      <WorkoutButton title="‹" onPress={() => move(-1)} />
      <Text accessibilityRole="header" style={[s.label, { flex: 1, textAlign: 'center' }]}>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Text>
      <WorkoutButton title="›" onPress={() => move(1)} />
    </View>
    <View style={{ flexDirection: 'row' }}>{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day =>
      <Text key={day} style={[s.muted, { flex: 1, textAlign: 'center' }]}>{day}</Text>)}</View>
    <View style={{ gap: 4 }}>{Array.from({ length: cells.length / 7 }, (_, week) => <View key={week} style={{ flexDirection: 'row', gap: 2 }}>
      {cells.slice(week * 7, week * 7 + 7).map((date, index) => {
        if (!date) return <View key={index} style={{ flex: 1 }} />;
        const key = localDay(date.toISOString()); const count = counts.get(key) ?? 0;
        return <TouchableOpacity key={key} accessibilityRole="button" accessibilityState={{ selected: key === selected }}
          accessibilityLabel={`${date.toLocaleDateString(undefined, { dateStyle: 'full' })}, ${count} completed workouts`}
          onPress={() => setSelected(key)} style={[s.button, { flex: 1, paddingHorizontal: 0, paddingVertical: 4, gap: 2 }, key === selected && s.selected]}>
          <Text style={s.label}>{date.getDate()}</Text>
          <Text style={[s.muted, { fontFamily: Typography.fontFamily, fontSize: 10, lineHeight: 12 }]}>{count ? `● ${count}` : ' '}</Text>
        </TouchableOpacity>;
      })}
    </View>)}</View>
    <Text accessibilityRole="header" style={s.heading}>{selectedDate.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })}</Text>
    {sessions.length ? sessions.map(item => {
      const totals = sessionTotals(item);
      return <View key={item.id} style={s.card}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={s.heading}>{item.plan.name}</Text>
            <Text style={s.muted}>{new Date(item.finishedAt ?? item.startedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            {item.plan.exercises.length ? item.plan.exercises.slice(0, 2).map(exercise => <WorkoutMuscleImage key={exercise.id} exercise={exercise} muscle={exercise.muscle || 'Full body'} size={48} decorative />)
              : <WorkoutMuscleImage muscle={item.plan.targetMuscles?.[0] ?? 'Full body'} size={48} decorative />}
          </View>
          <WorkoutIconButton icon="trash-outline" label={`Delete ${item.plan.name} from history`} disabled={busy} destructive onPress={() => onDelete(item)} />
        </View>
        <Text style={s.text}>{totals.sets} logged sets · {totals.exercises} exercises · {totals.reps} reps</Text>
        <WorkoutButton title="View session" onPress={() => router.push({ pathname: '/screens/WorkoutHistoryScreen', params: { id: item.id } } as Href)} />
      </View>;
    }) : <Text style={s.muted}>No workouts completed on this day.</Text>}
  </View>;
}
