import { HeaderFrame } from '@/components/HeaderFrame';
import { BackButton } from '@/components/BackButton';
import { Typography } from '@/src/theme/typography';
import { cardDepth } from '@/src/theme/cardDepth';
import { CardButton } from '@/components/CardButton';
import { SPICE_COACH_ENABLED } from '@/src/config/releaseFeatures';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, ScrollView, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useAuth } from '@/src/auth/AuthProvider';
import { Colors } from '@/src/theme';
import { HomeButton } from '@/components/HomeButton';
import { useAppTheme, useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { WorkoutButton, workoutStyles } from '@/components/workouts/WorkoutUi';
import { WorkoutWeekdayPicker } from '@/components/workouts/WorkoutWeekdayPicker';
import { WorkoutIconButton } from '@/components/workouts/WorkoutIconButton';
import { WorkoutMuscleImage } from '@/components/workouts/WorkoutMuscleImage';
import { useIsFocused } from '@react-navigation/native';
import { WorkoutHistoryCalendar } from '@/components/workouts/WorkoutHistoryCalendar';
import { AppleWatchSetupGuide } from '@/components/workouts/AppleWatchSetupGuide';
import { isWorkoutScheduledOn, nextWorkoutScheduledDate, type ScheduledWorkoutVideo, type WorkoutVideoCompletion } from '@/src/workouts/calendar';
import { getScheduledWorkoutVideos, peekScheduledWorkoutVideos, removeScheduledWorkoutVideo, updateScheduledWorkoutVideoDays } from '@/services/workoutCalendarService';
import { peekRecordList } from '@/services/accountData';
import { getWorkoutVideoCompletions, peekWorkoutVideoCompletions } from '@/services/workoutVideoCompletionService';
import { WEEKDAYS, localDay, newId } from '@/src/workouts/domain';
import type { WorkoutPlan, WorkoutSession } from '@/src/workouts/types';
import { discardActiveWorkout, getActiveWorkout, getWorkoutSession, getWorkoutPlannerSessionHistory, getWorkoutPlans, removeCompletedWorkoutSession, removeWorkoutOccurrence, removeWorkoutPlan, saveWorkoutPlan, startWorkout } from '@/services/workoutPlannerService';
import { getBodyStatsHistory, type BodyStatsEntry } from '@/services/fitnessProfileService';
import { chooseWorkoutMusic } from '@/services/workoutMusicService';
import { drainCompletedWatchWorkoutHealthSummaries } from '@/services/watchWorkoutHealthService';
import { prepareRunningPlan } from '@/services/runningWorkoutService';
import { describeWorkoutVideoReference } from '@/services/workoutVideoPreview';
import { getMoveKitExercise } from '@/src/workouts/moveKitCatalog';
import PaywallModal from '@/components/PaywallModal';
import { GuidedWorkoutLimitReached } from '@/services/workoutAllowanceService';
import type { LimitCheck } from '@/services/subscriptionService';

const FULL_WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const AUTO_CREATE_THUMBNAILS = ['movekit:dumbbell-goblet-squat', 'movekit:floor-press', 'movekit:dumbbell-row-bilateral', 'movekit:standing-dumbbell-overhead-press']
  .flatMap(id => { const exercise = getMoveKitExercise(id); return exercise ? [exercise] : []; });
const EXPLORE_ENTRY_COVERS = [
  { source: require('@/assets/images/workout-programs/push-pull-legs-v1.png'), background: '#382013' },
  { source: require('@/assets/images/workout-programs/intermediate-full-body-blue-v2.png'), background: '#061431' },
  { source: require('@/assets/images/workout-programs/beginner-upper-lower-dumbbells-gold-v1.png'), background: '#F6B900' },
  { source: require('@/assets/images/workout-programs/beginner-full-body-dumbbells-ivory-v1.png'), background: '#F5E9D9' },
] as const;
const weekStart = (date: Date) => { const sunday = new Date(date); sunday.setHours(0, 0, 0, 0); sunday.setDate(sunday.getDate() - sunday.getDay()); return localDay(sunday.toISOString()); };

function PlannerEntryGallery({ kind }: { kind: 'auto' | 'explore' }) {
  const { width: screenWidth } = useWindowDimensions();
  const [galleryWidth, setGalleryWidth] = useState<number | null>(null);
  // Reserve the existing screen padding, column gap, card padding and border.
  // This conservative first-frame size also prevents overflow during rotation.
  const estimatedWidth = Math.max(1, (screenWidth - 36) / 2 - 22);
  const availableWidth = galleryWidth === null ? estimatedWidth : Math.min(galleryWidth, estimatedWidth);
  const cellWidth = Math.max(1, Math.min(kind === 'auto' ? 36 : 32, Math.floor((availableWidth - 9) / 4)));
  const coverHeight = Math.min(40, Math.round(cellWidth * 1.25));
  return <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    onLayout={event => {
      const width = event.nativeEvent.layout.width;
      if (width > 0) setGalleryWidth(previous => previous === width ? previous : width);
    }} style={{ width: '100%', height: 40, flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center', justifyContent: 'space-between', gap: 3 }}>
    {kind === 'auto' ? AUTO_CREATE_THUMBNAILS.map(exercise => <WorkoutMuscleImage key={exercise.id} decorative muscle={exercise.muscle}
      exercise={{ name: exercise.name, equipment: exercise.equipment, libraryId: exercise.id }} size={cellWidth} style={{ borderRadius: 6 }} />)
      : EXPLORE_ENTRY_COVERS.map((cover, index) => <View key={index} style={{ width: cellWidth, height: coverHeight, borderRadius: 6, overflow: 'hidden', backgroundColor: cover.background }}>
        <Image source={cover.source} accessible={false} contentFit="contain" style={{ width: cellWidth, height: coverHeight }} />
      </View>)}
  </View>;
}

function ScheduledWorkoutThumbnail({ url, title, disabled }: { url: string; title: string; disabled: boolean }) {
  const color = useAppThemeColor();
  const thumbnailUrl = describeWorkoutVideoReference(url)?.thumbnailUrl;
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  return <View style={{ width: 112, height: 76, borderRadius: 6, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: color(Colors.surfaceLight) }}>
    {thumbnailUrl && !failed ? <Image
      key={`${thumbnailUrl}:${attempt}`}
      source={{ uri: thumbnailUrl }}
      style={{ width: 112, height: 76 }}
      contentFit="cover"
      cachePolicy={attempt === 0 ? 'memory-disk' : 'none'}
      accessible={false}
      onError={() => { if (attempt === 0) setAttempt(1); else setFailed(true); }}
    /> : <Ionicons accessible={false} name="play-circle-outline" size={28} color={color(Colors.primary)} />}
    {thumbnailUrl && failed ? <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={`Retry thumbnail for ${title}`}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={event => { event.stopPropagation(); setAttempt(value => value + 1); setFailed(false); }}
      style={{ position: 'absolute', top: 0, left: 0, width: 112, height: 76, alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: color(Colors.surfaceLight) }}
    >
      <Ionicons accessible={false} name="refresh-outline" size={24} color={color(Colors.primary)} />
      <Text style={{ fontFamily: Typography.fontFamily, fontSize: 12, color: color(Colors.textSecondary) }}>Retry image</Text>
    </TouchableOpacity> : <View style={{ position: 'absolute', bottom: 5, right: 5, borderRadius: 6, backgroundColor: 'rgba(0,0,0,0.65)', padding: 4 }}><Ionicons accessible={false} name="play" size={15} color="#FFFFFF" /></View>}
  </View>;
}

function mergeCompletedHistory(history: WorkoutSession[], updates: WorkoutSession[], deleted: Set<string>): WorkoutSession[] {
  const merged = new Map(history.filter(session => session.status === 'completed' && !deleted.has(session.id)).map(session => [session.id, session]));
  for (const update of updates) {
    if (update.status !== 'completed' || deleted.has(update.id)) continue;
    const existing = merged.get(update.id);
    merged.set(update.id, existing ? { ...existing, healthMetrics: { ...existing.healthMetrics, ...update.healthMetrics } } : update);
  }
  return [...merged.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

function mergeVideoCompletions(history: WorkoutVideoCompletion[], updates: WorkoutVideoCompletion[]): WorkoutVideoCompletion[] {
  const merged = new Map(history.map(completion => [completion.id, completion]));
  for (const update of updates) merged.set(update.id, update);
  return [...merged.values()].sort((a, b) => b.completedAt.localeCompare(a.completedAt));
}

export default function WorkoutPlannerScreen() {
  const { session } = useAuth();
  const owner = session?.user.id;
  return <WorkoutPlannerContent key={owner ?? 'signed-out'} owner={owner} />;
}

function WorkoutPlannerContent({ owner }: { owner: string | undefined }) {
  const { cardStyle: selectedCardStyle } = useAppTheme();
  const [watchSetupOpen, setWatchSetupOpen] = useState(false);
  const router = useRouter();
  const params = useLocalSearchParams<{ day?: string | string[]; selection?: string | string[] }>();
  const insets = useSafeAreaInsets(); const s = useThemedStyles(workoutStyles); const color = useAppThemeColor();
  const { theme } = useAppTheme();
  const raisedCard = [s.card, cardDepth(theme, selectedCardStyle)];
  const [initial] = useState(() => {
    const planRows = owner ? peekRecordList<WorkoutPlan>(owner, 'workout_plan') : undefined;
    const sessions = (owner ? peekRecordList<WorkoutSession>(owner, 'workout_session') : undefined)
      ?.map(row => row.value).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    return {
      plans: planRows?.map(row => row.value).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      completed: sessions?.filter(item => item.status === 'completed') ?? [],
      incomplete: sessions?.filter(item => item.status === 'incomplete') ?? [],
      videos: owner ? peekScheduledWorkoutVideos(owner) : undefined,
      videoCompletions: owner ? peekWorkoutVideoCompletions(owner) : undefined,
      bodyChecks: owner ? peekRecordList<BodyStatsEntry>(owner, 'measurements')?.map(row => row.value) : undefined,
    };
  });
  const [plans, setPlans] = useState<WorkoutPlan[]>(initial.plans ?? []); const [history, setHistory] = useState<WorkoutSession[]>(initial.completed);
  const [incompleteHistory, setIncompleteHistory] = useState<WorkoutSession[]>(initial.incomplete);
  const [active, setActive] = useState<WorkoutSession | null>(null); const [loading, setLoading] = useState(initial.plans === undefined); const [busy, setBusy] = useState(false);
  const [activeReady, setActiveReady] = useState(false);
  const [videosReady, setVideosReady] = useState(initial.videos !== undefined);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [bodyChecksReady, setBodyChecksReady] = useState(initial.bodyChecks !== undefined);
  const [error, setError] = useState(''); const [tab, setTab] = useState<'plans' | 'history'>('plans'); const [day, setDay] = useState(new Date().getDay());
  const [guidedPaywall, setGuidedPaywall] = useState<LimitCheck | null>(null);
  const [videos, setVideos] = useState<ScheduledWorkoutVideo[]>(initial.videos ?? []);
  const [videoCompletions, setVideoCompletions] = useState<WorkoutVideoCompletion[]>(initial.videoCompletions ?? []);
  const [bodyChecks, setBodyChecks] = useState<BodyStatsEntry[]>(initial.bodyChecks ?? []);
  const [editingVideo, setEditingVideo] = useState<string | null>(null);
  const [videoDays, setVideoDays] = useState<number[]>([]);
  const routeDay = typeof params.day === 'string' && /^[0-6]$/.test(params.day) ? Number(params.day) : undefined;
  const routeSelection = typeof params.selection === 'string' ? params.selection : undefined;
  useEffect(() => {
    if (routeDay !== undefined) setDay(routeDay);
    if (routeSelection) setTab('plans');
  }, [routeDay, routeSelection]);
  const request = useRef(0);
  const hasLoaded = useRef(initial.plans !== undefined);
  const deletedSessions = useRef(new Set<string>());
  const watchRevision = useRef(0);
  const watchHistoryUpdates = useRef(new Map<string, { revision: number; session: WorkoutSession }>());
  const watchVideoUpdates = useRef(new Map<string, { revision: number; completion: WorkoutVideoCompletion }>());
  const locked = useRef(false); const visible = useRef(false); const openingSession = useRef(false);
  const load = useCallback(async () => {
    if (!owner) return;
    const token = ++request.current;
    const snapshotRevision = watchRevision.current;
    if (visible.current && !hasLoaded.current) setLoading(true);
    const current = () => visible.current && token === request.current;
    const reportFailure = (failure: unknown) => {
      if (current()) setError(failure instanceof Error ? failure.message : 'Could not load your workouts.');
    };
    setError('');
    setHistoryLoading(true);
    // Share one fresh active read: it remains authoritative and expires an old
    // session before history is queried, without holding up the schedule cards.
    const activeRequest = getActiveWorkout(owner).then(nextActive => {
      if (current()) {
        const concurrentActive = nextActive ? watchHistoryUpdates.current.get(nextActive.id) : undefined;
        setActive(concurrentActive && concurrentActive.revision > snapshotRevision ? null : nextActive);
        setActiveReady(true);
      }
      return nextActive;
    });
    const scheduleRequest = Promise.all([getWorkoutPlans(owner), getScheduledWorkoutVideos(owner), activeRequest])
      .then(([nextPlans, nextVideos]) => {
        if (!current()) return;
        setPlans([...new Map(nextPlans.map(plan => [plan.id, plan])).values()]);
        setVideos([...new Map(nextVideos.map(video => [video.id, video])).values()]);
        setVideosReady(true);
        hasLoaded.current = true;
      }).catch(reportFailure).finally(() => { if (current()) setLoading(false); });
    const historyRequest = activeRequest.then(() => getWorkoutPlannerSessionHistory(owner)).then(nextHistory => {
      if (!current()) return;
      // A Watch save may finish after this history snapshot was requested.
      const concurrentUpdates = [...watchHistoryUpdates.current.values()].filter(update => update.revision > snapshotRevision).map(update => update.session);
      setHistory(mergeCompletedHistory(nextHistory.completed, concurrentUpdates, deletedSessions.current));
      setIncompleteHistory(nextHistory.incomplete.filter(session => !deletedSessions.current.has(session.id)));
      for (const [id, update] of watchHistoryUpdates.current) {
        if (update.revision <= snapshotRevision) watchHistoryUpdates.current.delete(id);
      }
    }).catch(reportFailure);
    const completionsRequest = getWorkoutVideoCompletions(owner).then(nextVideoCompletions => {
      if (!current()) return;
      const concurrentVideoUpdates = [...watchVideoUpdates.current.values()].filter(update => update.revision > snapshotRevision).map(update => update.completion);
      setVideoCompletions(mergeVideoCompletions(nextVideoCompletions, concurrentVideoUpdates));
      for (const [id, update] of watchVideoUpdates.current) {
        if (update.revision <= snapshotRevision) watchVideoUpdates.current.delete(id);
      }
    }).catch(reportFailure);
    const bodyChecksRequest = getBodyStatsHistory(owner).then(nextBodyChecks => {
      if (current()) { setBodyChecks(nextBodyChecks); setBodyChecksReady(true); }
    }).catch(reportFailure);
    await Promise.all([scheduleRequest, bodyChecksRequest, Promise.all([historyRequest, completionsRequest])
      .finally(() => { if (current()) setHistoryLoading(false); })]);
  }, [owner]);
  useFocusEffect(useCallback(() => {
    visible.current = true;
    let focused = true;
    let syncingWatch = false;
    void load();
    const syncWatch = () => {
      if (!owner || !focused || syncingWatch || locked.current) return;
      syncingWatch = true;
      void drainCompletedWatchWorkoutHealthSummaries(owner, { onVideoTracking: (_run, completion) => {
        if (!completion || !focused || !visible.current) return;
        watchVideoUpdates.current.set(completion.id, { revision: ++watchRevision.current, completion });
        setVideoCompletions(previous => mergeVideoCompletions(previous, [completion]));
      } })
        .then(updated => {
          if (!focused || !visible.current) return;
          const latestUpdates = new Map(updated.map(item => [item.id, item]));
          setActive(previous => latestUpdates.get(previous?.id ?? '')?.status === 'completed' ? null
            : latestUpdates.get(previous?.id ?? '') ?? previous);
          const accepted = updated.filter(session => session.status === 'completed' && !deletedSessions.current.has(session.id));
          for (const session of accepted) watchHistoryUpdates.current.set(session.id, { revision: ++watchRevision.current, session });
          if (accepted.length) setHistory(previous => mergeCompletedHistory(previous, accepted, deletedSessions.current));
        })
        .catch(() => { /* A later focus or poll retries the queued health summary. */ })
        .finally(() => { syncingWatch = false; });
    };
    // Sensor enrichment must not delay publishing the account's calendar.
    syncWatch();
    const timer = setInterval(syncWatch, 1800);
    return () => { focused = false; visible.current = false; request.current += 1; clearInterval(timer); };
  }, [load, owner]));
  const perform = async (fn: () => Promise<unknown>) => {
    if (locked.current) return;
    locked.current = true; setBusy(true); setError('');
    try { await fn(); } catch (error) {
      if (visible.current) {
        if (error instanceof GuidedWorkoutLimitReached) setGuidedPaywall(error.limitCheck);
        else setError(error instanceof Error ? error.message : 'Could not update your workouts.');
      }
    }
    finally { locked.current = false; if (visible.current) setBusy(false); }
  };
  const requireWeeklyCheckIn = async () => {
    if (!owner) return false;
    let latestBodyChecks: BodyStatsEntry[];
    try { latestBodyChecks = await getBodyStatsHistory(owner); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not verify this week’s check-in. Try again.'); return false; }
    if (!visible.current) return false;
    setBodyChecks(latestBodyChecks);
    if (latestBodyChecks.some(entry => entry.weekOf === weekStart(new Date()))) return true;
    Alert.alert('Weekly body check-in required', 'Please complete your weekly body check-in before you start your workout.', [
      { text: 'Later', style: 'cancel' },
      { text: 'Enter check-in', onPress: () => { if (visible.current) router.push('/screens/BodyCheckInScreen' as Href); } },
    ]);
    return false;
  };
  const openSession = async (id: string, checkInAlreadyVerified = false) => {
    if (!owner || openingSession.current) return;
    openingSession.current = true;
    try {
      if (!checkInAlreadyVerified && !await requireWeeklyCheckIn()) return;
      if (!visible.current) return;
      const savedSession = await getWorkoutSession(owner, id);
      if (!savedSession || !visible.current) return;
      await chooseWorkoutMusic(owner, { beforeOpen: () => {
        if (!visible.current) return false;
        // Prepare the workout before switching apps so it is ready on return.
        setBusy(false);
        router.push({ pathname: savedSession.plan.workoutType === 'running' ? '/screens/RunningSessionScreen' : '/screens/WorkoutSessionScreen', params: { id, planId: savedSession.plan.id } } as Href);
        return true;
      } });
    } catch (failure) {
      if (visible.current) setError(failure instanceof Error ? failure.message : 'Could not open this workout. Please try again.');
    } finally { openingSession.current = false; }
  };
  const switchWorkoutToToday = (plan: WorkoutPlan) => void perform(async () => {
    if (!owner) return;
    const today = new Date();
    const todayKey = localDay(today.toISOString());
    await saveWorkoutPlan(owner, {
      ...plan,
      id: newId(),
      weekdays: [],
      oneTimeDate: todayKey,
      repeatCycle: undefined,
      excludedDates: [],
      updatedAt: new Date().toISOString(),
      exercises: plan.exercises.map(exercise => ({
        ...exercise,
        id: newId(),
        sets: exercise.sets.map(set => ({ ...set, id: newId() })),
      })),
    });
    if (!visible.current) return;
    setDay(today.getDay());
    await load();
  });
  const begin = (plan: WorkoutPlan) => void perform(async () => {
    if (!owner) return;
    // Refresh the active pointer so another screen's completion is respected.
    const current = await getActiveWorkout(owner);
    if (!visible.current) return;
    setActive(current);
    if (current) {
      if (current.plan.id === plan.id) {
        if (await requireWeeklyCheckIn()) await openSession(current.id, true);
      }
      else Alert.alert('A workout is already in progress', `“${current.plan.name}” is still active. Resume it and complete every exercise before finishing; then you can start “${plan.name}”.`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Resume workout', onPress: () => { if (visible.current) void openSession(current.id, true); } },
      ]);
      return;
    }
    if (day !== new Date().getDay()) {
      Alert.alert('Workout scheduled for later', `You can start “${plan.name}” on ${FULL_WEEKDAYS[day]}.`);
      return;
    }
    if (!await requireWeeklyCheckIn()) return;
    let startingPlan = plan;
    if (plan.workoutType === 'running') {
      startingPlan = await prepareRunningPlan(owner, plan.id);
      if (!visible.current) return;
      setPlans(previous => previous.map(item => item.id === startingPlan.id ? startingPlan : item));
    }
    const started = await startWorkout(owner, startingPlan); if (visible.current) { setActive(started); await openSession(started.id, true); }
  });
  const orphan = active && !plans.some(plan => plan.id === active.plan.id) ? active : null;
  const todayKey = localDay(new Date().toISOString());
  const completedVideoIdsToday = new Set(videoCompletions.filter(item => item.completedDate === todayKey).map(item => item.videoId));
  const isToday = day === new Date().getDay();
  const dayOffset = (day - new Date().getDay() + 7) % 7;
  const isFutureDay = dayOffset > 0;
  const selectedDate = new Date(`${todayKey}T12:00:00`);
  selectedDate.setDate(selectedDate.getDate() + dayOffset);
  const selectedDateKey = localDay(selectedDate.toISOString());
  const focused = useIsFocused();
  const dayPlans = plans.filter(plan => isWorkoutScheduledOn(plan, selectedDateKey));
  const completedTodayIds = new Set(isToday ? history.filter(item => item.status === 'completed'
    && localDay(item.finishedAt ?? item.startedAt) === todayKey).map(item => item.plan.id) : []);
  const completedTodayPlans = dayPlans.filter(plan => completedTodayIds.has(plan.id));
  const scheduledPlans = dayPlans.filter(plan => !completedTodayIds.has(plan.id));
  const pickerEnd = new Date(`${todayKey}T12:00:00`);
  pickerEnd.setDate(pickerEnd.getDate() + 6);
  const pickerEndKey = localDay(pickerEnd.toISOString());
  const upcomingCycles = plans.flatMap(plan => {
    if (!plan.repeatCycle) return [];
    const nextDate = nextWorkoutScheduledDate(plan, todayKey);
    return nextDate && nextDate > pickerEndKey ? [{ plan, nextDate }] : [];
  }).sort((left, right) => left.nextDate.localeCompare(right.nextDate));
  const dayVideos = videos.filter(video => video.weekdays.includes(day));
  const thisWeek = weekStart(new Date());
  const hasCheckIn = bodyChecks.some(entry => entry.weekOf === thisWeek);
  const showCheckIn = bodyChecksReady && (day === 0 || (isToday && !hasCheckIn));
  const trash = (name: string, onPress: () => void) => <WorkoutIconButton icon="trash-outline" label={`Delete ${name}`} disabled={busy} destructive onPress={onPress} />;
  const requestDeleteUpcomingCycle = (plan: WorkoutPlan) => {
    Alert.alert('Delete this workout plan?', active?.plan.id === plan.id
      ? `Remove “${plan.name}” and discard its unfinished session? Logged progress in that session will be deleted.`
      : `Remove “${plan.name}” from its entire alternating series? Completed history will be kept.`,
    [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete plan', style: 'destructive', onPress: () => void perform(async () => {
      if (owner) { await removeWorkoutPlan(owner, plan.id); await load(); }
    }) }]);
  };
  const requestDeletePlan = (plan: WorkoutPlan) => {
    const deleteSeries = () => void perform(async () => {
      if (owner) { await removeWorkoutPlan(owner, plan.id); await load(); }
    });
    if (plan.workoutType === 'running' || plan.oneTimeDate) {
      Alert.alert('Delete this workout plan?', active?.plan.id === plan.id
        ? `Remove “${plan.name}” and discard its unfinished session? Logged progress in that session will be deleted.`
        : `Remove “${plan.name}” from all scheduled days? Your logged history will be kept.`,
      [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete plan', style: 'destructive', onPress: deleteSeries }]);
      return;
    }
    const dateLabel = isToday ? 'today' : selectedDate.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
    Alert.alert('Delete scheduled workout?',
      `Remove “${plan.name}” only for ${dateLabel}, or delete its entire recurring series? Completed history stays saved.`
        + (active?.plan.id === plan.id ? ' Deleting a date with an unfinished session, or the entire series, also discards that session’s logged progress.' : ''),
      [{ text: 'Cancel', style: 'cancel' },
        { text: isToday ? 'Today’s workout only' : 'This date only', style: 'destructive', onPress: () => void perform(async () => {
          if (owner) { await removeWorkoutOccurrence(owner, plan.id, selectedDateKey); await load(); }
        }) },
        { text: 'Entire series', style: 'destructive', onPress: deleteSeries }]);
  };
  const card = (plan: WorkoutPlan, manage = false, completedToday = false) => {
    const canStart = isToday || active?.plan.id === plan.id;
    const actionLabel = !activeReady ? 'Checking workout…' : active?.plan.id === plan.id ? 'Resume workout' : completedToday ? 'Start again' : 'Start workout';
    return <View key={plan.id} style={raisedCard}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${actionLabel}: ${plan.name}`} accessibilityState={{ disabled: busy || !canStart || !activeReady }} disabled={busy || !canStart || !activeReady} onPress={() => begin(plan)} style={{ gap: 8 }}>
      <Text style={s.heading}>{plan.name}</Text>
      {completedToday && <View style={[s.selected, { alignSelf: 'flex-start', borderRadius: 6, paddingHorizontal: 10, paddingVertical: 4 }]}><Text style={s.label}>Completed today</Text></View>}
    </TouchableOpacity>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} nestedScrollEnabled contentContainerStyle={{ flexDirection: 'row', gap: 6 }} accessibilityLabel={`${plan.name} exercise thumbnails`}>
      {plan.workoutType === 'running' ? <View style={s.row}><Image source={require('@/assets/images/workouts/running-session.png')} style={{ width: 64, height: 64, borderRadius: 6 }} contentFit="cover" /><Text style={s.muted}>Guided run and recovery</Text></View> : plan.exercises.length ? plan.exercises.map(exercise => <WorkoutMuscleImage key={exercise.id} exercise={exercise} muscle={exercise.muscle || 'Full body'} size={52} decorative />)
        : <WorkoutMuscleImage muscle={plan.targetMuscles?.[0] ?? 'Full body'} size={52} decorative />}
    </ScrollView>
    <View style={s.actions}>{(canStart
      ? <WorkoutButton title={actionLabel} primary disabled={busy || !activeReady} onPress={() => begin(plan)} />
      : isFutureDay ? <WorkoutButton title="Switch to today" disabled={busy} onPress={() => switchWorkoutToToday(plan)} /> : null)}
      <WorkoutButton title="Edit" disabled={busy} onPress={() => router.push({ pathname: plan.workoutType === 'running' ? '/screens/WeeklyWorkoutPlanScreen' : '/screens/WorkoutBuilderScreen', params: { id: plan.id } } as Href)} />
      {manage && <WorkoutButton title="Duplicate" disabled={busy} onPress={() => void perform(async () => {
        if (!owner) return;
        await saveWorkoutPlan(owner, { ...plan, id: newId(), excludedDates: [], name: `${plan.name.slice(0, 110)} (copy)` }); await load();
      })} />}
      {trash(plan.name, () => requestDeletePlan(plan))}
    </View></View>;
  };
  const openVideo = (videoId: string) => router.push({ pathname: '/screens/ScheduledWorkoutVideoScreen', params: { videoId } } as Href);
  const videoCard = (video: ScheduledWorkoutVideo) => <View key={video.id} style={raisedCard}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Start ${video.title}`} disabled={busy || editingVideo === video.id}
      onPress={() => openVideo(video.videoId)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <ScheduledWorkoutThumbnail key={video.url} url={video.url} title={video.title} disabled={busy || editingVideo === video.id} />
      <Text style={[s.heading, { flex: 1, fontSize: 16 }]}>{video.title}</Text>
    </TouchableOpacity>
    <Text style={s.muted}>{[video.creator, video.minutes ? `~${video.minutes} min` : ''].filter(Boolean).join(' · ')}</Text>
    {isToday && completedVideoIdsToday.has(video.videoId) && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <Ionicons accessible={false} name="checkmark-circle" size={17} color="#438A55" /><Text style={s.label}>Completed today</Text>
    </View>}
    {editingVideo === video.id ? <>
      <WorkoutWeekdayPicker value={videoDays} onChange={setVideoDays} disabled={busy} />
      <View style={s.actions}><WorkoutButton title="Save days" disabled={busy || !videoDays.length} primary onPress={() => void perform(async () => { if (owner) { await updateScheduledWorkoutVideoDays(owner, video.id, videoDays); if (visible.current) setEditingVideo(null); await load(); } })} /><WorkoutButton title="Cancel" disabled={busy} onPress={() => setEditingVideo(null)} /></View>
    </> : null}
    <View style={s.actions}><WorkoutButton title={isToday && completedVideoIdsToday.has(video.videoId) ? 'Start again' : 'Start'} primary
      disabled={busy || editingVideo === video.id} onPress={() => openVideo(video.videoId)} />
      {editingVideo !== video.id && <WorkoutButton title="Edit" disabled={busy} onPress={() => { setEditingVideo(video.id); setVideoDays([...video.weekdays]); }} />}
      {trash(video.title, () => Alert.alert('Delete this scheduled video?', `Remove “${video.title}” from all scheduled days? The video will still be available in Explore Workouts.`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => void perform(async () => { if (owner) { await removeScheduledWorkoutVideo(owner, video.id); await load(); } }) }]))}
    </View>
  </View>;
  const deleteHistorySession = (item: WorkoutSession) => Alert.alert('Delete this workout record?', `Remove “${item.plan.name}” from workout history? This cannot be undone.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete record', style: 'destructive', onPress: () => void perform(async () => {
      if (!owner) return;
      deletedSessions.current.add(item.id);
      watchHistoryUpdates.current.delete(item.id);
      try { await removeCompletedWorkoutSession(owner, item.id); }
      catch (failure) {
        deletedSessions.current.delete(item.id);
        await load();
        throw failure;
      }
      await load();
    }) },
  ]);
  return <View style={[s.screen, { paddingTop: insets.top }]}>
    <HeaderFrame style={s.header}><BackButton accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }} /><Text style={s.title}>Workout Planner</Text><HomeButton /></HeaderFrame>
    <ScrollView contentContainerStyle={s.content}>
      {SPICE_COACH_ENABLED && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Open Spice Coach" onPress={() => router.push('/screens/SpiceCoachScreen' as Href)} style={[s.card, { minHeight: 78, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', gap: 12, borderColor: '#A65BEE', borderWidth: 1.2, backgroundColor: 'rgba(166,91,238,0.10)' }]}>
        <View style={{ width: 38, height: 38, borderRadius: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(166,91,238,0.20)' }}><Ionicons name="sparkles" size={22} color="#A65BEE" /></View>
        <View style={{ flex: 1 }}><Text style={[s.heading, { fontFamily: Typography.fontFamily, fontSize: Typography.body, fontWeight: '900' }]}>Spice Coach</Text><Text style={s.muted}>Ask about your workouts and progress</Text></View>
        <Ionicons name="chevron-forward" size={19} color="#A65BEE" />
      </TouchableOpacity>}
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <CardButton accessibilityRole="button" accessibilityLabel="Explore Workouts & Packages"
          accessibilityHint="Browse workout videos and packages"
          onPress={() => router.push({ pathname: '/screens/DiscoverWorkoutsScreen', params: { day: String(day) } } as Href)} style={[raisedCard, { flex: 1, minHeight: 112, justifyContent: 'flex-start', paddingHorizontal: 10, paddingVertical: 10, gap: 7 }]}>
          <PlannerEntryGallery kind="explore" />
          <Text style={[s.heading, { fontFamily: Typography.fontFamily, fontSize: 14, lineHeight: 18, fontWeight: '700' }]}>Explore Workouts &amp; Packages</Text>
        </CardButton>
        <CardButton accessibilityRole="button" accessibilityLabel="Auto Create My Workout Plan"
          accessibilityHint="Create a plan from your training goals, schedule and equipment"
          onPress={() => router.push('/screens/WeeklyWorkoutPlanScreen' as Href)} style={[raisedCard, { flex: 1, minHeight: 112, justifyContent: 'flex-start', paddingHorizontal: 10, paddingVertical: 10, gap: 7 }]}>
          <PlannerEntryGallery kind="auto" />
          <Text style={[s.heading, { fontFamily: Typography.fontFamily, fontSize: 14, lineHeight: 18, fontWeight: '700' }]}>Auto Create My Workout Plan</Text>
        </CardButton>
      </View>
      {tab === 'plans' && <TouchableOpacity accessibilityRole="button" onPress={() => router.push({ pathname: '/screens/CreateWorkoutScreen', params: { day: String(day) } } as Href)} style={[s.card, { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: color(Colors.primary) }]}><Ionicons name="add-circle-outline" size={20} color={color(Colors.primary)} /><Text style={[s.heading, { fontFamily: Typography.fontFamily, fontSize: Typography.body, marginBottom: 0 }]}>Create Custom Workout</Text></TouchableOpacity>}
      <View accessibilityRole="tablist" accessibilityLabel="Workout planner views" style={{ flexDirection: 'row', alignSelf: 'stretch', padding: 4, borderRadius: 6, backgroundColor: color(Colors.surface), gap: 4 }}>
        {([{ value: 'plans', label: 'Schedule' }, { value: 'history', label: 'History' }] as const).map(option =>
          <TouchableOpacity key={option.value} accessibilityRole="tab" accessibilityState={{ selected: tab === option.value }}
            onPress={() => setTab(option.value)} style={{ flex: 1, minWidth: 0, minHeight: 44, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', borderRadius: 6, backgroundColor: tab === option.value ? color(Colors.primary) : 'transparent' }}>
            <Text style={[s.label, { textAlign: 'center', color: tab === option.value ? '#FFFFFF' : color(Colors.textSecondary), fontWeight: '700' }]}>{option.label}</Text>
          </TouchableOpacity>)}
      </View>
      {Platform.OS === 'ios' && tab === 'plans' && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Set up Apple Watch"
        onPress={() => setWatchSetupOpen(true)} style={[s.card, { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 }]}>
        <Ionicons name="watch-outline" size={28} color={color(Colors.primary)} />
        <Text style={[s.heading, { flex: 1 }]}>Set up Apple Watch</Text>
        <Ionicons name="chevron-forward" size={20} color={color(Colors.textSecondary)} />
      </TouchableOpacity>}
      {!!error && <><Text accessibilityRole="alert" style={s.error}>{error}</Text><WorkoutButton title="Retry loading" disabled={busy} onPress={() => void perform(load)} /></>}
      {loading ? <ActivityIndicator color={color(Colors.primary)} /> : <>
        {tab === 'plans' && <>
          <WorkoutWeekdayPicker value={[day]} multiple={false} startFromToday onChange={days => setDay(days[0])} />
          <Text style={s.heading}>{FULL_WEEKDAYS[day]}</Text>
          {showCheckIn && <TouchableOpacity accessibilityRole="button" accessibilityLabel={hasCheckIn ? 'Weekly body check-in completed' : 'Complete weekly body check-in before starting workouts'} disabled={busy} onPress={() => router.push('/screens/BodyCheckInScreen' as Href)} style={[s.card, { borderColor: hasCheckIn ? '#438A55' : color(Colors.primary), borderWidth: 1.5 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><Ionicons name={hasCheckIn ? 'checkmark-circle' : 'body-outline'} size={24} color={hasCheckIn ? '#438A55' : color(Colors.primary)} /><View style={{ flex: 1 }}><Text style={s.heading}>Weekly body check-in</Text><Text style={s.muted}>{hasCheckIn ? 'Completed this week' : 'Enter weight and body fat before your workout'}</Text></View><Text style={s.label}>{hasCheckIn ? 'Done' : 'Open'}</Text></View>
          </TouchableOpacity>}
          {scheduledPlans.map(plan => card(plan))}
          {completedTodayPlans.length > 0 && <>
            <View style={{ height: 1, backgroundColor: Colors.border, marginTop: 8 }} />
            <Text style={s.heading}>Completed</Text>
            {completedTodayPlans.map(plan => card(plan, false, true))}
          </>}
          {dayVideos.map(videoCard)}
          {orphan && <View style={s.card}><Text style={s.heading}>{orphan.plan.name}</Text><Text style={s.muted}>In progress</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} nestedScrollEnabled contentContainerStyle={{ flexDirection: 'row', gap: 6 }} accessibilityLabel={`${orphan.plan.name} exercise thumbnails`}>{orphan.plan.exercises.map(exercise => <WorkoutMuscleImage key={exercise.id} exercise={exercise} muscle={exercise.muscle || 'Full body'} size={52} decorative />)}</ScrollView><View style={s.actions}><WorkoutButton title="Resume workout" primary disabled={busy} onPress={() => void openSession(orphan.id)} />{trash(orphan.plan.name, () => Alert.alert('Discard this workout?', `Delete the unfinished “${orphan.plan.name}” session and its logged progress?`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Discard', style: 'destructive', onPress: () => void perform(async () => { if (owner) { await discardActiveWorkout(owner, orphan.id); await load(); } }) }]))}</View></View>}
          {!videosReady && <ActivityIndicator accessibilityLabel="Updating scheduled workout videos" color={color(Colors.primary)} />}
          {videosReady && !dayPlans.length && !dayVideos.length && !orphan && <Text style={s.muted}>No workout scheduled for {WEEKDAYS[day]}. Create a plan or add a video from Explore Workouts.</Text>}
          {!!upcomingCycles.length && <>
            <Text style={s.heading}>Upcoming alternating workouts</Text>
            {upcomingCycles.map(({ plan, nextDate }) => <View key={`upcoming:${plan.id}`} style={raisedCard}>
              <Text style={s.heading}>{plan.name}</Text>
              <Text style={s.muted}>Next: {new Date(`${nextDate}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</Text>
              <View style={s.actions}>
                <WorkoutButton title="Edit" disabled={busy} onPress={() => router.push({ pathname: '/screens/WorkoutBuilderScreen', params: { id: plan.id } } as Href)} />
                <WorkoutButton title="Copy for today" disabled={busy} onPress={() => switchWorkoutToToday(plan)} />
                {trash(plan.name, () => requestDeleteUpcomingCycle(plan))}
              </View>
            </View>)}
          </>}
        </>}
        {tab === 'history' && <><Text style={s.heading}>Workout history</Text>{historyLoading && <ActivityIndicator accessibilityLabel="Updating workout history" color={color(Colors.primary)} />}<WorkoutHistoryCalendar history={history} incomplete={incompleteHistory} videoCompletions={videoCompletions} busy={busy} onDelete={deleteHistorySession} /></>}
      </>}
    </ScrollView>
    <AppleWatchSetupGuide visible={watchSetupOpen} onClose={() => setWatchSetupOpen(false)} />
    <PaywallModal visible={guidedPaywall !== null} limitCheck={guidedPaywall}
      contextMessage="Your four free guided workouts are complete. Upgrade to Pro to start another. Imported video workouts stay unlimited."
      onClose={() => setGuidedPaywall(null)} onUpgrade={() => setGuidedPaywall(null)} />
  </View>;
}

