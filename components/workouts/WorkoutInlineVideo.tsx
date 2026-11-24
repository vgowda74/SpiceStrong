import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import { Colors } from '@/src/theme';
import { Typography } from '@/src/theme/typography';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';

type Props = {
  url: string;
  embedUrl: string;
  height: number;
  onShowImage: () => void;
};

/** Mounted only for the visible exercise. Playback never completes a set. */
export function WorkoutInlineVideo({ url, embedUrl, height, onShowImage }: Props) {
  const s = useThemedStyles(styles);
  const color = useAppThemeColor();
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  // Keep the source stable during the workout's heart-rate/timer updates.
  // YouTube requires the native app's identity even for direct embed requests.
  const source = useMemo(() => ({ uri: embedUrl, headers: { Referer: 'https://com.spicestrong.app' } }), [embedUrl]);
  const openOriginal = async () => {
    // Remove the player before opening another app so hidden audio cannot continue.
    onShowImage();
    try { await Linking.openURL(url); }
    catch { Alert.alert('Could not open video', 'Please try the video link again. Your workout is still available.'); }
  };
  return <View>
    <View style={{ height: Math.max(200, height), backgroundColor: '#000000' }}>
      {failed ? <View style={s.error}>
        <Text style={s.errorTitle}>Video couldn’t load here</Text>
        <Text style={s.errorText}>You can open the original video or return to the exercise image.</Text>
      </View> : <WebView
        source={source}
        style={s.player}
        originWhitelist={['https://*']}
        onShouldStartLoadWithRequest={request => request.url === 'about:blank' || /^https:\/\//i.test(request.url)}
        onLoadStart={() => setLoading(true)}
        onLoadEnd={() => setLoading(false)}
        onError={() => { setLoading(false); setFailed(true); }}
        onHttpError={event => {
          // An optional thumbnail/ad request failing should not remove the player.
          if (event.nativeEvent.statusCode >= 400 && event.nativeEvent.url === embedUrl) {
            setLoading(false); setFailed(true);
          }
        }}
        onContentProcessDidTerminate={() => { setLoading(false); setFailed(true); }}
        onRenderProcessGone={() => { setLoading(false); setFailed(true); }}
        allowsInlineMediaPlayback
        allowsFullscreenVideo
        mediaPlaybackRequiresUserAction
        setSupportMultipleWindows={false}
      />}
    </View>
    {/* No loading indicator, anatomy image, or app controls cover the provider player. */}
    <View style={s.controls}>
      <TouchableOpacity accessibilityRole="button" onPress={onShowImage} style={s.action}>
        <Ionicons name="image-outline" size={17} color={color(Colors.primary)} />
        <Text style={s.actionText}>Show exercise image</Text>
      </TouchableOpacity>
      {loading && !failed && <ActivityIndicator size="small" color={color(Colors.primary)} accessibilityLabel="Loading video" />}
      <TouchableOpacity accessibilityRole="link" accessibilityLabel="Open original video in its provider app or browser" onPress={() => void openOriginal()} style={s.action}>
        <Text style={s.actionText}>Open original</Text>
        <Ionicons name="open-outline" size={15} color={color(Colors.primary)} />
      </TouchableOpacity>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  player: { flex: 1, backgroundColor: '#000000' },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', columnGap: 8 },
  action: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 5 },
  actionText: { fontFamily: Typography.fontFamily, color: Colors.primary, fontSize: 12, fontWeight: '700' },
  error: { flex: 1, padding: 20, gap: 8, alignItems: 'center', justifyContent: 'center' },
  errorTitle: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 17, fontWeight: '700', textAlign: 'center' },
  errorText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 14, textAlign: 'center' },
});
