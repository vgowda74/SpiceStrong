import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/src/auth/AuthProvider';
import { Colors } from '@/src/theme';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { WorkoutButton, workoutStyles } from '@/components/workouts/WorkoutUi';
import { MuscleFocusIcon } from '@/components/workouts/MuscleFocusIcon';
import { WorkoutMuscleImage } from '@/components/workouts/WorkoutMuscleImage';
import { WorkoutVideoReference } from '@/components/workouts/WorkoutVideoReference';
import { STAGES, formatSet, sessionTotals } from '@/src/workouts/domain';
import type { WorkoutSession } from '@/src/workouts/types';
import { getWorkoutSession } from '@/services/workoutPlannerService';
import { workoutMuscleImageKey } from '@/src/workouts/muscleImages';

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
  return <View style={[s.screen, { paddingTop: insets.top }]}><View style={s.header}><WorkoutButton title="Back" onPress={() => router.back()} /><Text style={s.title}>Workout record</Text></View>
    <ScrollView contentContainerStyle={s.content}>{loading && <ActivityIndicator color={color(Colors.primary)} />}
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      {session && totals && <>
        <Text style={s.heading}>{session.plan.name}</Text><Text style={s.muted}>{new Date(session.startedAt).toLocaleString()}</Text>
        <View style={s.card}>
          <Text style={s.heading}>Workout summary</Text>
          {!!targetedMuscles.length && <View style={s.bodyMapRow}>
            {(['front', 'back'] as const).map(view => <View key={view} style={s.bodyMapFigure}>
              <MuscleFocusIcon muscle="full_body" selected={false} selectedMuscles={targetedMuscles} view={view} accent="#3298E8" size={142} />
              <Text style={s.bodyMapLabel}>{view.toUpperCase()}</Text>
            </View>)}
          </View>}
          <View style={s.detailMetricRow}>
            <SummaryMetric label="Duration" value={durationLabel} />
            <SummaryMetric label="Load volume" value={volumeLabel} />
          </View>
          <View style={s.statStrip}>
            <SummaryMetric prominent label="Intensity" value={densityLabel} />
            <SummaryMetric prominent label="Sets" value={String(totals.sets)} />
            <SummaryMetric prominent label="Reps" value={String(totals.reps)} />
            <SummaryMetric prominent label="Exercises" value={`${completedExerciseCount}/${session.plan.exercises.length}`} />
          </View>
          <Text style={s.muted}>Load per minute is logged load × reps per elapsed minute, including rest. Load volume includes weighted sets with recorded reps; per-hand loads are counted as entered.</Text>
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

function SummaryMetric({ label, value, prominent = false }: { label: string; value: string; prominent?: boolean }) {
  return <View style={prominent ? s.stat : s.metricTile}>
    <Text style={prominent ? s.statValue : s.metricValue} numberOfLines={2} adjustsFontSizeToFit>{value}</Text>
    <Text style={prominent ? s.statLabel : s.metricLabel}>{label}</Text>
  </View>;
}

const s = StyleSheet.create({
  bodyMapRow: { flexDirection: 'row', justifyContent: 'space-evenly', alignItems: 'center', paddingVertical: 8 },
  bodyMapFigure: { alignItems: 'center', gap: 7 }, bodyMapLabel: { minWidth: 78, overflow: 'hidden', borderRadius: 8, borderWidth: 1, borderColor: '#6A7D8D', backgroundColor: '#263541', color: '#FFFFFF', fontSize: 12, fontWeight: '900', letterSpacing: 1.3, textAlign: 'center', paddingHorizontal: 12, paddingVertical: 5 },
  exerciseHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 }, exerciseHeaderCopy: { flex: 1, gap: 4 },
  detailMetricRow: { flexDirection: 'row', gap: 8 },
  metricTile: { flex: 1, minWidth: 0, minHeight: 52, justifyContent: 'center', gap: 2, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surfaceLight },
  metricLabel: { color: Colors.textSecondary, fontSize: 10, fontWeight: '700' }, metricValue: { color: Colors.text, fontSize: 14, fontWeight: '800' },
  statStrip: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingTop: 2 },
  stat: { flex: 1, minWidth: 0, alignItems: 'center', gap: 4 }, statValue: { color: Colors.text, fontSize: 19, fontWeight: '700', textAlign: 'center' }, statLabel: { color: Colors.textSecondary, fontSize: 9, fontWeight: '800', letterSpacing: 1.1, textAlign: 'center' },
  setDetailsWithThumb: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 }, setRows: { flex: 1, gap: 3 },
  setRow: { minHeight: 27, flexDirection: 'row', alignItems: 'center', gap: 5 }, setRowText: { color: Colors.text, fontSize: 13, fontWeight: '700' },
  setLabel: { width: 46, color: Colors.textSecondary, fontSize: 11 }, repsValue: { width: 58 }, weightValue: { flex: 1 },
  exerciseThumb: { alignSelf: 'flex-end', marginBottom: 1 },
  completed: { color: '#47D18C', fontSize: 13, fontWeight: '800' }, inProgress: { color: '#FFC247', fontSize: 13, fontWeight: '800' }, notCompleted: { color: '#FF6B6B', fontSize: 13, fontWeight: '800' },
});
