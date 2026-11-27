import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Image, StyleSheet, Text, TouchableOpacity, View, type ImageSourcePropType } from 'react-native';
import { Video, ResizeMode, type AVPlaybackSource } from 'expo-av';
import { useIsFocused } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { Colors } from '@/src/theme';
import { Typography } from '@/src/theme/typography';

/** One muted demonstration. Playback never changes workout completion or set data. */
export function MoveKitDemoVideo({ source, poster, title, height = 280, active = true }: {
  source: AVPlaybackSource; poster?: ImageSourcePropType; title: string; height?: number; active?: boolean;
}) {
  const s = useThemedStyles(styles); const color = useAppThemeColor();
  const focused = useIsFocused();
  const video = useRef<Video>(null);
  const [appState, setAppState] = useState(AppState.currentState);
  const [playing, setPlaying] = useState(true);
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
      if (state !== 'active') { setPlaying(false); void video.current?.pauseAsync().catch(() => {}); }
    });
    return () => listener.remove();
  }, []);
  useEffect(() => {
    if (!active || !focused) { setPlaying(false); void video.current?.pauseAsync().catch(() => {}); }
  }, [active, focused]);
  const replay = () => { setFailed(false); setLoading(true); setPlaying(true); setAttempt(value => value + 1); };
  return <View style={s.container}>
    <View style={[s.frame, { height }]}>
      {!failed ? <Video key={attempt} ref={video} source={source} style={StyleSheet.absoluteFill}
        resizeMode={ResizeMode.CONTAIN} isMuted volume={0} isLooping useNativeControls={false}
        usePoster={!!poster} posterSource={poster} posterStyle={{ resizeMode: 'contain' }}
        shouldPlay={active && focused && appState === 'active' && playing}
        accessibilityLabel={`${title}. Muted looping MoveKit demonstration.`}
        onLoadStart={() => setLoading(true)} onLoad={() => setLoading(false)}
        onReadyForDisplay={() => setLoading(false)}
        onError={() => { setLoading(false); setFailed(true); }} />
        : poster ? <Image source={poster} style={StyleSheet.absoluteFill} resizeMode="contain" accessible={false} /> : null}
      {loading && !failed && <View pointerEvents="none" style={s.loading}><ActivityIndicator color="#FFFFFF" accessibilityLabel="Loading demonstration" /></View>}
    </View>
    {failed && <Text accessibilityRole="alert" style={s.error}>Video could not play. Tap Retry to try again; your workout is unchanged.</Text>}
    <View style={s.controls}>
      {!failed && <TouchableOpacity accessibilityRole="button" accessibilityLabel={playing ? 'Pause demonstration' : 'Play demonstration'}
        accessibilityState={{ disabled: loading }} disabled={loading} onPress={() => setPlaying(value => !value)} style={s.action}>
        <Ionicons name={playing ? 'pause' : 'play'} size={19} color={color(Colors.primary)} />
        <Text style={s.actionText}>{playing ? 'Pause' : 'Play'}</Text>
      </TouchableOpacity>}
      <Text style={s.muted}>MoveKit · muted loop</Text>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={failed ? 'Retry exercise demonstration' : 'Replay exercise demonstration'} onPress={replay} style={s.action}>
        <Ionicons name="refresh" size={19} color={color(Colors.primary)} />
        <Text style={s.actionText}>{failed ? 'Retry' : 'Replay'}</Text>
      </TouchableOpacity>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: 5, width: '100%' },
  frame: { width: '100%', backgroundColor: '#FFFFFF', overflow: 'hidden', borderRadius: 18 },
  loading: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.12)' },
  error: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 14, lineHeight: 21 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  action: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, minHeight: 44, paddingHorizontal: 4 },
  actionText: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 13, fontWeight: '600' },
  muted: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 11, lineHeight: 16 },
});
