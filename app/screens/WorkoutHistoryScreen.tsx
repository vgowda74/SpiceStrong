import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/src/auth/AuthProvider';
import { Colors } from '@/src/theme';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { WorkoutButton, workoutStyles } from '@/components/workouts/WorkoutUi';
import { WorkoutMuscleImage } from '@/components/workouts/WorkoutMuscleImage';
import { WorkoutVideoReference } from '@/components/workouts/WorkoutVideoReference';
import { STAGES, formatSet, sessionTotals } from '@/src/workouts/domain';
import type { WorkoutSession } from '@/src/workouts/types';
import { getWorkoutSession } from '@/services/workoutPlannerService';

export default function WorkoutHistoryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>(); const { session: auth } = useAuth(); const owner = auth?.user.id;
  return <WorkoutHistoryContent key={`${owner ?? 'signed-out'}:${id ?? ''}`} owner={owner} id={id} />;
}

function WorkoutHistoryContent({ owner, id }: { owner: string | undefined; id: string | undefined }) {
  const router = useRouter(); const insets = useSafeAreaInsets(); const s = useThemedStyles(workoutStyles); const color = useAppThemeColor();
  const [session, setSession] = useState<WorkoutSession | null>(null); const [error, setError] = useState(''); const [loading, setLoading] = useState(true);
  useEffect(() => {
    let alive = true;
    if (owner && id) getWorkoutSession(owner, id).then(value => {
      if (alive) { if (!value) setError('This session was not found.'); else setSession(value); }
    }).catch(error => { if (alive) setError(error.message); }).finally(() => { if (alive) setLoading(false); });
    else { setLoading(false); setError('Choose a session from your workout history.'); }
    return () => { alive = false; };
  }, [owner, id]);
  const totals = session ? sessionTotals(session) : null;
  const completedExerciseCount = session?.plan.exercises.filter(exercise => session.completedExercises?.some(item => item.exerciseId === exercise.id)
    || exercise.sets.length > 0 && exercise.sets.every(set => session.results.some(row => row.exerciseId === exercise.id && row.setId === set.id))).length ?? 0;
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
  return <View style={[s.screen, { paddingTop: insets.top }]}><View style={s.header}><WorkoutButton title="Back" onPress={() => router.back()} /><Text style={s.title}>Workout record</Text></View>
    <ScrollView contentContainerStyle={s.content}>{loading && <ActivityIndicator color={color(Colors.primary)} />}
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      {session && totals && <>
        <Text style={s.heading}>{session.plan.name}</Text><Text style={s.muted}>{new Date(session.startedAt).toLocaleString()}</Text>
        <View style={s.card}>
          <Text style={s.heading}>Workout summary</Text>
          <View style={s.metricGrid}>
            <SummaryMetric label="Duration" value={durationLabel} />
            <SummaryMetric label="Load volume" value={volumeLabel} />
            <SummaryMetric label="Intensity" value={densityLabel} />
            <SummaryMetric label="Sets" value={String(totals.sets)} />
            <SummaryMetric label="Repetitions" value={String(totals.reps)} />
            <SummaryMetric label="Exercises" value={`${completedExerciseCount}/${session.plan.exercises.length}`} />
          </View>
          <Text style={s.muted}>Intensity is logged load × reps per elapsed minute, including rest. Load volume includes weighted sets with recorded reps; per-hand loads are counted as entered. This is a training log metric, not a fitness score.</Text>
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
                    <Text style={completed ? s.completed : s.exerciseProgress}>{completed ? 'Completed' : 'Not completed'}</Text>
                  </View>
                </View>
                {exercise.video && <WorkoutVideoReference url={exercise.video.url} title={stage.label} compact unframed />}
                {session.notes.filter(note => note.exerciseId === exercise.id).map((note, index) => <Text key={index} style={s.text}>{note.transcript}</Text>)}
              </View>;
            }
            const exerciseCompleted = session.completedExercises?.some(item => item.exerciseId === exercise.id)
              || exercise.sets.length > 0 && exercise.sets.every(set => actual.some(row => row.setId === set.id));
            return <View key={exercise.id} style={s.card}>
              <View style={s.exerciseHeader}>
                <WorkoutMuscleImage muscle={exercise.muscle || 'Full body'} exercise={exercise} width={76} height={76} contentFit="cover" decorative />
                <View style={s.exerciseHeaderCopy}>
                  <Text style={s.heading}>{exercise.name}</Text>
                  <Text style={s.muted}>{exercise.muscle || 'Muscle group not specified'} · {exercise.equipment}</Text>
                  <Text style={exerciseCompleted ? s.completed : s.exerciseProgress}>{exerciseCompleted ? 'Completed' : actual.length ? 'In progress' : 'Not completed'}</Text>
                </View>
              </View>
              {exercise.video && <WorkoutVideoReference url={exercise.video.url} title={exercise.video.source === 'spicestrong' ? 'Watch SpiceStrong demo' : 'Open my video reference'} compact />}
              {session.completedExercises?.some(item => item.exerciseId === exercise.id) && !actual.length && <Text style={s.text}>Exercise completed without recording set details</Text>}
              <Text style={s.muted}>{actual.length} logged sets · {exercise.sets.filter(set => !set.addedDuringSession).length} originally planned</Text>
              {stage.id === 'strength' ? <View style={{ gap: 4 }}>
                {!actual.length && <Text style={s.muted}>No sets recorded.</Text>}
                {exercise.sets.map((planned, index) => {
                  const result = actual.find(row => row.setId === planned.id);
                  if (!result) return null;
                  return <View key={planned.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 }}>
                    <Text style={[s.label, { width: 48 }]}>Set {index + 1}</Text>
                    <Text style={[s.text, { flex: 1 }]}>{result.reps !== null ? `${result.reps} reps` : result.seconds !== null ? `${result.seconds}s` : '—'}</Text>
                    <Text style={[s.text, { flex: 1 }]}>{result.weight !== null ? `${result.weight} ${result.unit}${result.basis === 'per_hand' ? ' per hand' : result.basis === 'total' ? ' total' : ''}` : result.basis === 'bodyweight' ? 'Bodyweight' : '—'}</Text>
                  </View>;
                })}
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
  return <View style={s.metricTile}>
    <Text style={s.metricLabel}>{label}</Text>
    <Text style={s.metricValue} numberOfLines={2} adjustsFontSizeToFit>{value}</Text>
  </View>;
}

const s = StyleSheet.create({
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metricTile: { flexGrow: 1, flexBasis: '30%', minWidth: 88, minHeight: 68, justifyContent: 'center', gap: 5, padding: 9, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surfaceLight },
  metricLabel: { color: Colors.textSecondary, fontSize: 11, fontWeight: '700' },
  metricValue: { color: Colors.text, fontSize: 14, fontWeight: '800' },
  exerciseHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  exerciseHeaderCopy: { flex: 1, gap: 4 },
  completed: { color: '#48B77A', fontSize: 13, fontWeight: '800' },
  exerciseProgress: { color: Colors.textSecondary, fontSize: 13, fontWeight: '700' },
});
