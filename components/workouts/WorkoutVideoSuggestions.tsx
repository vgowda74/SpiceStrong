import { Typography } from '@/src/theme/typography';
import React, { useEffect, useRef, useState } from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { WebView, type WebViewNavigation } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandLockup } from '@/components/BrandName';
import { Colors } from '@/src/theme';
import { useAppTheme, useThemedStyles } from '@/src/theme/AppTheme';
import { instagramEmbedUrl, isWorkoutBrowserUrl, selectedWorkoutVideoUrl, tiktokEmbedPlayerUrl, workoutSearchResultUrl } from '@/src/workouts/videoSelection';
import type { WorkoutExercise } from '@/src/workouts/types';
import { WorkoutDiscovery } from '@/app/screens/DiscoverWorkoutsScreen';

export function WorkoutVideoSuggestions({ exercise, onSaveVideoUrl }: { exercise: WorkoutExercise; onSaveVideoUrl: (url: string) => void }) {
  const s = useThemedStyles(styles, ['exploreButton', 'exploreLabel']);
  const { theme } = useAppTheme();
  const platformColor = (platform: typeof platforms[number]) => platform.name === 'TikTok' && theme === 'classic' ? '#F8F1E8' : platform.color;
  const [opening, setOpening] = useState(''); const [error, setError] = useState('');
  const [browserSearchUrl, setBrowserSearchUrl] = useState(''); const [selectedVideoUrl, setSelectedVideoUrl] = useState('');
  const [browserHtml, setBrowserHtml] = useState<string | null>(null);
  const [instagramLoading, setInstagramLoading] = useState(false);
  const [browserPlatform, setBrowserPlatform] = useState('YouTube');
  const [browserError, setBrowserError] = useState(false);
  const [browserOpen, setBrowserOpen] = useState(false);
  const [exploreOpen, setExploreOpen] = useState(false);
  const [browserCanGoBack, setBrowserCanGoBack] = useState(false);
  const browserRef = useRef<WebView>(null);
  const searchPageUrl = useRef('');
  const videoLoadRequest = useRef(0);
  const insets = useSafeAreaInsets();
  const mounted = useRef(false); const pending = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const open = async (platform: typeof platforms[number]) => {
    if (pending.current || !exercise.name.trim()) return;
    pending.current = true; setOpening(platform.name); setError('');
    // Keep search terms short and relevant; never send private notes or workout history.
    const stageLabel = exercise.stage === 'warmup' ? 'Warm up'
      : exercise.stage === 'cooldown' ? 'Cool down'
        : exercise.stage === 'cardio' ? 'Cardio' : '';
    const genericStageName = /^(warm[ -]?up|cool[ -]?down)$/i.test(exercise.name.trim());
    const searchQuery = [stageLabel, genericStageName ? '' : exercise.name.trim(), exercise.equipment, exercise.muscle]
      .filter(Boolean).join(' ');
    setBrowserPlatform(platform.name);
    const searchUrl = platform.searchUrl(searchQuery);
    videoLoadRequest.current += 1;
    searchPageUrl.current = searchUrl;
    setBrowserSearchUrl(searchUrl);
    setBrowserHtml(null); setInstagramLoading(false);
    setSelectedVideoUrl(''); setBrowserCanGoBack(false); setBrowserError(false); setBrowserOpen(true);
    pending.current = false; setOpening('');
  };
  const updateVideoSelection = (navigation: WebViewNavigation) => {
    const video = selectedWorkoutVideoUrl(navigation.url, browserPlatform);
    if (video) setSelectedVideoUrl(video);
    else if (navigation.url === searchPageUrl.current) setSelectedVideoUrl('');
    setBrowserCanGoBack(navigation.canGoBack);
  };
  const loadVideoInViewer = async (videoUrl: string) => {
    const requestId = ++videoLoadRequest.current;
    setSelectedVideoUrl(videoUrl);
    setBrowserCanGoBack(false);
    setBrowserError(false);
    setBrowserHtml(null);
    if (browserPlatform === 'Instagram') {
      setInstagramLoading(true);
      try {
        const endpoint = new URL('https://graph.facebook.com/v27.0/instagram_oembed');
        endpoint.searchParams.set('url', videoUrl);
        endpoint.searchParams.set('hidecaption', 'true');
        const response = await fetch(endpoint.href, { headers: { Accept: 'application/json' } });
        if (!response.ok) throw new Error('Instagram embed unavailable');
        const payload: unknown = await response.json();
        if (!payload || typeof payload !== 'object') throw new Error('Invalid Instagram embed response');
        const result = payload as Record<string, unknown>;
        const markup = typeof result.html === 'string' ? result.html : '';
        if (result.provider_name !== 'Instagram' || !markup.includes('instagram.com')) throw new Error('Invalid Instagram embed markup');
        const embedMarkup = /instagram\.com\/embed\.js/.test(markup)
          ? markup : `${markup}<script async src="https://www.instagram.com/embed.js"></script>`;
        const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><style>html,body{margin:0;min-height:100%;background:#fff}body{display:flex;justify-content:center;padding:8px;box-sizing:border-box}blockquote.instagram-media{width:100%!important;max-width:540px!important;min-width:0!important;margin:0 auto!important}</style></head><body>${embedMarkup}</body></html>`;
        if (videoLoadRequest.current === requestId) setBrowserHtml(html);
      } catch {
        if (videoLoadRequest.current === requestId) setBrowserSearchUrl(instagramEmbedUrl(videoUrl) ?? videoUrl);
      } finally {
        if (videoLoadRequest.current === requestId) setInstagramLoading(false);
      }
      return;
    }
    const playbackUrl = tiktokEmbedPlayerUrl(videoUrl);
    setBrowserSearchUrl(playbackUrl ?? videoUrl);
  };
  const selectSocialResult = (url: string) => {
    const video = workoutSearchResultUrl(url, browserPlatform);
    if (!video) return false;
    void loadVideoInViewer(video);
    return true;
  };
  const goBack = () => {
    if (browserCanGoBack) { browserRef.current?.goBack(); return; }
    if (selectedVideoUrl && searchPageUrl.current) {
      videoLoadRequest.current += 1;
      setSelectedVideoUrl(''); setBrowserSearchUrl(searchPageUrl.current); setBrowserCanGoBack(false); return;
    }
    setBrowserOpen(false);
  };
  const saveVideo = () => {
    if (!selectedVideoUrl) return;
    videoLoadRequest.current += 1;
    onSaveVideoUrl(selectedVideoUrl);
    setBrowserOpen(false);
  };
  const openSelectedVideo = () => {
    if (!selectedVideoUrl) return;
    void loadVideoInViewer(selectedVideoUrl);
  };
  return <View style={s.section}>
    <Text style={s.title}>Suggested videos</Text>
    <Text style={s.hint}>Open a video to watch it here. Use the back arrow to return to results, or tap Save Video in the SpiceStrong bar to attach it to this exercise.</Text>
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
    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Or choose from Explore Workouts"
      accessibilityHint="Browse workout videos and attach one to this exercise" style={s.exploreButton}
      activeOpacity={0.8} onPress={() => setExploreOpen(true)}>
      <Ionicons accessible={false} name="compass-outline" size={22} color="#FFFFFF" />
      <Text style={s.exploreLabel}>Or choose from Explore Workouts</Text>
      <Ionicons accessible={false} name="chevron-forward" size={18} color="#FFFFFF" />
    </TouchableOpacity>
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    {exploreOpen && <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setExploreOpen(false)}>
      <WorkoutDiscovery onClose={() => setExploreOpen(false)} onSelectVideo={url => {
        onSaveVideoUrl(url); setExploreOpen(false);
      }} />
    </Modal>}
    <Modal visible={browserOpen} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => { videoLoadRequest.current += 1; setBrowserOpen(false); }}>
      <View style={[s.browser, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <View style={s.browserHeader}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Back from ${browserPlatform} video`} onPress={goBack} style={s.closeButton}>
            <Ionicons name="arrow-back" size={27} color={Colors.text} />
          </TouchableOpacity>
          <BrandLockup fontSize={15} logoSize={26} theme={theme} circularLogo />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Save this ${browserPlatform} video to the current exercise`} disabled={!selectedVideoUrl}
            onPress={saveVideo} style={[s.headerSaveButton, !selectedVideoUrl && s.disabled]}>
            <Ionicons name="bookmark" size={16} color="#FFFFFF" />
            <Text style={s.headerSaveText}>Save Video</Text>
          </TouchableOpacity>
        </View>
        {browserError ? <View style={s.browserMessage}><Text style={s.browserMessageText}>{browserPlatform} couldn’t load here. Close this window and try again, or paste a video link into your exercise.</Text></View>
          : instagramLoading ? <View style={s.browserMessage}><Text style={s.browserMessageText}>Loading video in SpiceStrong…</Text></View>
          : <WebView ref={browserRef} source={browserHtml ? { html: browserHtml, baseUrl: 'https://www.instagram.com' } : { uri: browserSearchUrl }} style={s.webView} onNavigationStateChange={updateVideoSelection}
            onShouldStartLoadWithRequest={request => {
              const video = workoutSearchResultUrl(request.url, browserPlatform);
              if (video) {
                setSelectedVideoUrl(video);
                const playbackUrl = browserPlatform === 'Instagram'
                  ? instagramEmbedUrl(video) ?? video
                  : tiktokEmbedPlayerUrl(video) ?? video;
                if (request.url !== playbackUrl) {
                  void loadVideoInViewer(video);
                  return false;
                }
              }
              return isWorkoutBrowserUrl(request.url, browserPlatform);
            }}
            setSupportMultipleWindows={false}
            onOpenWindow={({ nativeEvent }) => {
              const target = nativeEvent.targetUrl;
              if (selectSocialResult(target)) return;
              if (isWorkoutBrowserUrl(target, browserPlatform)) {
                setSelectedVideoUrl(''); setBrowserSearchUrl(target);
              }
            }}
            onError={() => setBrowserError(true)}
            allowsInlineMediaPlayback mediaPlaybackRequiresUserAction />}
        <View style={s.saveBar}>
          {selectedVideoUrl ? <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Watch selected ${browserPlatform} video inside SpiceStrong`} onPress={openSelectedVideo} style={s.videoLinkTarget}>
            <Text numberOfLines={1} ellipsizeMode="middle" style={[s.videoLink, { color: theme === 'classic' ? '#8AB4FF' : '#1255BC' }]}>{selectedVideoUrl}</Text>
          </TouchableOpacity> : <Text style={s.saveHint}>Open a video result to preview and save it here.</Text>}
          <Text style={s.saveHint}>{selectedVideoUrl ? 'Selected video link is ready to save to this exercise.' : `Choose a specific ${browserPlatform} video to enable Save Video.`}</Text>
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
  exploreButton: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: Colors.primaryLight, backgroundColor: Colors.primary },
  exploreLabel: { flex: 1, fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  section: { alignSelf: 'stretch', gap: 8 },
  title: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: Typography.cardTitle, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  platformButton: { flexGrow: 1, flexBasis: '47%', minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, backgroundColor: Colors.surface },
  platformLabel: { fontFamily: Typography.fontFamily, fontSize: Typography.body, fontWeight: '700' },
  browser: { flex: 1, backgroundColor: Colors.background },
  browserHeader: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, borderBottomWidth: 1, borderBottomColor: Colors.border },
  closeButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerSaveButton: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginLeft: 'auto', paddingHorizontal: 10, borderRadius: 12, backgroundColor: Colors.primary },
  headerSaveText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  webView: { flex: 1, backgroundColor: '#FFFFFF' },
  saveBar: { gap: 8, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, borderTopWidth: 1, borderTopColor: Colors.border, backgroundColor: Colors.surface },
  saveHint: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 12, lineHeight: 17, textAlign: 'center' },
  videoLinkTarget: { minHeight: 44, justifyContent: 'center', paddingVertical: 8 },
  videoLink: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 15, lineHeight: 21, textDecorationLine: 'underline' },
  browserMessage: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  browserMessageText: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: Typography.body, textAlign: 'center', lineHeight: 22 },
  hint: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 13, lineHeight: 19 },
  error: { fontFamily: Typography.fontFamily, color: Colors.primaryLight, fontSize: 13, lineHeight: 19 },
  disabled: { opacity: 0.5 },
});
