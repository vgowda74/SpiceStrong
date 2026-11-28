import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Image, StyleSheet, Text, TouchableOpacity, View, type ImageSourcePropType } from 'react-native';
import { Video, ResizeMode, type AVPlaybackStatus } from 'expo-av';
import { useIsFocused } from '@react-navigation/native';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { Colors } from '@/src/theme';
import { Typography } from '@/src/theme/typography';
import { useMoveKitVideoSource } from '@/hooks/useMoveKitVideoSource';
import { MOVEKIT_VIDEO_BACKGROUND } from '@/src/workouts/moveKitMedia';

/** One muted demonstration. Playback never changes workout completion or set data. */
export function MoveKitDemoVideo({ slug, poster, title, backgroundColor = MOVEKIT_VIDEO_BACKGROUND, height = 280, fill = false, active = true, paused = false, requiresPlayback = false, guestPreview = false, onReadyChange }: {
  slug: string; poster?: ImageSourcePropType; title: string; backgroundColor?: string; height?: number; fill?: boolean; active?: boolean; paused?: boolean; requiresPlayback?: boolean;
  onReadyChange?: (ready: boolean) => void;
  guestPreview?: boolean;
}) {
  const s = useThemedStyles(styles); const color = useAppThemeColor();
  const focused = useIsFocused();
  const video = useRef<Video>(null);
  const [appState, setAppState] = useState(AppState.currentState);
  const [nativeState, setNativeState] = useState({ cycleId: 0, loading: true, failed: false });
  const [attempt, setAttempt] = useState(0);
  const readyCallback = useRef(onReadyChange); readyCallback.current = onReadyChange;
  const reportedReady = useRef<boolean | null>(null);
  const reportReady = useCallback((ready: boolean) => {
    if (reportedReady.current === ready) return;
    reportedReady.current = ready;
    readyCallback.current?.(ready);
  }, []);
  const mounted = useRef(true);
  const visible = active && focused && appState === 'active';
  const canPlay = visible && !paused;
  // Pausing retains the same source, cache pin and native player position.
  const { source, loading: downloading, error, retry: retryDownload } = useMoveKitVideoSource(slug, visible, guestPreview);
  const cycleKey = JSON.stringify([slug, attempt, source]);
  const latestCycle = useRef<{ key: string; id: number; displayable: boolean; status: AVPlaybackStatus | null; failed: boolean }>({
    key: cycleKey, id: 0, displayable: false, status: null, failed: false,
  });
  if (latestCycle.current.key !== cycleKey) latestCycle.current = {
    key: cycleKey, id: latestCycle.current.id + 1, displayable: false, status: null, failed: false,
  };
  const cycle = latestCycle.current;
  const failed = nativeState.cycleId === cycle.id && nativeState.failed;
  const nativeLoading = nativeState.cycleId !== cycle.id || nativeState.loading;
  const unavailable = failed || !!error;
  const playbackAllowed = useRef(canPlay && !unavailable); playbackAllowed.current = canPlay && !unavailable;
  const isCurrentCycle = () => mounted.current && latestCycle.current === cycle;
  const updateNativeState = (loading: boolean, hasFailed = false) => {
    if (!isCurrentCycle()) return;
    setNativeState(previous => previous.cycleId === cycle.id && previous.loading === loading && previous.failed === hasFailed
      ? previous : { cycleId: cycle.id, loading, failed: hasFailed });
  };
  const reportPlaybackReady = () => {
    if (!isCurrentCycle()) return;
    const status = cycle.status;
    reportReady(playbackAllowed.current && AppState.currentState === 'active' && cycle.displayable && !cycle.failed
      && !!status?.isLoaded && status.shouldPlay && status.isPlaying && !status.isBuffering);
  };
  const handlePlaybackStatus = (status: AVPlaybackStatus) => {
    if (!isCurrentCycle() || cycle.failed) return;
    cycle.status = status;
    if (!status.isLoaded) {
      if (status.error) cycle.failed = true;
      updateNativeState(!status.error, !!status.error);
    } else updateNativeState(!cycle.displayable || status.isBuffering);
    reportPlaybackReady();
  };
  useEffect(() => {
    const nativePlayer = video.current;
    reportReady(false);
    return () => { reportReady(false); void nativePlayer?.unloadAsync().catch(() => {}); };
  }, [cycle, reportReady]);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; reportReady(false); };
  }, [reportReady]);
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => {
      setAppState(state);
      if (state !== 'active') {
        playbackAllowed.current = false; reportReady(false);
        void video.current?.pauseAsync().catch(() => {});
      }
    });
    return () => listener.remove();
  }, [reportReady]);
  useEffect(() => {
    if (!canPlay) {
      cycle.status = null; reportReady(false);
      void video.current?.pauseAsync().catch(() => {});
    }
    // Resume readiness comes from fresh playback status, not another first-frame event.
  }, [canPlay, cycle, reportReady]);
  const retry = () => { reportReady(false); retryDownload(); setAttempt(value => value + 1); };
  const loading = downloading || (!!source && nativeLoading);
  useEffect(() => { if (unavailable) reportReady(false); }, [unavailable, reportReady]);
  return <View style={[s.container, { backgroundColor }, fill && s.fill]}>
    <View style={[s.frame, { backgroundColor }, fill ? s.fill : { height }]}>
      {source && !unavailable ? <Video key={`${slug}:${cycle.id}`} ref={video} source={source} style={[StyleSheet.absoluteFill, { backgroundColor }]}
        resizeMode={ResizeMode.CONTAIN} isMuted volume={0} isLooping useNativeControls={false}
        usePoster={!!poster} posterSource={poster} posterStyle={{ resizeMode: 'contain', backgroundColor }}
        shouldPlay={canPlay}
        progressUpdateIntervalMillis={250}
        accessibilityLabel={`${title}. Muted looping MoveKit demonstration.`}
        onLoadStart={() => {
          if (!isCurrentCycle() || cycle.failed) return;
          cycle.displayable = false; cycle.status = null;
          updateNativeState(true); reportReady(false);
        }}
        onLoad={handlePlaybackStatus}
        onPlaybackStatusUpdate={handlePlaybackStatus}
        onReadyForDisplay={event => {
          if (!isCurrentCycle() || cycle.failed) return;
          cycle.displayable = true;
          if (event.status) handlePlaybackStatus(event.status);
          else {
            updateNativeState(!!cycle.status?.isLoaded && cycle.status.isBuffering);
            reportPlaybackReady();
          }
        }}
        onError={() => {
          if (!isCurrentCycle()) return;
          cycle.failed = true; cycle.status = null;
          reportReady(false); updateNativeState(false, true);
        }} />
        : poster ? <Image source={poster} style={[StyleSheet.absoluteFill, { backgroundColor }]} resizeMode="contain" accessible={false} /> : null}
      {loading && !unavailable && <View pointerEvents="none" style={s.loading}><ActivityIndicator color={color(Colors.primary)} accessibilityLabel="Loading demonstration" /></View>}
    </View>
    {unavailable && <View style={[s.recovery, fill && s.fillRecovery]}>
      <Text accessibilityRole="alert" style={s.error}>{requiresPlayback ? 'Video unavailable. Retry to continue this timed movement.'
        : 'Video unavailable. You can continue using the exercise preview.'}</Text>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Retry exercise demonstration" onPress={retry} style={s.action}>
        <Text style={s.actionText}>Retry</Text>
      </TouchableOpacity>
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: 5, width: '100%' },
  fill: { flex: 1 },
  frame: { width: '100%', overflow: 'hidden' },
  loading: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.12)' },
  error: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 14, lineHeight: 21 },
  recovery: { alignItems: 'center', padding: 8, backgroundColor: Colors.surface },
  fillRecovery: { position: 'absolute', alignSelf: 'center', top: '40%', borderRadius: 12 },
  action: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, minHeight: 44, paddingHorizontal: 4 },
  actionText: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 13, fontWeight: '600' },
});
