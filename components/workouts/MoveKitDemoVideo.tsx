import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Image, StyleSheet, Text, TouchableOpacity, View, type ImageSourcePropType } from 'react-native';
import { Video, ResizeMode, type AVPlaybackSource } from 'expo-av';
import { useIsFocused } from '@react-navigation/native';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { Colors } from '@/src/theme';
import { Typography } from '@/src/theme/typography';

/** One muted demonstration. Playback never changes workout completion or set data. */
export function MoveKitDemoVideo({ source, poster, title, backgroundColor = '#FFFFFF', height = 280, fill = false, active = true }: {
  source: AVPlaybackSource; poster?: ImageSourcePropType; title: string; backgroundColor?: string; height?: number; fill?: boolean; active?: boolean;
}) {
  const s = useThemedStyles(styles); const color = useAppThemeColor();
  const focused = useIsFocused();
  const video = useRef<Video>(null);
  const [appState, setAppState] = useState(AppState.currentState);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const nativePlayer = video.current;
    return () => { void nativePlayer?.unloadAsync().catch(() => {}); };
  }, [source, attempt]);
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => {
      setAppState(state);
      if (state !== 'active') void video.current?.pauseAsync().catch(() => {});
    });
    return () => listener.remove();
  }, []);
  useEffect(() => {
    if (!active || !focused) void video.current?.pauseAsync().catch(() => {});
  }, [active, focused]);
  const retry = () => { setFailed(false); setLoading(true); setAttempt(value => value + 1); };
  return <View style={[s.container, { backgroundColor }, fill && s.fill]}>
    <View style={[s.frame, { backgroundColor }, fill ? s.fill : { height }]}>
      {!failed ? <Video key={attempt} ref={video} source={source} style={[StyleSheet.absoluteFill, { backgroundColor }]}
        resizeMode={ResizeMode.CONTAIN} isMuted volume={0} isLooping useNativeControls={false}
        usePoster={!!poster} posterSource={poster} posterStyle={{ resizeMode: 'contain', backgroundColor }}
        shouldPlay={active && focused && appState === 'active'}
        accessibilityLabel={`${title}. Muted looping MoveKit demonstration.`}
        onLoadStart={() => setLoading(true)} onLoad={() => setLoading(false)}
        onReadyForDisplay={() => setLoading(false)}
        onError={() => { setLoading(false); setFailed(true); }} />
        : poster ? <Image source={poster} style={[StyleSheet.absoluteFill, { backgroundColor }]} resizeMode="contain" accessible={false} /> : null}
      {loading && !failed && <View pointerEvents="none" style={s.loading}><ActivityIndicator color={color(Colors.primary)} accessibilityLabel="Loading demonstration" /></View>}
    </View>
    {failed && <View style={[s.recovery, fill && s.fillRecovery]}>
      <Text accessibilityRole="alert" style={s.error}>Video could not play.</Text>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Retry exercise demonstration" onPress={retry} style={s.action}>
        <Text style={s.actionText}>Retry</Text>
      </TouchableOpacity>
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: 5, width: '100%' },
  fill: { flex: 1 },
  frame: { width: '100%', backgroundColor: '#FFFFFF', overflow: 'hidden' },
  loading: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.12)' },
  error: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 14, lineHeight: 21 },
  recovery: { alignItems: 'center', padding: 8, backgroundColor: Colors.surface },
  fillRecovery: { position: 'absolute', alignSelf: 'center', top: '40%', borderRadius: 12 },
  action: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, minHeight: 44, paddingHorizontal: 4 },
  actionText: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 13, fontWeight: '600' },
});
