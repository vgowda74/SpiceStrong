import { HeaderFrame } from '@/components/HeaderFrame';
import { BackButton } from '@/components/BackButton';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import { useAuth } from '@/src/auth/AuthProvider';
import { Colors } from '@/src/theme';
import { useAppTheme, useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { WorkoutButton, workoutStyles } from '@/components/workouts/WorkoutUi';
import { DetailedMuscleOverview } from '@/components/workouts/DetailedMuscleOverview';
import { WorkoutExerciseThumbnail } from '@/components/workouts/WorkoutExerciseThumbnail';
import { WorkoutExerciseFormGuide } from '@/components/workouts/WorkoutExerciseFormGuide';
import { WorkoutVideoReference } from '@/components/workouts/WorkoutVideoReference';
import { WorkoutHeartRateSummary } from '@/components/workouts/WorkoutHeartRateSummary';
import { RunningSummary } from '@/components/workouts/RunningSummary';
import { STAGES, formatSet, sessionTotals } from '@/src/workouts/domain';
import type { WorkoutSession } from '@/src/workouts/types';
import { getWorkoutHistory, getWorkoutSession } from '@/services/workoutPlannerService';
import { getExerciseSetComparisons, type SetMetricTrend } from '@/src/workouts/setComparisons';
import { readWorkoutActiveCalories, type HealthCalories } from '@/services/healthCaloriesService';
import { drainCompletedWatchWorkoutHealthSummaries } from '@/services/watchWorkoutHealthService';
import { createCompletedWorkoutReport } from '@/src/workouts/completedWorkoutReport';
import { runningTimeline } from '@/src/workouts/running';

export default function WorkoutHistoryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>(); const { session: auth } = useAuth(); const owner = auth?.user.id;
  return <WorkoutHistoryContent key={`${owner ?? 'signed-out'}:${id ?? ''}`} owner={owner} id={id} />;
}

function WorkoutHistoryContent({ owner, id }: { owner: string | undefined; id: string | undefined }) {
  const router = useRouter(); const insets = useSafeAreaInsets(); const s = useThemedStyles({ ...workoutStyles, ...historyStyles }); const color = useAppThemeColor(); const { theme } = useAppTheme();
  const darkTheme = theme === 'classic';
  const focused = useIsFocused();
  const [infoExerciseId, setInfoExerciseId] = useState<string | null>(null);
  const [expandedSections, setExpandedSections] = useState({ warmup: false, cooldown: false });
  useEffect(() => { if (!focused) setInfoExerciseId(null); }, [focused]);
  const { width: windowWidth } = useWindowDimensions();
  const stackSetDetails = windowWidth < 360;
  // Screen padding (24), card padding/borders (26), and the column gap (8).
  // Match the marked right-hand area while retaining room for the set values.
  const exerciseThumbWidth = Math.min(240, Math.max(112, stackSetDetails ? windowWidth - 50 : Math.floor((windowWidth - 58) / 2)));
  const exerciseThumbHeight = Math.max(144, Math.round(exerciseThumbWidth * 0.9));
  const [session, setSession] = useState<WorkoutSession | null>(null); const [error, setError] = useState(''); const [loading, setLoading] = useState(true);
  const infoExercise = session?.plan.exercises.find(exercise => exercise.id === infoExerciseId);
  const [activeCalories, setActiveCalories] = useState<HealthCalories | null>(null);
  const [comparisonHistory, setComparisonHistory] = useState<WorkoutSession[]>([]);
  const [comparisonStatus, setComparisonStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [comparisonAttempt, setComparisonAttempt] = useState(0);
  const [sharing, setSharing] = useState(false);
  const sharingRef = useRef(false);
  const mounted = useRef(true);
  const focusedRef = useRef(focused); focusedRef.current = focused;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const progressColors = darkTheme
    ? { up: '#86EFAC', down: '#FCA5A5', upBackground: '#142D20', downBackground: '#361C1C', upBorder: '#36784C', downBorder: '#9F4A4A' }
    : { up: '#166534', down: '#B42318', upBackground: '#E8F5EC', downBackground: '#FDECEC', upBorder: '#8DBD9B', downBorder: '#E5A6A6' };
  const metricColor = (trend: SetMetricTrend | undefined) => trend === 'up' ? progressColors.up : trend === 'down' ? progressColors.down : undefined;
  useEffect(() => {
    let alive = true;
    if (owner && id) getWorkoutSession(owner, id).then(value => {
      if (alive) { if (!value) setError('This session was not found.'); else setSession(value); }
    }).catch(error => { if (alive) setError(error.message); }).finally(() => { if (alive) setLoading(false); });
    else { setLoading(false); setError('Choose a session from your workout history.'); }
    return () => { alive = false; };
  }, [owner, id]);
  useEffect(() => {
    let current = true;
    setComparisonHistory([]);
    if (!owner || !session || session.status !== 'completed' || session.plan.workoutType === 'running') {
      setComparisonStatus('ready'); return;
    }
    setComparisonStatus('loading');
    void getWorkoutHistory(owner).then(history => {
      if (current) { setComparisonHistory(history); setComparisonStatus('ready'); }
    }).catch(() => { if (current) setComparisonStatus('failed'); });
    return () => { current = false; };
  }, [owner, session?.id, session?.status, comparisonAttempt]);
  const exerciseComparisons = useMemo(() => new Map(session?.status === 'completed' && comparisonStatus === 'ready'
    ? session.plan.exercises.filter(exercise => exercise.stage === 'strength')
      .map(exercise => [exercise.id, getExerciseSetComparisons(session, exercise, comparisonHistory)] as const)
    : []), [session, comparisonHistory, comparisonStatus]);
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
      const updated = await drainCompletedWatchWorkoutHealthSummaries(owner);
      const matching = updated.find(item => item.id === session.id);
      if (current && matching) setSession(matching);
    };
    void poll().catch(() => {});
    const timer = setInterval(() => { void poll().catch(() => {}); }, 1400);
    return () => { current = false; clearInterval(timer); };
  }, [owner, session?.id, session?.status]);
  const totals = session ? sessionTotals(session) : null;
  const completedExerciseCount = session ? session.plan.exercises.filter(exercise =>
    !session.completedExercises?.some(item => item.exerciseId === exercise.id && item.skipped)
    && (session.completedExercises?.some(item => item.exerciseId === exercise.id)
      || exercise.sets.length > 0 && exercise.sets.every(set => session.results.some(row => row.exerciseId === exercise.id && row.setId === set.id)))).length : 0;
  const targetedMuscles = session ? [...new Set(session.plan.exercises
    .filter(exercise => exercise.stage === 'strength'
      && (session.completedExercises?.some(item => item.exerciseId === exercise.id && !item.skipped)
      || session.results.some(row => row.exerciseId === exercise.id)))
    .map(exercise => exercise.muscle).filter(Boolean))] : [];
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
  const storedActiveCalories = session?.healthMetrics?.activeCalories;
  const activeCaloriesLabel = typeof storedActiveCalories === 'number' && Number.isFinite(storedActiveCalories) && storedActiveCalories >= 0
    ? `${Math.round(storedActiveCalories)} kcal`
    : activeCalories?.status === 'ready' && Number.isFinite(activeCalories.calories) && activeCalories.calories >= 0
      ? `${Math.round(activeCalories.calories)} kcal` : '-';
  const sharePdf = async () => {
    if (sharingRef.current || !owner || !session || session.status !== 'completed' || !session.finishedAt) return;
    sharingRef.current = true; setSharing(true);
    try {
      const report = createCompletedWorkoutReport(session, {
        activeCalories: session.plan.workoutType !== 'running' && activeCalories?.status === 'ready' ? activeCalories.calories : undefined,
        comparisons: comparisonStatus === 'ready' ? exerciseComparisons : undefined,
        comparisonUnavailable: comparisonStatus !== 'ready',
        ...(session.plan.workoutType === 'running' ? { running: runningTimeline(session) } : {}),
      });
      const { shareCompletedWorkoutPdf } = await import('@/services/workoutSummarySharing');
      await shareCompletedWorkoutPdf(owner, report, () => mounted.current && focusedRef.current, session.plan.exercises);
    } catch (failure) {
      if (mounted.current && focusedRef.current) Alert.alert('Could not share workout', failure instanceof Error ? failure.message : 'Please try sharing the PDF again.');
    } finally { sharingRef.current = false; if (mounted.current) setSharing(false); }
  };
  return <View style={[s.screen, { paddingTop: insets.top }]}><HeaderFrame style={s.header}><BackButton onPress={() => router.back()} /><Text style={s.title}>Workout record</Text></HeaderFrame>
    <ScrollView contentContainerStyle={s.content}>{loading && <ActivityIndicator color={color(Colors.primary)} />}
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      {session && totals && <>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text style={[s.heading, { flex: 1, minWidth: 0 }]}>{session.plan.name}</Text>
          {session.status === 'completed' && !!session.finishedAt && <WorkoutButton title={sharing ? 'Preparing…' : 'Share PDF'} primary
            disabled={sharing || session.plan.workoutType !== 'running' && comparisonStatus === 'loading'} onPress={() => { void sharePdf(); }} />}
        </View>
        <Text style={s.muted}>{new Date(session.startedAt).toLocaleString()}</Text>
        {session.plan.workoutType === 'running' ? <><RunningSummary session={session} />
          {!session.runningFeedback && session.status === 'completed' && <WorkoutButton title="Add run feedback" onPress={() => router.push({ pathname: '/screens/RunningSessionScreen', params: { id: session.id } } as Href)} />}
        </> : <View style={s.card}>
          <Text style={s.heading}>Workout summary</Text>
          {!!targetedMuscles.length && <View style={[s.bodyMapRow, { width: '100%', flexWrap: 'nowrap', gap: 10 }]}>
            {(['front', 'back'] as const).map(view => <View key={view} style={[s.bodyMapFigure, { flex: 1, backgroundColor: darkTheme ? '#222D3B' : '#EEF3F8', borderColor: darkTheme ? '#405064' : '#CCD7E4', borderWidth: 1, borderRadius: 6, paddingVertical: 10 }]}>
              <DetailedMuscleOverview selectedMuscles={targetedMuscles} view={view} accent={darkTheme ? '#48B5FF' : '#1664D9'} size={142} />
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
          {session.healthMetrics && (session.healthMetrics.averageHeartRate !== undefined || session.healthMetrics.maxHeartRate !== undefined)
            && <WorkoutHeartRateSummary metrics={session.healthMetrics} />}
        </View>}
        {session.status === 'completed' && session.plan.workoutType !== 'running' && comparisonStatus === 'loading'
          && <Text style={s.muted}>Comparing sets with your last session…</Text>}
        {comparisonStatus === 'failed' && <View style={s.card}>
          <Text style={s.muted}>Previous results could not be loaded. Set comparisons are unavailable.</Text>
          <WorkoutButton title="Retry comparisons" onPress={() => setComparisonAttempt(attempt => attempt + 1)} />
        </View>}
        {STAGES.map(stage => {
          const exercises = session.plan.exercises.filter(exercise => exercise.stage === stage.id);
          if (!exercises.length) return null;
          const collapsible = stage.id === 'warmup' || stage.id === 'cooldown';
          const expanded = stage.id === 'warmup' ? expandedSections.warmup : expandedSections.cooldown;
          return <View key={stage.id} style={collapsible ? s.card : undefined}>
          {collapsible ? <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded }}
            accessibilityLabel={`${stage.label}, ${exercises.length} exercises`}
            onPress={() => setExpandedSections(previous => stage.id === 'warmup'
              ? { ...previous, warmup: !previous.warmup } : { ...previous, cooldown: !previous.cooldown })}
            style={{ minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, gap: 4 }}><Text style={s.heading}>{stage.label}</Text>
              <Text style={s.muted}>{exercises.length} exercises · {expanded ? 'Tap to collapse' : 'Tap to expand'}</Text></View>
            <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={22} color={color(Colors.primary)} />
          </TouchableOpacity> : <Text style={s.heading}>{stage.label}</Text>}
          {(!collapsible || expanded) && exercises.map(exercise => {
            const actual = session.results.filter(row => row.exerciseId === exercise.id);
            const actualBySetId = new Map(actual.filter(row => row.setId).map(row => [row.setId, row] as const));
            const orderedSetIds = [...new Set([...exercise.sets.map(set => set.id).filter(Boolean), ...actualBySetId.keys()])];
            const comparison = exerciseComparisons.get(exercise.id);
            const hasComparedSets = comparison && Object.values(comparison.bySetId).some(set => set.trend !== 'none');
            if (stage.id === 'warmup' || stage.id === 'cooldown' || stage.id === 'cardio') {
              const skipped = session.completedExercises?.some(item => item.exerciseId === exercise.id && item.skipped);
              const completed = !skipped && (session.completedExercises?.some(item => item.exerciseId === exercise.id)
                || exercise.sets.length > 0 && exercise.sets.every(set => actual.some(row => row.setId === set.id)));
              return <View key={exercise.id} style={[s.card, s.exerciseCard]}>
                <View style={s.exerciseHeader}>
                  <WorkoutExerciseThumbnail exercise={exercise} width={68} height={68} contentFit="cover"
                    onPress={() => { if (focused) setInfoExerciseId(exercise.id); }} />
                  <View style={s.exerciseHeaderCopy}>
                    <Text style={s.heading}>{exercise.name || (stage.id === 'cardio' ? 'Cardio' : stage.id === 'warmup' ? 'Warm-up' : 'Cool-down')}</Text>
                    <Text style={s.muted}>
                      <Text style={skipped ? s.muted : completed ? s.completed : s.notCompleted}>{skipped ? 'Skipped' : completed ? 'Completed' : 'Not completed'}</Text>
                      {' · '}{stage.label} · {exercise.muscle || 'Full body'}
                    </Text>
                  </View>
                </View>
                {exercise.video && <WorkoutVideoReference url={exercise.video.url} title={stage.label} compact unframed />}
                {session.notes.filter(note => note.exerciseId === exercise.id).map((note, index) => <Text key={index} style={s.text}>{note.transcript}</Text>)}
              </View>;
            }
            const exerciseSkipped = session.completedExercises?.some(item => item.exerciseId === exercise.id && item.skipped);
            const exerciseCompleted = !exerciseSkipped && (session.completedExercises?.some(item => item.exerciseId === exercise.id && !item.skipped)
              || exercise.sets.length > 0 && exercise.sets.every(set => actual.some(row => row.setId === set.id)));
            return <View key={exercise.id} style={[s.card, s.exerciseCard]}>
              <Text style={s.heading}>{exercise.name}</Text>
              <Text style={s.muted}>
                <Text style={exerciseSkipped ? s.muted : exerciseCompleted ? s.completed : actual.length ? s.inProgress : s.notCompleted}>{exerciseSkipped ? 'Skipped' : exerciseCompleted ? 'Completed' : actual.length ? 'In progress' : 'Not completed'}</Text>
                {' · '}{exercise.muscle || 'Muscle group not specified'} · {exercise.equipment}
              </Text>
              {exercise.video && <WorkoutVideoReference url={exercise.video.url} title={exercise.video.source === 'spicestrong' ? 'Watch SpiceStrong demo' : 'Open my video reference'} compact />}
              {exerciseCompleted && !actual.length && <Text style={s.text}>Exercise completed without recording set details</Text>}
              {hasComparedSets && comparison?.previousSession && <Text style={s.muted}>
                Compared with {new Date(comparison.previousSession.startedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
              </Text>}
              {stage.id === 'strength' ? <View style={[s.setDetailsWithThumb, stackSetDetails && s.stackedSetDetails]}>
                <View style={[s.setRows, stackSetDetails && s.stackedSetRows]}>
                {!actual.length && <Text style={s.muted}>No sets recorded.</Text>}
                {orderedSetIds.map((setId, index) => {
                  const result = actualBySetId.get(setId);
                  if (!result) return null;
                  const change = comparison?.bySetId[setId];
                  const up = change?.trend === 'up', down = change?.trend === 'down', mixed = change?.trend === 'mixed';
                  const effortTrend = result.reps !== null ? change?.repsTrend : change?.secondsTrend;
                  const effortLabel = result.reps !== null ? `${result.reps} reps` : result.seconds !== null ? `${result.seconds}s` : '—';
                  const weightLabel = result.weight !== null ? `${result.weight} ${result.unit}${result.basis === 'per_hand' ? '/hand' : result.basis === 'total' ? ' total' : ''}` : result.basis === 'bodyweight' ? 'Bodyweight' : '—';
                  const changeDescription = change?.isNew ? 'New added set.'
                    : [effortTrend === 'up' ? 'Repetitions or duration increased.' : effortTrend === 'down' ? 'Repetitions or duration decreased.' : '',
                      change?.weightTrend === 'up' ? 'Weight increased.' : change?.weightTrend === 'down' ? 'Weight decreased.' : ''].filter(Boolean).join(' ');
                  return <View key={setId} accessible accessibilityLabel={`Set ${index + 1}. ${effortLabel}. ${weightLabel}. ${changeDescription}`}
                    style={[s.setRow, up && { backgroundColor: progressColors.upBackground, borderColor: progressColors.upBorder },
                      down && { backgroundColor: progressColors.downBackground, borderColor: progressColors.downBorder }]}>
                    <View style={s.setLabel}>
                      {(up || mixed) && <Ionicons accessible={false} name="arrow-up" size={mixed ? 8 : 10} color={progressColors.up} />}
                      {(down || mixed) && <Ionicons accessible={false} name="arrow-down" size={mixed ? 8 : 10} color={progressColors.down} />}
                      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}
                        style={[s.setRowText, s.setLabelText, (up || down) && { color: up ? progressColors.up : progressColors.down }]}>Set {index + 1}</Text>
                    </View>
                    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={[s.setRowText, s.repsValue, metricColor(effortTrend) ? { color: metricColor(effortTrend) } : undefined]}>{effortLabel}</Text>
                    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={[s.setRowText, s.weightValue, metricColor(change?.weightTrend) ? { color: metricColor(change?.weightTrend) } : undefined]}>{weightLabel}</Text>
                  </View>;
                })}
                </View>
                <WorkoutExerciseThumbnail exercise={exercise} width={exerciseThumbWidth} height={exerciseThumbHeight}
                  onPress={() => { if (focused) setInfoExerciseId(exercise.id); }} />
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
        </View>;
        })}
      </>}
    </ScrollView>
    {infoExercise && <WorkoutExerciseFormGuide key={`${id}:${infoExercise.id}`} exercise={infoExercise}
      active={focused} onClose={() => setInfoExerciseId(null)} />}
  </View>;
}

function SummaryMetric({ label, value }: { label: string; value: string }) {
  return <View style={historyStyles.stat}>
    <Text style={historyStyles.statValue} numberOfLines={2} adjustsFontSizeToFit>{value}</Text>
    <Text style={historyStyles.statLabel}>{label}</Text>
  </View>;
}

const historyStyles = StyleSheet.create({
  exerciseCard: { paddingVertical: 10, gap: 6 },
  bodyMapRow: { flexDirection: 'row', justifyContent: 'space-evenly', alignItems: 'center', paddingVertical: 8 },
  bodyMapFigure: { alignItems: 'center', gap: 7 }, bodyMapLabel: { minWidth: 78, overflow: 'hidden', borderRadius: 6, borderWidth: 1, borderColor: '#6A7D8D', backgroundColor: '#263541', color: '#FFFFFF', fontSize: 12, fontWeight: '900', letterSpacing: 1.3, textAlign: 'center', paddingHorizontal: 12, paddingVertical: 5 },
  exerciseHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 }, exerciseHeaderCopy: { flex: 1, gap: 4 },
  statStrip: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingTop: 4, paddingHorizontal: 2 },
  stat: { width: 104, minHeight: 68, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 6, borderRadius: 6, borderWidth: 1, borderColor: '#563023', backgroundColor: '#2A1915' }, statValue: { color: Colors.text, fontSize: 17, fontWeight: '700', textAlign: 'center' }, statLabel: { color: Colors.textSecondary, fontSize: 9, fontWeight: '800', letterSpacing: 1.1, textAlign: 'center' },
  setDetailsWithThumb: { flexDirection: 'row', alignItems: 'center', gap: 8 }, setRows: { flex: 1, minWidth: 0, gap: 6 },
  stackedSetDetails: { flexDirection: 'column', alignItems: 'stretch' }, stackedSetRows: { flex: 0, width: '100%' },
  setRow: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6, borderRadius: 6, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surfaceLight }, setRowText: { color: Colors.text, fontSize: 13, fontWeight: '700' },
  setLabel: { width: 44, flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 2 }, setLabelText: { flexShrink: 1, color: Colors.textSecondary, fontSize: 11 }, repsValue: { flex: 0.85, minWidth: 0 }, weightValue: { flex: 1.15, minWidth: 0 },
  completed: { color: '#47D18C', fontSize: 13, fontWeight: '800' }, inProgress: { color: '#FFC247', fontSize: 13, fontWeight: '800' }, notCompleted: { color: '#FF6B6B', fontSize: 13, fontWeight: '800' },
});
