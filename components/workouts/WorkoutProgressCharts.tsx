import { cardDepth, cardAccent } from '@/src/theme/cardDepth';
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Modal, ScrollView, Text, TextInput, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme, useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { Colors } from '@/src/theme';
import { formatSet } from '@/src/workouts/domain';
import type { WorkoutSession } from '@/src/workouts/types';
import { workoutStyles } from './WorkoutUi';

export type WorkoutProgressRange = '7D' | '30D' | '6M' | '12M' | 'All';
type Period = WorkoutProgressRange;
type Entry = { id: string; date: string; value: number; sets: string[]; isRecord: boolean };
type Series = { key: string; name: string; equipment: string; basis: string; unit: 'lb' | 'reps'; entries: Entry[] };
type GoalMap = Record<string, number>;

const GOALS_KEY = 'spicestrong_workout_progress_goals_v1';
const HIDDEN_KEY = 'spicestrong_workout_progress_hidden_v1';
const PERIODS: readonly Period[] = ['7D', '30D', '6M', '12M', 'All'];


const periodStart = (period: Period) => {
  if (period === 'All') return 0;
  const date = new Date();
  date.setDate(date.getDate() - (period === '7D' ? 6 : period === '30D' ? 29 : period === '6M' ? 182 : 364));
  return date.setHours(0, 0, 0, 0);
};

function completedInRange(history: WorkoutSession[], period: Period) {
  const cutoff = periodStart(period);
  const now = Date.now();
  return history.filter(session => {
    const finished = new Date(session.finishedAt ?? session.startedAt).getTime();
    return session.status === 'completed' && Number.isFinite(finished) && finished >= cutoff && finished <= now;
  });
}

function activityMetrics(history: WorkoutSession[], additionalCompletedWorkouts = 0, additionalTimedSeconds = 0) {
  const completed = history.filter(session => session.status === 'completed');
  const minutes = completed.reduce((sum, session) => sum + (session.finishedAt
    ? Math.max(0, new Date(session.finishedAt).getTime() - new Date(session.startedAt).getTime()) / 60000 : 0), additionalTimedSeconds / 60);
  const loadLb = completed.reduce((sum, session) => sum + session.results.reduce((total, result) => {
    if (result.weight === null || result.weight <= 0 || result.reps === null || result.reps <= 0) return total;
    return total + result.weight * (result.unit === 'kg' ? 2.20462262 : 1) * result.reps;
  }, 0), 0);
  return [
    { value: String(completed.length + additionalCompletedWorkouts), label: 'Workouts' },
    // Video completions do not always have a recorded duration; never invent hours.
    { value: `${(minutes / 60).toFixed(1)}`, label: additionalCompletedWorkouts ? 'Timed hours' : 'Hours trained' },
    { value: loadLb >= 1000 ? `${(loadLb / 1000).toFixed(1)}K` : Math.round(loadLb).toLocaleString(), label: 'Load volume (lb·reps)' },
  ];
}

function ActivitySummary({ history }: { history: WorkoutSession[] }) {
  const { cardStyle: selectedCardStyle } = useAppTheme();
  const themed = useThemedStyles(workoutStyles); const { theme } = useAppTheme();
  const s = { ...themed, card: { ...themed.card, ...cardDepth(theme, selectedCardStyle) } }; const color = useAppThemeColor();
  const metrics = activityMetrics(history);
  return <View style={[s.card, { padding: 16, gap: 16 }]}>
    <View style={{ flexDirection: 'row', gap: 6 }}>
      {metrics.map((metric, index) => <View key={metric.label} style={{ flex: 1, alignItems: 'center', borderLeftWidth: index ? 1 : 0, borderColor: Colors.border, paddingHorizontal: 4, gap: 5 }}>
        <Text style={{ color: cardAccent(theme), fontSize: 29, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{metric.value}</Text>
        <Text style={[s.muted, { textAlign: 'center', lineHeight: 18 }]}>{metric.label}</Text>
      </View>)}
    </View>
  </View>;
}

export function WorkoutActivitySummary({ history, range, progress, calories, loading = false, additionalCompletedWorkouts = 0, additionalTimedSeconds = 0 }: {
  history: WorkoutSession[]; range: WorkoutProgressRange; progress: number | null; loading?: boolean; additionalCompletedWorkouts?: number; additionalTimedSeconds?: number;
  calories: { totalKcal: number | null; recordedWorkouts: number; totalWorkouts: number };
}) {
  const { cardStyle: selectedCardStyle } = useAppTheme();
  const themed = useThemedStyles(workoutStyles); const { theme } = useAppTheme();
  const s = { ...themed, card: { ...themed.card, ...cardDepth(theme, selectedCardStyle) } }; const color = useAppThemeColor();
  const { width } = useWindowDimensions();
  // The achievement card above already shows completed workouts. Use this slot
  // for recorded workout calories, preserving hours and lifting volume.
  const metrics = useMemo(() => [
    { value: calories.totalKcal === null ? '—' : Math.round(calories.totalKcal).toLocaleString(), label: 'Calories burned (kcal)' },
    ...activityMetrics(completedInRange(history, range), additionalCompletedWorkouts, additionalTimedSeconds).slice(1),
  ], [history, range, additionalCompletedWorkouts, additionalTimedSeconds, calories.totalKcal]);
  const fraction = !loading && progress !== null && Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : null;
  const percent = fraction === null ? null : Math.round(fraction * 100);
  // Four columns share the report's width after its outer/card padding and gaps.
  const size = Math.max(44, Math.min(64, Math.floor((width - 76) / 4) - 6));
  const valueHeight = 64, stroke = 6, radius = (size - stroke) / 2, circumference = 2 * Math.PI * radius;
  return <View style={[s.card, { padding: 12, gap: 10 }]}>
    <Text style={[s.heading, { fontSize: 15 }]}>Overall training progress</Text>
    <View style={{ flexDirection: 'row', gap: 4, alignItems: 'stretch' }}>
      {metrics.map((metric, index) => <View key={metric.label} style={{ flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'flex-start', borderLeftWidth: index ? 1 : 0, borderColor: color(Colors.border), paddingHorizontal: 3, gap: 5 }}>
        <View style={{ height: valueHeight, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' }}>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65}
            style={{ color: cardAccent(theme), fontSize: 24, lineHeight: 32, includeFontPadding: false, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{loading ? '—' : metric.value}</Text>
        </View>
        <Text style={[s.muted, { minHeight: 30, fontSize: 11, textAlign: 'center', lineHeight: 15 }]}>{metric.label}</Text>
      </View>)}
      <View accessible accessibilityRole={percent === null ? 'text' : 'progressbar'}
        accessibilityLabel={loading ? 'Workout plan completion is loading' : 'Workout plan completion'}
        accessibilityValue={percent === null ? { text: loading ? 'Loading' : 'Progress unavailable' } : { min: 0, max: 100, now: percent, text: `${percent} percent` }}
        style={{ flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'flex-start', borderLeftWidth: 1, borderColor: color(Colors.border), paddingHorizontal: 3, gap: 5 }}>
        <View style={{ height: valueHeight, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
            <Svg width={size} height={size} style={{ position: 'absolute' }} accessible={false}>
              <Circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={color(Colors.border)} strokeWidth={stroke} />
              {fraction !== null && fraction > 0 && <Circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={cardAccent(theme)} strokeWidth={stroke}
                strokeDasharray={`${circumference} ${circumference}`} strokeDashoffset={circumference * (1 - fraction)} strokeLinecap="round" rotation={-90} origin={`${size / 2},${size / 2}`} />}
            </Svg>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65} style={{ color: color(Colors.text), fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{percent === null ? '—' : `${percent}%`}</Text>
          </View>
        </View>
        <Text style={[s.muted, { minHeight: 30, fontSize: 11, textAlign: 'center', lineHeight: 15 }]}>Completion</Text>
      </View>
    </View>
  </View>;
}

function ExerciseGraph({ item, goal, onGoal, onHide }: { item: Series; goal?: number; onGoal: () => void; onHide: () => void }) {
  const { cardStyle: selectedCardStyle } = useAppTheme();
  const themed = useThemedStyles(workoutStyles); const { theme } = useAppTheme();
  const s = { ...themed, card: { ...themed.card, ...cardDepth(theme, selectedCardStyle) } }; const color = useAppThemeColor();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const entries = [...item.entries].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  const currentMax = Math.max(...entries.map(entry => entry.value), 0);
  const highest = Math.max(currentMax, goal ?? 0, 1);
  const low = 0;
  const y = (value: number) => 86 - (value - low) / highest * 66;
  const first = entries[0], last = entries[entries.length - 1];
  const start = new Date(first.date).getTime(), span = new Date(last.date).getTime() - start;
  const points = entries.map((entry, index) => ({ x: entries.length === 1 ? 150 : span ? 15 + (new Date(entry.date).getTime() - start) / span * 270 : 15 + index / (entries.length - 1) * 270, y: y(entry.value) }));
  const currentUnit = item.unit === 'lb' ? 'lb' : 'reps';
  return <View style={[s.card, { padding: 16, gap: 12 }]}>
    <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: open }}
      accessibilityLabel={`${item.name}. ${open ? 'Collapse' : 'Expand'} progress`}
      onPress={() => { setOpen(value => !value); setExpanded(false); }}
      style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Text style={[s.heading, { flex: 1, minWidth: 0 }]}>{item.name}</Text>
      <Ionicons accessible={false} name={open ? 'chevron-up' : 'chevron-down'} size={22} color={cardAccent(theme)} />
    </TouchableOpacity>
    {open && <>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
      <View style={{ flex: 1, gap: 4 }}><Text style={s.muted}>{item.equipment}{item.basis === 'per_hand' ? ' · per hand' : item.basis === 'total' ? ' · total load' : ''}</Text></View>
      <Text style={[s.muted, { textAlign: 'right', fontSize: 12 }]}>Current max</Text>
    </View>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
      <TouchableOpacity accessibilityRole="button" onPress={onGoal} style={{ minWidth: 120, borderRadius: 6, paddingHorizontal: 14, paddingVertical: 9, backgroundColor: color(Colors.surfaceLight), gap: 2 }}>
        <Text style={[s.label, { fontSize: 13 }]}>Goal</Text><Text style={{ color: cardAccent(theme), fontSize: 24, fontWeight: '800' }}>{goal ? `${goal} ${currentUnit}` : 'Set goal'}</Text>
      </TouchableOpacity>
      <Text style={{ color: cardAccent(theme), fontSize: 27, fontWeight: '700' }}>{currentMax ? `${Number(currentMax.toFixed(1))} ${currentUnit}` : '—'}</Text>
    </View>
    <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded }} accessibilityLabel={`${item.name} progress graph. Tap to view session details`} onPress={() => setExpanded(value => !value)}>
      <Svg width="100%" height={126} viewBox="0 0 300 100" accessible={false}>
        <Line x1={12} x2={288} y1={y(0)} y2={y(0)} stroke={color(Colors.border)} />
        {goal ? <Line x1={12} x2={288} y1={y(goal)} y2={y(goal)} stroke={cardAccent(theme)} strokeWidth={2.5} strokeDasharray="6 4" /> : null}
        {points.length > 1 ? <Polyline points={points.map(point => `${point.x},${point.y}`).join(' ')} fill="none" stroke={cardAccent(theme)} strokeWidth={3} /> : null}
        {points.map((point, index) => <Circle key={entries[index].id} cx={point.x} cy={point.y} r={entries[index].isRecord ? 5 : 3.5} fill={cardAccent(theme)} />)}
      </Svg>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: -8 }}><Text style={s.muted}>{new Date(first.date).toLocaleDateString()}</Text><Text style={s.muted}>{entries.length > 1 ? new Date(last.date).toLocaleDateString() : '1 session'}</Text></View>
    </TouchableOpacity>
    {entries.length < 2 && <Text style={s.muted}>Log this exercise in another session to see its trend.</Text>}
    {expanded && entries.slice().reverse().map(entry => <View key={entry.id} style={{ gap: 4, borderTopWidth: 1, borderTopColor: color(Colors.border), paddingTop: 8 }}>
      <Text style={s.label}>{new Date(entry.date).toLocaleDateString()} · Best {Number(entry.value.toFixed(1))} {currentUnit}</Text>
      {entry.sets.map((set, index) => <Text key={index} style={s.muted}>{set}</Text>)}
    </View>)}
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
      <TouchableOpacity accessibilityRole="button" onPress={onGoal} style={[s.button, { flexDirection: 'row', alignItems: 'center', gap: 7, borderColor: cardAccent(theme) }]}><Text style={{ color: cardAccent(theme), fontSize: 18 }}>◎</Text><Text style={s.label}>Modify Goal</Text></TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" onPress={onHide} style={[s.button, { flexDirection: 'row', alignItems: 'center', gap: 7, borderColor: color(Colors.border) }]}><Text style={s.label}>Remove from progress</Text></TouchableOpacity>
    </View>
    </>}
  </View>;
}

export function WorkoutProgressCharts({ history, range: controlledRange, onRangeChange, showSummary = true }: { history: WorkoutSession[]; range?: WorkoutProgressRange; onRangeChange?: (range: WorkoutProgressRange) => void; showSummary?: boolean }) {
  const { cardStyle: selectedCardStyle } = useAppTheme();
  const themed = useThemedStyles(workoutStyles); const { theme } = useAppTheme();
  const s = { ...themed, card: { ...themed.card, ...cardDepth(theme, selectedCardStyle) } }; const color = useAppThemeColor();
  const [internalPeriod, setInternalPeriod] = useState<Period>('All');
  const period = controlledRange ?? internalPeriod;
  const setPeriod = (next: Period) => { setInternalPeriod(next); onRangeChange?.(next); };
  const [goals, setGoals] = useState<GoalMap>({}); const [hidden, setHidden] = useState<string[]>([]);
  const [goalTarget, setGoalTarget] = useState<Series | null>(null); const [goalText, setGoalText] = useState('');
  useEffect(() => { let active = true; void Promise.all([AsyncStorage.getItem(GOALS_KEY), AsyncStorage.getItem(HIDDEN_KEY)]).then(([goalRaw, hiddenRaw]) => {
    if (!active) return;
    try { const value = goalRaw ? JSON.parse(goalRaw) : {}; if (value && typeof value === 'object' && !Array.isArray(value)) setGoals(value as GoalMap); } catch { setGoals({}); }
    try { const value = hiddenRaw ? JSON.parse(hiddenRaw) : []; if (Array.isArray(value)) setHidden(value.filter(key => typeof key === 'string')); } catch { setHidden([]); }
  }).catch(() => undefined); return () => { active = false; }; }, []);
  const { summary, series } = useMemo(() => {
    const completed = completedInRange(history, period);
    const map = new Map<string, Series>();
    for (const session of completed) {
      for (const exercise of session.plan.exercises.filter(item => item.stage === 'strength')) {
        const results = session.results.filter(item => item.exerciseId === exercise.id);
        const weighted = results.filter(result => result.weight !== null && result.weight > 0);
        const unit: Series['unit'] = weighted.length ? 'lb' : 'reps';
        const basis = weighted[0]?.basis ?? 'bodyweight';
        const key = `${exercise.libraryId ?? exercise.name.trim().toLowerCase()}:${exercise.equipment}:${basis}:${unit}`;
        const item = map.get(key) ?? { key, name: exercise.name, equipment: exercise.equipment, basis, unit, entries: [] };
        if (item.entries.some(entry => entry.id === session.id)) { map.set(key, item); continue; }
        const values = unit === 'lb'
          ? weighted.map(result => result.weight! * (result.unit === 'kg' ? 2.20462262 : 1))
          : results.map(result => result.reps ?? 0).filter(value => value > 0);
        if (!values.length) continue;
        const value = Math.max(...values);
        const matchingResults = unit === 'lb' ? weighted : results;
        item.entries.push({ id: session.id, date: session.finishedAt ?? session.startedAt, value,
          isRecord: false, sets: matchingResults.map((result, index) => `Set ${index + 1} · ${formatSet(result)}`) });
        map.set(key, item);
      }
    }
    const list = [...map.values()].map(item => {
      item.entries.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
      let record = 0;
      item.entries = item.entries.map(entry => { const isRecord = entry.value > record; record = Math.max(record, entry.value); return { ...entry, isRecord }; });
      return item;
    }).sort((a, b) => a.name.localeCompare(b.name));
    return { summary: completed, series: list };
  }, [history, period]);
  const visibleSeries = series.filter(item => !hidden.includes(item.key));
  const saveGoal = async () => {
    if (!goalTarget) return;
    const value = Number(goalText.trim());
    if (!Number.isFinite(value) || value <= 0 || value > 5000) { Alert.alert('Enter a valid goal', 'Use a positive number for your target.'); return; }
    const next = { ...goals, [goalTarget.key]: value };
    try { await AsyncStorage.setItem(GOALS_KEY, JSON.stringify(next)); setGoals(next); setGoalTarget(null); }
    catch { Alert.alert('Could not save goal', 'Please try again.'); }
  };
  const removeTrend = (item: Series) => Alert.alert('Remove this exercise from Progress?', 'This hides the chart only. Your workout history and logged sets stay saved.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: () => { const next = [...hidden, item.key]; setHidden(next); void AsyncStorage.setItem(HIDDEN_KEY, JSON.stringify(next)).catch(() => setHidden(hidden)); } },
  ]);
  const openGoal = (item: Series) => { setGoalTarget(item); setGoalText(goals[item.key] ? String(goals[item.key]) : ''); };
  return <View style={s.section}>
    <Text style={s.heading}>Workout Progress</Text>
    {controlledRange === undefined && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: 'row', gap: 8 }} accessibilityRole="tablist" accessibilityLabel="Progress time range">
      {PERIODS.map(option => <TouchableOpacity key={option} accessibilityRole="tab" accessibilityState={{ selected: period === option }} onPress={() => setPeriod(option)}
        style={[s.chip, { minWidth: 56, alignItems: 'center', borderColor: period === option ? cardAccent(theme) : color(Colors.border), backgroundColor: period === option ? cardAccent(theme) : 'transparent' }]}>
        <Text style={[s.label, { color: period === option ? '#FFFFFF' : cardAccent(theme) }]}>{option}</Text>
      </TouchableOpacity>)}
    </ScrollView>}
    {showSummary && <ActivitySummary history={summary} />}
    <Text style={s.heading}>Exercise Graphs</Text>
    <Text style={s.muted}>Tap an exercise to see its progress graph, goals, and recorded sessions.</Text>
    {visibleSeries.map(item => <ExerciseGraph key={item.key} item={item} goal={goals[item.key]} onGoal={() => openGoal(item)} onHide={() => removeTrend(item)} />)}
    {!visibleSeries.length && <Text style={s.muted}>Complete strength workouts in this time range to see exercise progress.</Text>}
    {!!hidden.length && <View style={s.card}><Text style={s.label}>Removed from Progress</Text>{hidden.map(key => <TouchableOpacity key={key} accessibilityRole="button" onPress={() => { const next = hidden.filter(value => value !== key); setHidden(next); void AsyncStorage.setItem(HIDDEN_KEY, JSON.stringify(next)).catch(() => setHidden(hidden)); }}><Text style={{ color: cardAccent(theme), paddingVertical: 5 }}>Restore exercise trend</Text></TouchableOpacity>)}</View>}
    <Modal visible={!!goalTarget} transparent animationType="fade" onRequestClose={() => setGoalTarget(null)}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.68)', justifyContent: 'center', padding: 22 }}>
        <View style={[s.card, { backgroundColor: color(Colors.surface), padding: 20 }]}>
          <Text style={s.heading}>Set exercise goal</Text>
          <Text style={s.muted}>{goalTarget?.name} · {goalTarget?.unit === 'lb' ? 'lb' : 'reps'}</Text>
          <TextInput accessibilityLabel="Exercise goal" value={goalText} onChangeText={setGoalText} keyboardType="decimal-pad" placeholder="Enter a target" placeholderTextColor={color(Colors.textSecondary)} style={s.input} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity accessibilityRole="button" onPress={() => setGoalTarget(null)} style={[s.button, { flex: 1 }]}><Text style={s.label}>Cancel</Text></TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" onPress={() => void saveGoal()} style={[s.button, { flex: 1, backgroundColor: cardAccent(theme), borderColor: cardAccent(theme) }]}><Text style={[s.label, { color: '#FFFFFF' }]}>Save Goal</Text></TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  </View>;
}
