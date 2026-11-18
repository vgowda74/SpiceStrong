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
import type { WorkoutExercise } from '@/src/workouts/types';

export function WorkoutVideoSuggestions({ exercise, onSaveVideoUrl }: { exercise: WorkoutExercise; onSaveVideoUrl?: (url: string) => void }) {
  const s = useThemedStyles(styles);
  const { theme } = useAppTheme();
  const platformColor = (platform: typeof platforms[number]) => platform.name === 'TikTok' && theme === 'classic' ? '#F8F1E8' : platform.color;
  const [opening, setOpening] = useState(''); const [error, setError] = useState('');
  const [youtubeSearchUrl, setYoutubeSearchUrl] = useState(''); const [selectedYoutubeUrl, setSelectedYoutubeUrl] = useState('');
  const [browserError, setBrowserError] = useState(false);
  const [youtubeOpen, setYoutubeOpen] = useState(false);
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
    if (platform.name === 'YouTube') {
      setYoutubeSearchUrl(platform.searchUrl(query)); setSelectedYoutubeUrl(''); setBrowserError(false); setError('');
      setYoutubeOpen(true);
      pending.current = false; setOpening('');
      return;
    }
    // Keep social video searches focused on a movement rather than a paragraph.
    // Indexed public video pages avoid losing the query during an app handoff.
    const searchQuery = platform.name === 'Instagram' || platform.name === 'TikTok'
      ? [exercise.name.trim(), exercise.equipment, 'exercise tutorial'].filter(Boolean).join(' ')
      : query;
    try { await Linking.openURL(platform.searchUrl(searchQuery)); }
    catch { if (mounted.current) setError(`Could not open ${platform.name}. Please try again.`); }
    finally { pending.current = false; if (mounted.current) setOpening(''); }
  };
  const updateYoutubeSelection = (navigation: WebViewNavigation) => {
    setSelectedYoutubeUrl(isYoutubeVideoUrl(navigation.url) ? navigation.url : '');
  };
  const saveYoutubeVideo = () => {
    if (!selectedYoutubeUrl) return;
    onSaveVideoUrl?.(selectedYoutubeUrl);
    setYoutubeOpen(false);
  };
  return <View style={s.section}>
    <Text style={s.title}>Suggested videos</Text>
    <Text style={s.hint}>Choose a YouTube video here. Instagram and TikTok search public videos on the web; open a result and paste its video link below. Facebook opens its search results.</Text>
    <View style={s.grid}>
      {platforms.map(platform => <TouchableOpacity key={platform.name}
        accessibilityRole="link" accessibilityLabel={`Search ${platform.name} for ${exercise.name}`}
        accessibilityHint={platform.name === 'Instagram' || platform.name === 'TikTok' ? `Opens web search results for public ${platform.name} videos about this exercise. Copy a video link and paste it below.` : `Opens ${platform.name} search results. Copy a video link and paste it below.`}
        accessibilityState={{ disabled: !!opening || !exercise.name.trim(), busy: opening === platform.name }}
        disabled={!!opening || !exercise.name.trim()} activeOpacity={0.8}
        onPress={() => void open(platform)} style={[s.platformButton, { borderColor: platformColor(platform) }, (opening || !exercise.name.trim()) && s.disabled]}>
        <Ionicons accessible={false} name={platform.icon} size={21} color={platformColor(platform)} />
        <Text style={[s.platformLabel, { color: platformColor(platform) }]}>{opening === platform.name ? 'Opening…' : platform.name}</Text>
      </TouchableOpacity>)}
    </View>
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    <Modal visible={youtubeOpen} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setYoutubeOpen(false)}>
      <View style={[s.browser, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <View style={s.browserHeader}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close YouTube search" onPress={() => setYoutubeOpen(false)} style={s.closeButton}>
            <Ionicons name="close" size={24} color={Colors.text} />
          </TouchableOpacity>
          <Text numberOfLines={1} style={s.browserTitle}>Find a video on YouTube</Text>
          <View style={s.headerSpacer} />
        </View>
        {browserError ? <View style={s.browserMessage}><Text style={s.browserMessageText}>YouTube couldn’t load here. Close this window and use the YouTube search button again.</Text></View>
          : <WebView source={{ uri: youtubeSearchUrl }} style={s.webView} onNavigationStateChange={updateYoutubeSelection}
            onShouldStartLoadWithRequest={request => isYouTubeHost(request.url)} onError={() => setBrowserError(true)}
            allowsInlineMediaPlayback mediaPlaybackRequiresUserAction />}
        <View style={s.saveBar}>
          <Text style={s.saveHint}>{selectedYoutubeUrl ? 'This video will be added to the exercise you’re editing.' : 'Open a video on YouTube to enable Save Video.'}</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Save this YouTube video to the exercise" disabled={!selectedYoutubeUrl}
            onPress={saveYoutubeVideo} style={[s.saveButton, !selectedYoutubeUrl && s.disabled]}>
            <Ionicons name="bookmark" size={18} color="#FFFFFF" />
            <Text style={s.saveButtonText}>Save Video</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  </View>;
}

function isYouTubeHost(rawUrl: string) {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be';
  } catch { return false; }
}

function isYoutubeVideoUrl(rawUrl: string) {
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.toLowerCase();
    if (!(host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be')) return false;
    return host === 'youtu.be' ? url.pathname.length > 1
      : url.pathname === '/watch' ? !!url.searchParams.get('v')
      : /^\/(shorts|live|embed)\/[^/]+/.test(url.pathname);
  } catch { return false; }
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
  saveButton: { minHeight: 48, borderRadius: 12, backgroundColor: Colors.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  saveButtonText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.body, fontWeight: '700' },
  browserMessage: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  browserMessageText: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: Typography.body, textAlign: 'center', lineHeight: 22 },
  hint: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 13, lineHeight: 19 },
  error: { fontFamily: Typography.fontFamily, color: Colors.primaryLight, fontSize: 13, lineHeight: 19 },
  disabled: { opacity: 0.5 },
});
