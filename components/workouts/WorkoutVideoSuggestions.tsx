import { Typography } from '@/src/theme/typography';
import React, { useEffect, useRef, useState } from 'react';
import { Linking, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { WebView, type WebViewNavigation } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/src/theme';
import { useAppTheme, useThemedStyles } from '@/src/theme/AppTheme';
import { EXERCISE_INSTRUCTIONS, EXERCISE_TEMPLATES } from '@/src/workouts/exercises';
import { CARDIO_EXERCISE_TEMPLATES } from '@/src/workouts/preferences';
import { COOLDOWN_EXERCISE_TEMPLATES } from '@/src/workouts/cooldowns';
import { isWorkoutBrowserUrl, selectedWorkoutVideoUrl, workoutSearchResultUrl } from '@/src/workouts/videoSelection';
import type { WorkoutExercise } from '@/src/workouts/types';

export function WorkoutVideoSuggestions({ exercise, onSaveVideoUrl }: { exercise: WorkoutExercise; onSaveVideoUrl?: (url: string) => void }) {
  const s = useThemedStyles(styles);
  const { theme } = useAppTheme();
  const platformColor = (platform: typeof platforms[number]) => platform.name === 'TikTok' && theme === 'classic' ? '#F8F1E8' : platform.color;
  const [opening, setOpening] = useState(''); const [error, setError] = useState('');
  const [browserSearchUrl, setBrowserSearchUrl] = useState(''); const [selectedVideoUrl, setSelectedVideoUrl] = useState('');
  const [browserPlatform, setBrowserPlatform] = useState('YouTube');
  const [browserError, setBrowserError] = useState(false);
  const [browserOpen, setBrowserOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const mounted = useRef(false); const pending = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const open = async (platform: typeof platforms[number]) => {
    if (pending.current || !exercise.name.trim()) return;
    pending.current = true; setOpening(platform.name); setError('');
    const template = EXERCISE_TEMPLATES.find(item => item.id === exercise.libraryId
      || item.name.toLowerCase() === exercise.name.trim().toLowerCase());
    const movement = [...CARDIO_EXERCISE_TEMPLATES, ...COOLDOWN_EXERCISE_TEMPLATES].find(item => item.id === exercise.libraryId);
    // Send exercise context, never the user's private notes or workout history.
    const query = [exercise.name.trim(), exercise.equipment, exercise.muscle,
      template ? EXERCISE_INSTRUCTIONS[template.id] : movement?.description ?? '', `${exercise.stage} exercise proper form tutorial`].filter(Boolean).join(' ');
    const searchQuery = platform.name === 'Instagram' || platform.name === 'TikTok'
      ? [exercise.name.trim(), exercise.equipment, 'exercise tutorial'].filter(Boolean).join(' ')
      : query;
    setBrowserPlatform(platform.name);
    setBrowserSearchUrl(platform.searchUrl(searchQuery));
    setSelectedVideoUrl(''); setBrowserError(false); setBrowserOpen(true);
    pending.current = false; setOpening('');
  };
  const updateVideoSelection = (navigation: WebViewNavigation) => {
    if (browserPlatform === 'Instagram' || browserPlatform === 'TikTok') return;
    setSelectedVideoUrl(selectedWorkoutVideoUrl(navigation.url, browserPlatform) ?? '');
  };
  const selectSocialResult = (url: string) => {
    if (browserPlatform !== 'Instagram' && browserPlatform !== 'TikTok') return false;
    const video = workoutSearchResultUrl(url, browserPlatform);
    if (!video) return false;
    // Select the result before iOS can hand it to the provider's native app.
    // The browser and Save Video bar remain mounted on the search page.
    setSelectedVideoUrl(video);
    return true;
  };
  const saveVideo = () => {
    if (!selectedVideoUrl) return;
    onSaveVideoUrl?.(selectedVideoUrl);
    setBrowserOpen(false);
  };
  const openExternally = async () => {
    try { await Linking.openURL(selectedVideoUrl || browserSearchUrl); }
    catch { setError(`Could not open ${browserPlatform} outside the app. Please try again.`); setBrowserOpen(false); }
  };
  return <View style={s.section}>
    <Text style={s.title}>Suggested videos</Text>
    <Text style={s.hint}>Search and choose a video, then tap Save Video. Instagram and TikTok let you select a video link from web results without leaving this screen. Use Open in app or browser to preview it.</Text>
    <View style={s.grid}>
      {platforms.map(platform => <TouchableOpacity key={platform.name}
        accessibilityRole="link" accessibilityLabel={`Search ${platform.name} for ${exercise.name}`}
        accessibilityHint={`Opens ${platform.name} video search. Open a specific video to enable Save Video.`}
        accessibilityState={{ disabled: !!opening || !exercise.name.trim(), busy: opening === platform.name }}
        disabled={!!opening || !exercise.name.trim()} activeOpacity={0.8}
        onPress={() => void open(platform)} style={[s.platformButton, { borderColor: platformColor(platform) }, (opening || !exercise.name.trim()) && s.disabled]}>
        <Ionicons accessible={false} name={platform.icon} size={21} color={platformColor(platform)} />
        <Text style={[s.platformLabel, { color: platformColor(platform) }]}>{opening === platform.name ? 'Opening…' : platform.name}</Text>
      </TouchableOpacity>)}
    </View>
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    <Modal visible={browserOpen} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setBrowserOpen(false)}>
      <View style={[s.browser, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <View style={s.browserHeader}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Close ${browserPlatform} search`} onPress={() => setBrowserOpen(false)} style={s.closeButton}>
            <Ionicons name="close" size={24} color={Colors.text} />
          </TouchableOpacity>
          <Text numberOfLines={1} style={s.browserTitle}>Find a video on {browserPlatform}</Text>
          <View style={s.headerSpacer} />
        </View>
        {browserError ? <View style={s.browserMessage}><Text style={s.browserMessageText}>{browserPlatform} couldn’t load here. Close this window and try again, or paste a video link into your exercise.</Text></View>
          : <WebView source={{ uri: browserSearchUrl }} style={s.webView} onNavigationStateChange={updateVideoSelection}
            onShouldStartLoadWithRequest={request => !selectSocialResult(request.url) && isWorkoutBrowserUrl(request.url, browserPlatform)}
            setSupportMultipleWindows={false}
            onOpenWindow={({ nativeEvent }) => {
              const target = nativeEvent.targetUrl;
              if (selectSocialResult(target)) return;
              if (isWorkoutBrowserUrl(target, browserPlatform)) {
                setSelectedVideoUrl(''); setBrowserSearchUrl(target);
              }
            }}
            onError={() => { setSelectedVideoUrl(''); setBrowserError(true); }}
            allowsInlineMediaPlayback mediaPlaybackRequiresUserAction />}
        <View style={s.saveBar}>
          {selectedVideoUrl ? <TouchableOpacity accessibilityRole="link" accessibilityLabel={`Open selected ${browserPlatform} video: ${selectedVideoUrl}`} onPress={() => void openExternally()} style={s.videoLinkTarget}>
            <Text numberOfLines={1} ellipsizeMode="middle" style={[s.videoLink, { color: theme === 'classic' ? '#8AB4FF' : '#1255BC' }]}>{selectedVideoUrl}</Text>
          </TouchableOpacity> : <TouchableOpacity accessibilityRole="link" accessibilityLabel={`Open ${browserPlatform} search in your app or browser`} onPress={() => void openExternally()} style={s.externalButton}>
            <Text style={s.saveHint}>Open search in app or browser ↗</Text>
          </TouchableOpacity>}
          <Text style={s.saveHint}>{selectedVideoUrl ? 'Selected video link. Save it to this exercise.' : `Choose a specific ${browserPlatform} video to enable Save Video.`}</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Save this ${browserPlatform} video to the exercise`} disabled={!selectedVideoUrl}
            onPress={saveVideo} style={[s.saveButton, !selectedVideoUrl && s.disabled]}>
            <Ionicons name="bookmark" size={18} color="#FFFFFF" />
            <Text style={s.saveButtonText}>Save Video</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  </View>;
}

const platforms = [
  { name: 'YouTube', icon: 'logo-youtube' as const, color: '#FF0033', searchUrl: (q: string) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}` },
  { name: 'TikTok', icon: 'logo-tiktok' as const, color: '#111111', searchUrl: (q: string) => `https://www.google.com/search?q=${encodeURIComponent(`site:tiktok.com inurl:video ${q}`)}` },
  { name: 'Instagram', icon: 'logo-instagram' as const, color: '#C13584', searchUrl: (q: string) => `https://www.google.com/search?q=${encodeURIComponent(`site:instagram.com/reel/ ${q}`)}` },
  { name: 'Facebook', icon: 'logo-facebook' as const, color: '#1877F2', searchUrl: (q: string) => `https://www.facebook.com/search/videos/?q=${encodeURIComponent(q)}` },
];

const styles = StyleSheet.create({
  section: { alignSelf: 'stretch', gap: 8 },
  title: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: Typography.cardTitle, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  platformButton: { flexGrow: 1, flexBasis: '47%', minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, backgroundColor: Colors.surface },
  platformLabel: { fontFamily: Typography.fontFamily, fontSize: Typography.body, fontWeight: '700' },
  browser: { flex: 1, backgroundColor: Colors.background },
  browserHeader: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: Colors.border },
  closeButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  browserTitle: { flex: 1, textAlign: 'center', fontFamily: Typography.fontFamily, color: Colors.text, fontSize: Typography.body, fontWeight: '700' },
  headerSpacer: { width: 44 },
  webView: { flex: 1, backgroundColor: '#FFFFFF' },
  saveBar: { gap: 8, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, borderTopWidth: 1, borderTopColor: Colors.border, backgroundColor: Colors.surface },
  saveHint: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 12, lineHeight: 17, textAlign: 'center' },
  externalButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Colors.border, borderRadius: 12, paddingHorizontal: 12 },
  videoLinkTarget: { minHeight: 44, justifyContent: 'center', paddingVertical: 8 },
  videoLink: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 15, lineHeight: 21, textDecorationLine: 'underline' },
  saveButton: { minHeight: 48, borderRadius: 12, backgroundColor: Colors.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  saveButtonText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.body, fontWeight: '700' },
  browserMessage: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  browserMessageText: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: Typography.body, textAlign: 'center', lineHeight: 22 },
  hint: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 13, lineHeight: 19 },
  error: { fontFamily: Typography.fontFamily, color: Colors.primaryLight, fontSize: 13, lineHeight: 19 },
  disabled: { opacity: 0.5 },
});
