import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useIsFocused, useNavigation, usePreventRemove } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { BrandLockup } from '@/components/BrandName';
import { WorkoutButton } from '@/components/workouts/WorkoutUi';
import { WorkoutHeartRateSummary } from '@/components/workouts/WorkoutHeartRateSummary';
import SessionKeepAwake from '@/components/SessionKeepAwake';
import { useVideoWatchTracking } from '@/hooks/useVideoWatchTracking';
import { getExploreWorkoutVideo, type ExploreWorkoutVideo } from '@/services/workoutDiscoveryService';
import { WorkoutVideoReference } from '@/components/workouts/WorkoutVideoReference';
import { useAuth } from '@/src/auth/AuthProvider';
import { Colors } from '@/src/theme';
import { Typography } from '@/src/theme/typography';
import { useAppTheme, useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { localDay } from '@/src/workouts/domain';
import type { WorkoutVideoCompletion } from '@/src/workouts/calendar';
import { meditationMinutes } from '@/src/workouts/meditation';
import { completeWorkoutVideo, getWorkoutVideoCompletions } from '@/services/workoutVideoCompletionService';

export default function ScheduledWorkoutVideoScreen() {
  const { videoId } = useLocalSearchParams<{ videoId?: string | string[] }>();
  const owner = useAuth().session?.user.id;
  const selectedId = typeof videoId === 'string' ? videoId : undefined;
  return <ScheduledVideoContent key={`${owner ?? 'signed-out'}:${selectedId ?? ''}`} owner={owner} videoId={selectedId} />;
}

function ScheduledVideoContent({ owner, videoId }: { owner: string | undefined; videoId: string | undefined }) {
  const router = useRouter(); const navigation = useNavigation(); const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const [appState, setAppState] = useState(AppState.currentState);
  const { theme } = useAppTheme();
  const s = useThemedStyles(styles); const color = useAppThemeColor();
  const [video, setVideo] = useState<ExploreWorkoutVideo | null>(null);
  const [loadingVideo, setLoadingVideo] = useState(true);
  const [videoAttempt, setVideoAttempt] = useState(0);
  const [videoError, setVideoError] = useState('');
  const [completion, setCompletion] = useState<WorkoutVideoCompletion | null>(null);
  const [checking, setChecking] = useState(true); const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [today, setToday] = useState(() => localDay(new Date().toISOString()));
  const isMeditation = video?.category === 'meditation';
  const tracking = useVideoWatchTracking(owner, video?.id, completion, setCompletion, !!video && !isMeditation);
  // This is session elapsed time, independent of player events or Watch data.
  // A route remount (including changing account/video) starts a fresh session.
  const [openedAt] = useState(Date.now);
  const [timerNow, setTimerNow] = useState(openedAt);
  const finishedAt = useRef<number | null>(null);
  const alive = useRef(true); const saveLock = useRef(false); const allowLeave = useRef(false);
  const completedToday = completion?.completedDate === today;
  const elapsedSeconds = Math.max(0, Math.floor(((finishedAt.current ?? timerNow) - openedAt) / 1000));
  useEffect(() => {
    if (!isMeditation || completedToday || !focused || appState !== 'active') return;
    // Read the clock on resume, rather than counting timer callbacks. Screen
    // lock, video pauses and opening the original video do not pause the session.
    const tick = () => setTimerNow(Date.now());
    tick(); const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [isMeditation, completedToday, focused, appState]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    let current = true;
    setLoadingVideo(true); setVideoError(''); setVideo(null);
    if (!owner || !videoId) { setLoadingVideo(false); return; }
    void getExploreWorkoutVideo(owner, videoId).then(value => { if (current) { setChecking(true); setVideo(value); } })
      .catch(() => { if (current) setVideoError('Could not load this workout video. Please try again.'); })
      .finally(() => { if (current) setLoadingVideo(false); });
    return () => { current = false; };
  }, [owner, videoId, videoAttempt]);
  usePreventRemove(saving || tracking.busy, ({ data }) => {
    if (allowLeave.current) navigation.dispatch(data.action);
    else Alert.alert('Saving workout', 'Please wait until this workout action finishes.');
  });
  useEffect(() => {
    const updateDate = () => setToday(localDay(new Date().toISOString()));
    const listener = AppState.addEventListener('change', state => { setAppState(state); if (state === 'active') updateDate(); });
    const timer = setInterval(updateDate, 60_000);
    return () => { listener.remove(); clearInterval(timer); };
  }, []);
  useEffect(() => {
    let current = true;
    setChecking(true);
    if (!owner || !video) { setChecking(false); return; }
    void getWorkoutVideoCompletions(owner).then(items => {
      if (current) setCompletion(items.find(item => item.videoId === video.id && item.completedDate === today) ?? null);
    }).catch(() => {
      if (current) setError('Could not check your saved completion. You can still tap Completed to save it.');
    }).finally(() => { if (current) setChecking(false); });
    return () => { current = false; };
  }, [owner, video?.id, today]);
  const back = () => {
    if (saveLock.current || tracking.busy) return;
    if (router.canGoBack()) router.back();
    else router.replace('/screens/WorkoutPlannerScreen' as Href);
  };
  const openExternal = async (url: string) => {
    try { await Linking.openURL(url); }
    catch { if (alive.current) setError('Could not open this link. Please try again.'); }
  };
  const markCompleted = async () => {
    if (!owner || !video || saveLock.current || tracking.busy || completedToday) return;
    // Preserve the first tap time on save failure: retries must not add minutes.
    if (isMeditation && finishedAt.current === null) finishedAt.current = Math.max(openedAt, Date.now());
    saveLock.current = true; setSaving(true); setError('');
    try {
      // Playback and opening the page never write a completion. This explicit
      // action records the actual local day, independently of calendar browsing.
      const run = isMeditation ? null : await tracking.stop();
      const saved = await completeWorkoutVideo(owner, video.id, isMeditation
        ? { meditationTiming: { startedAt: new Date(openedAt).toISOString(), completedAt: new Date(finishedAt.current!).toISOString() } }
        : run ? { trackingSessionId: run.id } : {});
      if (!alive.current) return;
      setCompletion(saved);
      setToday(saved.completedDate);
      allowLeave.current = true;
      if (router.canGoBack()) router.back();
      else router.replace('/screens/WorkoutPlannerScreen' as Href);
    } catch (failure) {
      if (alive.current) setError(failure instanceof Error ? failure.message : 'Could not save completion. Please try again.');
    } finally {
      saveLock.current = false;
      if (alive.current) setSaving(false);
    }
  };
  return <View style={[s.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
    {owner && video && focused && appState === 'active'
      && (isMeditation ? !completedToday && finishedAt.current === null : tracking.run?.status === 'active' && tracking.run.videoId === video.id)
      && <SessionKeepAwake scope="workout-video" />}
    <View style={s.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to workout planner" disabled={saving || tracking.busy} onPress={back}
        style={[s.back, (saving || tracking.busy) && s.disabled]}><Ionicons name="arrow-back" size={26} color={color(Colors.text)} /></TouchableOpacity>
      <View style={s.brand}><BrandLockup fontSize={15} logoSize={25} theme={theme} circularLogo /></View>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={completedToday ? 'Already completed today' : 'Mark this session completed'}
        accessibilityState={{ disabled: !owner || !video || checking || saving || tracking.busy || completedToday, busy: saving }}
        disabled={!owner || !video || checking || saving || tracking.busy || completedToday} onPress={() => { void markCompleted(); }}
        style={[s.done, (!owner || !video || checking || saving || tracking.busy || completedToday) && s.disabled]}>
        <Text style={s.doneText}>{saving ? 'Saving…' : 'Completed'}</Text>
      </TouchableOpacity>
    </View>
    {loadingVideo ? <View style={s.message}><ActivityIndicator color={color(Colors.primary)} /><Text style={s.muted}>Loading workout…</Text></View>
      : videoError ? <View style={s.message}><Text accessibilityRole="alert" style={s.error}>{videoError}</Text><WorkoutButton title="Try again" onPress={() => setVideoAttempt(value => value + 1)} /></View>
      : !owner || !video ? <View style={s.message}>
      <Text style={s.title}>{!owner ? 'Sign in to open your workout' : 'This video was not found'}</Text>
      <WorkoutButton title="Back to workouts" onPress={back} />
    </View> : <ScrollView contentContainerStyle={s.content}>
      <View style={s.details}>
        <Text style={s.title}>{video.title}</Text>
        <Text style={s.muted}>{video.libraryId ? video.platform : `${video.creator} · ${video.platform}`}</Text>
        <Text style={s.muted}>{completedToday ? 'Completed today. You can replay this session.' : 'Tap Completed after you finish to record today’s session.'}</Text>
        {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      </View>
      <View style={s.details}><WorkoutVideoReference url={video.url} title={video.title}
        autoOpen={video.platform === 'YouTube'} disabled={!focused}
        completionAction={{ onPress: () => { void markCompleted(); }, disabled: checking || saving || tracking.busy || completedToday,
          saving: saving || tracking.busy, completed: completedToday, error }} /></View>
      <View style={s.details}>
        {isMeditation ? <View style={s.watchCard}>
          <View style={s.watchHeading}>
            <Ionicons name={completedToday ? 'checkmark-circle-outline' : 'time-outline'} size={24} color={color(Colors.primary)} />
            <Text style={[s.title, { flex: 1 }]}>{completedToday ? 'Meditation completed' : 'Meditation time'}</Text>
            <Text style={s.elapsed}>{completedToday
              ? completion?.durationSeconds === undefined ? '—' : `${meditationMinutes(completion.durationSeconds)} min`
              : `${Math.floor(elapsedSeconds / 60)}:${String(elapsedSeconds % 60).padStart(2, '0')}`}</Text>
          </View>
          <Text style={s.muted}>{completedToday
            ? completion?.durationSeconds === undefined ? 'Time wasn’t recorded for this earlier session.' : 'Saved to your workout history.'
            : saving ? 'Saving your meditation time…' : finishedAt.current !== null ? 'Timer stopped. Tap Completed to retry saving.' : 'From opening this session until you tap Completed.'}</Text>
        </View> : <View style={s.watchCard}>
          <View style={s.watchHeading}>
            <Ionicons name="watch-outline" size={24} color={color(Colors.primary)} />
            <Text style={[s.title, { flex: 1 }]}>Apple Watch</Text>
            {tracking.run && <Text style={s.elapsed}>{tracking.elapsed}</Text>}
            {tracking.run?.status === 'active' && <View style={s.heartRate}
              accessibilityLabel={tracking.heartRate === null ? 'Heart rate unavailable' : `${tracking.heartRate} beats per minute`}>
              <Ionicons name="heart" size={26} color="#EF4565" /><Text style={s.heartNumber}>{tracking.heartRate ?? '—'}</Text>
            </View>}
          </View>
          <Text style={s.muted}>{tracking.run?.status === 'active'
            ? 'Track this session on your Watch while the video plays on your phone.'
            : 'Record heart rate and calories for this video with your paired Watch.'}</Text>
          <WorkoutButton title={tracking.busy ? 'Please wait…' : tracking.run?.status === 'active' ? 'End tracking' : 'Start Watch tracking'}
            disabled={saving || tracking.busy} onPress={() => {
              if (tracking.run?.status === 'active') void tracking.stop().catch(() => {});
              else void tracking.start();
            }} />
          {!!tracking.notice && <Text accessibilityLiveRegion="polite" style={s.muted}>{tracking.notice}</Text>}
          {tracking.run?.healthMetrics && <WorkoutHeartRateSummary metrics={tracking.run.healthMetrics} />}
        </View>}
        {video.practiceNote && <Text style={s.muted}>{video.practiceNote}</Text>}
        {video.sourceUrl && <WorkoutButton title="Creator guidance" onPress={() => { void openExternal(video.sourceUrl!); }} />}
      </View>
    </ScrollView>}
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  header: { minHeight: 62, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 8,
    borderBottomWidth: 1, borderBottomColor: Colors.border },
  back: { width: 40, height: 46, justifyContent: 'center' },
  brand: { flex: 1, minWidth: 0, alignItems: 'center' },
  done: { minWidth: 94, minHeight: 44, paddingHorizontal: 8, justifyContent: 'center', alignItems: 'center',
    borderRadius: 12, backgroundColor: Colors.primary },
  doneText: { fontFamily: Typography.fontFamily, fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  disabled: { opacity: 0.5 }, content: { flexGrow: 1, paddingBottom: 14 },
  details: { padding: 14, gap: 10 }, title: { fontFamily: Typography.fontFamily, fontSize: 18, fontWeight: '700', color: Colors.text },
  muted: { fontFamily: Typography.fontFamily, fontSize: 13, lineHeight: 19, color: Colors.textSecondary },
  error: { fontFamily: Typography.fontFamily, fontSize: 13, lineHeight: 19, color: Colors.primaryLight },
  watchCard: { borderRadius: 16, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface, padding: 14, gap: 10 },
  watchHeading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  elapsed: { fontFamily: Typography.fontFamily, fontSize: 17, fontWeight: '700', color: Colors.text, fontVariant: ['tabular-nums'] },
  heartRate: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  heartNumber: { fontFamily: Typography.fontFamily, fontSize: 25, fontWeight: '800', color: Colors.text, fontVariant: ['tabular-nums'] },
  message: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20, gap: 12 },
});
