import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/src/auth/AuthProvider';
import { Colors } from '@/src/theme';
import { useAppTheme, useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { WorkoutButton, workoutStyles } from '@/components/workouts/WorkoutUi';
import { MuscleFocusIcon } from '@/components/workouts/MuscleFocusIcon';
import { WorkoutMuscleImage } from '@/components/workouts/WorkoutMuscleImage';
import { WorkoutVideoReference } from '@/components/workouts/WorkoutVideoReference';
import { STAGES, formatSet, sessionTotals } from '@/src/workouts/domain';
import type { WorkoutSession } from '@/src/workouts/types';
import { getWorkoutSession } from '@/services/workoutPlannerService';
import { workoutMuscleImageKey } from '@/src/workouts/muscleImages';
import { readWorkoutActiveCalories, type HealthCalories } from '@/services/healthCaloriesService';
import { acknowledgeWatchWorkoutCommand, pendingWatchWorkoutCommands } from '@/services/watchWorkoutService';
import { saveCompletedWorkoutHealthMetrics } from '@/services/workoutPlannerService';

export default function WorkoutHistoryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>(); const { session: auth } = useAuth(); const owner = auth?.user.id;
  return <WorkoutHistoryContent key={`${owner ?? 'signed-out'}:${id ?? ''}`} owner={owner} id={id} />;
}

function WorkoutHistoryContent({ owner, id }: { owner: string | undefined; id: string | undefined }) {
  const router = useRouter(); const insets = useSafeAreaInsets(); const s = useThemedStyles({ ...workoutStyles, ...historyStyles }); const color = useAppThemeColor(); const { theme } = useAppTheme();
  const darkTheme = theme === 'classic';
  const [session, setSession] = useState<WorkoutSession | null>(null); const [error, setError] = useState(''); const [loading, setLoading] = useState(true);
  const [activeCalories, setActiveCalories] = useState<HealthCalories | null>(null);
  useEffect(() => {
    let alive = true;
    if (owner && id) getWorkoutSession(owner, id).then(value => {
      if (alive) { if (!value) setError('This session was not found.'); else setSession(value); }
    }).catch(error => { if (alive) setError(error.message); }).finally(() => { if (alive) setLoading(false); });
    else { setLoading(false); setError('Choose a session from your workout history.'); }
    return () => { alive = false; };
  }, [owner, id]);
  useEffect(() => {
    if (!session || session.status !== 'completed' || !session.finishedAt) return;
    let current = true;
    setActiveCalories(null);
    void readWorkoutActiveCalories(new Date(session.startedAt).getTime(), new Date(session.finishedAt).getTime())
      .then(result => { if (current) setActiveCalories(result); });
    return () => { current = false; };
  }, [session?.id, session?.startedAt, session?.finishedAt, session?.status]);
  useEffect(() => {
    if (!owner || !session || session.status !== 'completed') return;
    let current = true;
    const poll = async () => {
      const commands = await pendingWatchWorkoutCommands();
      for (const command of commands) {
        if (!current) return;
        if (command.type !== 'healthSummary' || command.sessionId !== session.id) continue;
        const healthMetrics = { activeCalories: command.activeCalories, averageHeartRate: command.averageHeartRate,
          maxHeartRate: command.maxHeartRate, estimatedMaxHeartRate: command.estimatedMaxHeartRate,
          heartRateZoneMinutes: command.heartRateZoneMinutes,
          ...(command.estimatedMaxHeartRate ? { heartRateZonesEstimated: true as const } : {}) };
        const updated = await saveCompletedWorkoutHealthMetrics(owner, session.id, healthMetrics);
        if (current && updated) setSession(updated);
        await acknowledgeWatchWorkoutCommand(command.id);
      }
    };
    void poll().catch(() => {});
    const timer = setInterval(() => { void poll().catch(() => {}); }, 1400);
    return () => { current = false; clearInterval(timer); };
  }, [owner, session?.id, session?.status]);
  const totals = session ? sessionTotals(session) : null;
  const completedExerciseCount = session ? session.plan.exercises.filter(exercise => session.completedExercises?.some(item => item.exerciseId === exercise.id)
    || exercise.sets.length > 0 && exercise.sets.every(set => session.results.some(row => row.exerciseId === exercise.id && row.setId === set.id))).length : 0;
  const targetedMuscles = session ? [...new Set(session.plan.exercises
    .filter(exercise => exercise.stage === 'strength' && (session.completedExercises?.some(item => item.exerciseId === exercise.id)
      || session.results.some(row => row.exerciseId === exercise.id)))
    .map(exercise => workoutMuscleImageKey(exercise.muscle || 'Full body')))] : [];
  const durationSeconds = session?.finishedAt ? Math.max(0, Math.round((new Date(session.finishedAt).getTime() - new Date(session.startedAt).getTime()) / 1000)) : null;
  const durationLabel = durationSeconds === null ? '—' : durationSeconds >= 3600
    ? `${Math.floor(durationSeconds / 3600)}h ${Math.floor((durationSeconds % 3600) / 60)}m`
    : `${Math.floor(durationSeconds / 60)}m`;
  const loadVolumeLbReps = session?.results.reduce((sum, result) => {
    if (result.weight === null || result.weight <= 0 || result.reps === null || result.reps <= 0) return sum;
    return sum + result.weight * result.reps * (result.unit === 'kg' ? 2.2046226218 : 1);
  }, 0) ?? 0;
  const volumeLabel = loadVolumeLbReps > 0 ? `${Math.round(loadVolumeLbReps).toLocaleString()} lb·reps` : '—';
  const densityLabel = loadVolumeLbReps > 0 && durationSeconds !== null && durationSeconds > 0
    ? `${Math.round(loadVolumeLbReps / (durationSeconds / 60)).toLocaleString()} lb·reps/min` : '—';
  const activeCaloriesLabel = typeof session?.healthMetrics?.activeCalories === 'number' ? `${Math.round(session.healthMetrics.activeCalories)} kcal`
    : activeCalories?.status === 'ready' ? `${Math.round(activeCalories.calories)} kcal`
    : activeCalories?.status === 'disconnected' ? 'Connect Health'
      : activeCalories?.status === 'permission' ? 'Allow access'
        : activeCalories ? 'Unavailable' : 'Loading';
  return <View style={[s.screen, { paddingTop: insets.top }]}><View style={s.header}><WorkoutButton title="Back" onPress={() => router.back()} /><Text style={s.title}>Workout record</Text></View>
    <ScrollView contentContainerStyle={s.content}>{loading && <ActivityIndicator color={color(Colors.primary)} />}
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      {session && totals && <>
        <Text style={s.heading}>{session.plan.name}</Text><Text style={s.muted}>{new Date(session.startedAt).toLocaleString()}</Text>
        <View style={s.card}>
          <Text style={s.heading}>Workout summary</Text>
          {!!targetedMuscles.length && <View style={[s.bodyMapRow, { width: '100%', flexWrap: 'nowrap', gap: 10 }]}>
            {(['front', 'back'] as const).map(view => <View key={view} style={[s.bodyMapFigure, { flex: 1, backgroundColor: darkTheme ? '#222D3B' : '#EEF3F8', borderColor: darkTheme ? '#405064' : '#CCD7E4', borderWidth: 1, borderRadius: 16, paddingVertical: 10 }]}>
              <MuscleFocusIcon muscle="full_body" selected={false} selectedMuscles={targetedMuscles} view={view} accent={darkTheme ? '#48B5FF' : '#1664D9'} bodyFill={darkTheme ? '#F4F7FA' : '#D5DEE9'} bodyLine={darkTheme ? '#647589' : '#718197'} muscleFill={darkTheme ? '#AAB7C5' : '#A1AEC0'} size={142} />
              <Text style={[s.bodyMapLabel, { backgroundColor: darkTheme ? '#34475C' : '#1664D9', borderColor: darkTheme ? '#69809A' : '#1664D9' }]}>{view.toUpperCase()}</Text>
            </View>)}
          </View>}
          <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false}
            accessibilityLabel="Workout summary metrics" contentContainerStyle={s.statStrip}>
            <SummaryMetric label="Duration" value={durationLabel} />
            <SummaryMetric label="Active calories" value={activeCaloriesLabel} />
            <SummaryMetric label="Load volume" value={volumeLabel} />
            <SummaryMetric label="Intensity" value={densityLabel} />
            <SummaryMetric label="Sets" value={String(totals.sets)} />
            <SummaryMetric label="Reps" value={String(totals.reps)} />
            <SummaryMetric label="Exercises" value={`${completedExerciseCount}/${session.plan.exercises.length}`} />
          </ScrollView>
          <Text style={s.muted}>Load per minute is logged load × reps per elapsed minute, including rest. Load volume includes weighted sets with recorded reps; per-hand loads are counted as entered.</Text>
          {!!session.healthMetrics?.averageHeartRate && <View style={{ marginTop: 12, gap: 8 }}>
            <Text style={s.heading}>Heart rate summary</Text>
            <Text style={s.muted}>Average {session.healthMetrics.averageHeartRate} bpm · Peak {session.healthMetrics.maxHeartRate ?? '—'} bpm</Text>
            {!!session.healthMetrics.heartRateZoneMinutes?.length && <>
              <Text style={s.muted}>Time in zones{session.healthMetrics.heartRateZonesEstimated ? ' · estimated from age-based max heart rate' : ''}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
                {session.healthMetrics.heartRateZoneMinutes.map((minutes, index) => <View key={index} style={historyStyles.heartZone}>
                  <Text style={historyStyles.zoneValue}>{minutes < 1 ? `${Math.round(minutes * 60)} sec` : `${minutes.toFixed(1)} min`}</Text>
                  <Text style={historyStyles.zoneLabel}>Zone {index + 1} · {['Easy', 'Steady', 'Moderate', 'Hard', 'Near max'][index]}</Text>
                </View>)}
              </View>
            </>}
          </View>}
        </View>
        {STAGES.map(stage => <View key={stage.id}>{session.plan.exercises.some(exercise => exercise.stage === stage.id) && <Text style={s.heading}>{stage.label}</Text>}
          {session.plan.exercises.filter(exercise => exercise.stage === stage.id).map(exercise => {
            const actual = session.results.filter(row => row.exerciseId === exercise.id);
            if (stage.id === 'warmup' || stage.id === 'cooldown' || stage.id === 'cardio') {
              const completed = session.completedExercises?.some(item => item.exerciseId === exercise.id)
                || exercise.sets.length > 0 && exercise.sets.every(set => actual.some(row => row.setId === set.id));
              return <View key={exercise.id} style={s.card}>
                <View style={s.exerciseHeader}>
                  <WorkoutMuscleImage muscle={exercise.muscle || 'Full body'} exercise={exercise} width={68} height={68} contentFit="cover" decorative />
                  <View style={s.exerciseHeaderCopy}>
                    <Text style={s.heading}>{exercise.name || (stage.id === 'cardio' ? 'Cardio' : stage.id === 'warmup' ? 'Warm-up' : 'Cool-down')}</Text>
                    <Text style={s.muted}>{stage.label} · {exercise.muscle || 'Full body'}</Text>
                    <Text style={completed ? s.completed : s.notCompleted}>{completed ? 'Completed' : 'Not completed'}</Text>
                  </View>
                </View>
                {exercise.video && <WorkoutVideoReference url={exercise.video.url} title={stage.label} compact unframed />}
                {session.notes.filter(note => note.exerciseId === exercise.id).map((note, index) => <Text key={index} style={s.text}>{note.transcript}</Text>)}
              </View>;
            }
            const exerciseCompleted = session.completedExercises?.some(item => item.exerciseId === exercise.id)
              || exercise.sets.length > 0 && exercise.sets.every(set => actual.some(row => row.setId === set.id));
            return <View key={exercise.id} style={s.card}>
              <Text style={s.heading}>{exercise.name}</Text>
              <Text style={s.muted}>{exercise.muscle || 'Muscle group not specified'} · {exercise.equipment}</Text>
              <Text style={exerciseCompleted ? s.completed : actual.length ? s.inProgress : s.notCompleted}>{exerciseCompleted ? 'Completed' : actual.length ? 'In progress' : 'Not completed'}</Text>
              {exercise.video && <WorkoutVideoReference url={exercise.video.url} title={exercise.video.source === 'spicestrong' ? 'Watch SpiceStrong demo' : 'Open my video reference'} compact />}
              {session.completedExercises?.some(item => item.exerciseId === exercise.id) && !actual.length && <Text style={s.text}>Exercise completed without recording set details</Text>}
              <Text style={s.muted}>{actual.length} logged sets · {exercise.sets.filter(set => !set.addedDuringSession).length} originally planned</Text>
              {stage.id === 'strength' ? <View style={s.setDetailsWithThumb}>
                <View style={s.setRows}>
                {!actual.length && <Text style={s.muted}>No sets recorded.</Text>}
                {exercise.sets.map((planned, index) => {
                  const result = actual.find(row => row.setId === planned.id);
                  if (!result) return null;
                  return <View key={planned.id} style={s.setRow}>
                    <Text style={[s.setRowText, s.setLabel]}>Set {index + 1}</Text>
                    <Text style={[s.setRowText, s.repsValue]}>{result.reps !== null ? `${result.reps} reps` : result.seconds !== null ? `${result.seconds}s` : '—'}</Text>
                    <Text style={[s.setRowText, s.weightValue]}>{result.weight !== null ? `${result.weight} ${result.unit}${result.basis === 'per_hand' ? '/hand' : result.basis === 'total' ? ' total' : ''}` : result.basis === 'bodyweight' ? 'Bodyweight' : '—'}</Text>
                  </View>;
                })}
                </View>
                <WorkoutMuscleImage muscle={exercise.muscle || 'Full body'} exercise={exercise} width={68} height={68} contentFit="cover" decorative style={s.exerciseThumb} />
              </View> : exercise.sets.map((planned, index) => {
                const result = actual.find(row => row.setId === planned.id);
                return <View key={planned.id} style={s.divider}><Text style={s.label}>Set {index + 1}{planned.addedDuringSession ? ' · added during session' : ''}</Text>
                  {!planned.addedDuringSession && <Text style={s.muted}>Target: {formatSet(planned)}</Text>}
                  <Text style={s.text}>{result ? `Completed: ${formatSet(result)}` : 'Not logged'}</Text>
                </View>;
              })}
              {session.notes.filter(note => note.exerciseId === exercise.id).map((note, index) => <View key={`${note.recordedAt}:${index}`} style={s.divider}><Text style={s.label}>Confirmed workout note</Text><Text selectable style={s.text}>{note.transcript}</Text></View>)}
            </View>;
          })}
        </View>)}
      </>}
    </ScrollView>
  </View>;
}

function SummaryMetric({ label, value }: { label: string; value: string }) {
  return <View style={historyStyles.stat}>
    <Text style={historyStyles.statValue} numberOfLines={2} adjustsFontSizeToFit>{value}</Text>
    <Text style={historyStyles.statLabel}>{label}</Text>
  </View>;
}

const historyStyles = StyleSheet.create({
  bodyMapRow: { flexDirection: 'row', justifyContent: 'space-evenly', alignItems: 'center', paddingVertical: 8 },
  bodyMapFigure: { alignItems: 'center', gap: 7 }, bodyMapLabel: { minWidth: 78, overflow: 'hidden', borderRadius: 8, borderWidth: 1, borderColor: '#6A7D8D', backgroundColor: '#263541', color: '#FFFFFF', fontSize: 12, fontWeight: '900', letterSpacing: 1.3, textAlign: 'center', paddingHorizontal: 12, paddingVertical: 5 },
  exerciseHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 }, exerciseHeaderCopy: { flex: 1, gap: 4 },
  statStrip: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingTop: 4, paddingHorizontal: 2 },
  stat: { width: 104, minHeight: 68, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 6, borderRadius: 12, borderWidth: 1, borderColor: '#563023', backgroundColor: '#2A1915' }, statValue: { color: Colors.text, fontSize: 17, fontWeight: '700', textAlign: 'center' }, statLabel: { color: Colors.textSecondary, fontSize: 9, fontWeight: '800', letterSpacing: 1.1, textAlign: 'center' },
  heartZone: { minWidth: 74, paddingHorizontal: 9, paddingVertical: 8, borderRadius: 10, backgroundColor: '#2A1915', borderWidth: 1, borderColor: '#563023', alignItems: 'center', gap: 3 }, zoneValue: { color: Colors.text, fontSize: 13, fontWeight: '800' }, zoneLabel: { color: Colors.textSecondary, fontSize: 10, fontWeight: '700' },
  setDetailsWithThumb: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 }, setRows: { flex: 1, gap: 6 },
  setRow: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 8, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surfaceLight }, setRowText: { color: Colors.text, fontSize: 13, fontWeight: '700' },
  setLabel: { width: 46, color: Colors.textSecondary, fontSize: 11 }, repsValue: { width: 58 }, weightValue: { flex: 1 },
  exerciseThumb: { alignSelf: 'flex-end', marginBottom: 1 },
  completed: { color: '#47D18C', fontSize: 13, fontWeight: '800' }, inProgress: { color: '#FFC247', fontSize: 13, fontWeight: '800' }, notCompleted: { color: '#FF6B6B', fontSize: 13, fontWeight: '800' },
});
