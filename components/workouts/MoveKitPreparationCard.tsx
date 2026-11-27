import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';
import type { MoveKitPreparationProgress } from '@/services/moveKitVideoService';
import type { WorkoutExercise } from '@/src/workouts/types';
import { useMoveKitOfflineLibrary, useMoveKitWorkoutPreparation } from '@/hooks/useMoveKitVideoSource';
import { MOVEKIT_LIBRARY_VIDEO_COUNT } from '@/services/moveKitVideoService';

export interface MoveKitPreparationCardProps {
  progress: MoveKitPreparationProgress | null;
  onPrepare?: () => void;
  onRetry?: () => void;
  onCancel?: () => void;
}

/** Keep byte-progress state inside the card so workout lists do not redraw per transfer event. */
export function MoveKitWorkoutPreparation({ exercises, active, autoStart = true }: {
  exercises: readonly WorkoutExercise[]; active: boolean; autoStart?: boolean;
}) {
  const preparation = useMoveKitWorkoutPreparation(exercises, active, autoStart);
  // Offer preparation while creating a workout; keep an already-saved editor quiet.
  if (!autoStart && !preparation.progress) return null;
  return <MoveKitPreparationCard progress={preparation.progress} onPrepare={preparation.start}
    onRetry={preparation.retry} onCancel={preparation.cancel} />;
}

/** Library progress lives here so transfer callbacks never redraw the Planner. */
export function MoveKitOfflineLibraryCard({ active }: { active: boolean }) {
  const { progress, running, start, cancel } = useMoveKitOfflineLibrary(active);
  const light = useAppTheme().theme === 'performance';
  const colors = { background: light ? '#EDF4FF' : '#1B2838', text: light ? '#172334' : '#F8F1E8',
    muted: light ? '#46566B' : '#D3C6B9', accent: light ? '#1758A6' : '#B3D3FF', track: light ? '#CCDDF4' : '#3C5676' };
  const checking = progress?.status === 'checking';
  const ready = progress?.status === 'ready';
  const completed = progress?.completed ?? 0;
  const total = progress?.total ?? MOVEKIT_LIBRARY_VIDEO_COUNT;
  const fraction = total ? Math.min(1, completed / total) : 0;
  const size = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
  const phase = progress?.phase === 'checking' ? 'Checking saved videos…'
    : progress?.phase === 'account' ? 'Checking your account…'
      : progress?.phase === 'downloading' ? 'Downloading…' : 'Connecting…';
  if (ready && !running && progress.completed === MOVEKIT_LIBRARY_VIDEO_COUNT
    && progress.total === MOVEKIT_LIBRARY_VIDEO_COUNT && !progress.error) return null;
  return <View style={[styles.card, { backgroundColor: colors.background, borderColor: colors.track }]}>
    <View style={styles.row}>
      {running || checking ? <ActivityIndicator color={colors.accent} />
        : <Ionicons name={ready ? 'checkmark-circle-outline' : 'cloud-download-outline'} size={26} color={colors.accent} />}
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{ready ? 'All workout videos saved offline' : 'Workout videos offline · Optional'}</Text>
    </View>
    <Text style={[styles.body, { color: colors.muted }]}>Download all {MOVEKIT_LIBRARY_VIDEO_COUNT} workout videos to this phone for offline playback. About 2 GB of storage; Wi-Fi recommended.</Text>
    {progress && <Text accessibilityLiveRegion="polite" style={[styles.body, { color: colors.text }]}>{completed} of {total} saved offline · {size(progress.storedBytes)} saved</Text>}
    {(running || ready || completed > 0) && <View accessible accessibilityRole="progressbar"
      accessibilityLabel="Full workout library saved offline" accessibilityValue={{ min: 0, max: total, now: completed }}
      style={[styles.track, { backgroundColor: colors.track }]}>
      <View style={[styles.fill, { backgroundColor: colors.accent, width: `${fraction * 100}%` }]} />
    </View>}
    {(running || checking) && <Text style={[styles.body, { color: colors.muted }]}>{phase}{progress?.transferredBytes ? ` · ${size(progress.transferredBytes)} downloaded this time` : ''}</Text>}
    {running && progress?.currentName && <Text numberOfLines={2} style={[styles.body, { color: colors.muted }]}>{progress.currentName}</Text>}
    {!!progress?.error && <Text accessibilityRole="alert" style={[styles.body, { color: colors.muted }]}>{progress.error}</Text>}
    {progress?.status === 'cancelled' && <Text style={[styles.body, { color: colors.muted }]}>Download paused. Completed videos are kept; resume when you are ready.</Text>}
    <Text style={[styles.body, { color: colors.muted }]}>{ready
      ? 'Saved offline videos are kept separately from the temporary cache for this account.'
      : `You can start workouts without downloading the library. Videos load as needed in a temporary cache (up to 150 MB${progress?.cachedBytes ? `; ${size(progress.cachedBytes)} currently cached` : ''}).`}</Text>
    {!ready && <Text style={[styles.body, { color: colors.muted }]}>Keep this screen open while downloading. Auto-lock is prevented; leaving the screen, locking the phone, or switching apps can pause the download.</Text>}
    <View style={styles.actions}>
      {running ? <TouchableOpacity accessibilityRole="button" onPress={cancel} style={styles.button}>
        <Text style={[styles.action, { color: colors.accent }]}>Pause download</Text>
      </TouchableOpacity> : !ready ? <TouchableOpacity accessibilityRole="button" onPress={start} disabled={!active || checking}
        accessibilityState={{ disabled: !active || checking }} style={[styles.button, (!active || checking) && { opacity: 0.5 }]}>
        <Text style={[styles.action, { color: colors.accent }]}>{checking ? 'Checking offline library…' : completed > 0 || progress?.status === 'error' || progress?.status === 'cancelled'
          ? 'Resume full-library download' : `Download all ${MOVEKIT_LIBRARY_VIDEO_COUNT} videos`}</Text>
      </TouchableOpacity> : null}
    </View>
  </View>;
}

/** A failed video never removes the workout's posters, sets, or saved plan. */
export function MoveKitPreparationCard({ progress, onPrepare, onRetry, onCancel }: MoveKitPreparationCardProps) {
  const light = useAppTheme().theme === 'performance';
  const colors = { background: light ? '#EDF4FF' : '#1B2838', text: light ? '#172334' : '#F8F1E8',
    muted: light ? '#46566B' : '#D3C6B9', accent: light ? '#1758A6' : '#B3D3FF', track: light ? '#CCDDF4' : '#3C5676' };
  const preparing = progress?.status === 'preparing';
  const ready = progress?.status === 'ready';
  const count = progress && progress.total ? `${progress.completed} of ${progress.total} videos ready` : 'No exercise clips to download';
  const phaseLabel = progress?.phase === 'account' ? 'Checking your account…'
    : progress?.phase === 'checking' ? 'Verifying downloaded videos…'
      : progress?.phase === 'downloading' ? 'Downloading videos…' : 'Connecting to video storage…';
  const transferStatus = progress && progress.downloadedBytes > 0
    ? `${(progress.downloadedBytes / (1024 * 1024)).toFixed(1)} MB downloaded · ${phaseLabel}` : phaseLabel;
  const fraction = progress?.total ? Math.min(1, progress.completed / progress.total) : ready ? 1 : 0;
  const title = ready ? progress.total ? 'Workout videos ready' : 'No video downloads needed' : preparing ? 'Preparing your workout videos' : progress?.status === 'cancelled'
    ? 'Video preparation paused' : progress?.status === 'error' ? 'Some videos are not ready' : 'Prepare workout videos';
  if (ready && progress.completed === progress.total && progress.failed === 0
    && progress.unmatched === 0 && !progress.error) return null;
  return <View style={[styles.card, { backgroundColor: colors.background, borderColor: colors.track }]}>
    <View style={styles.row}>
      {preparing ? <ActivityIndicator color={colors.accent} /> : <Ionicons name={ready ? 'checkmark-circle-outline' : 'cloud-download-outline'} size={26} color={colors.accent} />}
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{title}</Text>
    </View>
    {progress && <Text accessibilityLiveRegion="polite" style={[styles.body, { color: colors.muted }]}>{count}</Text>}
    {progress && progress.total > 0 && <View accessible accessibilityRole="progressbar"
      accessibilityLabel="Workout video preparation" accessibilityValue={{ min: 0, max: progress.total, now: progress.completed }}
      style={[styles.track, { backgroundColor: colors.track }]}>
      <View style={[styles.fill, { backgroundColor: colors.accent, width: `${fraction * 100}%` }]} />
    </View>}
    {preparing && progress?.currentName && <Text numberOfLines={2} style={[styles.body, { color: colors.muted }]}>{progress.currentName}</Text>}
    {preparing && <Text style={[styles.body, { color: colors.muted }]}>{transferStatus}</Text>}
    {!!progress?.error && <Text style={[styles.body, { color: colors.muted }]}>{progress.error}</Text>}
    {!ready && !preparing && <Text style={[styles.body, { color: colors.muted }]}>Your workout and posters remain available. Uncached videos need an internet connection.</Text>}
    {ready && progress.total > 0 && <Text style={[styles.body, { color: colors.muted }]}>These clips are cached on this phone. The system may clear cached files when storage is low.</Text>}
    {!progress && <Text style={[styles.body, { color: colors.muted }]}>Download all clips ahead of time, or start your workout to load videos as you go.</Text>}
    <View style={styles.actions}>
      {preparing && onCancel ? <TouchableOpacity accessibilityRole="button" onPress={onCancel} style={styles.button}>
        <Text style={[styles.action, { color: colors.accent }]}>Cancel downloads</Text>
      </TouchableOpacity> : !ready && (onRetry || onPrepare) ? <TouchableOpacity accessibilityRole="button" onPress={progress ? onRetry ?? onPrepare : onPrepare ?? onRetry} style={styles.button}>
        <Text style={[styles.action, { color: colors.accent }]}>{progress ? 'Retry videos' : 'Download workout videos'}</Text>
      </TouchableOpacity> : null}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  card: { padding: 16, gap: 10, borderWidth: 1, borderRadius: 18 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  title: { flex: 1, fontFamily: Typography.fontFamily, fontSize: 16, lineHeight: 22, fontWeight: '700' },
  body: { fontFamily: Typography.fontFamily, fontSize: 13, lineHeight: 19 },
  track: { height: 7, borderRadius: 4, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end' },
  button: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  action: { fontFamily: Typography.fontFamily, fontWeight: '700', fontSize: 14 },
});
