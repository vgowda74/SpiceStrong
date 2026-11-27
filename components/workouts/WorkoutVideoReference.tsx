import { Typography } from '@/src/theme/typography';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '@/src/theme';
import { BrandLockup } from '@/components/BrandName';
import { useAppTheme, useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { instagramEmbedUrl, tiktokEmbedPlayerUrl } from '@/src/workouts/videoSelection';
import { describeWorkoutVideoReference, getWorkoutVideoPreview, type WorkoutVideoPreview, type WorkoutVideoProvider } from '@/services/workoutVideoPreview';

export type WorkoutVideoReferenceProps = {
  url: string;
  title?: string;
  compact?: boolean;
  disabled?: boolean;
  unframed?: boolean;
  autoOpen?: boolean;
  completionAction?: { onPress: () => void; disabled: boolean; saving: boolean; completed: boolean; error?: string };
  onSaveVideoUrl?: (url: string) => void;
  onOpenInline?: () => void;
  onBeforeOpen?: () => void;
  onAfterClose?: () => void;
};

const PROVIDER_ICON: Record<WorkoutVideoProvider, React.ComponentProps<typeof Ionicons>['name']> = {
  youtube: 'logo-youtube', vimeo: 'logo-vimeo', instagram: 'logo-instagram', tiktok: 'logo-tiktok', video: 'videocam-outline',
};

/** A user-initiated reference that opens the full viewer or a caller's inline player. */
export function WorkoutVideoReference({ url, title, compact = false, disabled = false, unframed = false, autoOpen = false, completionAction, onSaveVideoUrl, onOpenInline, onBeforeOpen, onAfterClose }: WorkoutVideoReferenceProps) {
  const s = useThemedStyles(styles);
  const color = useAppThemeColor();
  const { theme } = useAppTheme();
  const insets = useSafeAreaInsets();
  const fallback = useMemo(() => describeWorkoutVideoReference(url), [url]);
  const [resolved, setResolved] = useState<{ key: string; preview: WorkoutVideoPreview | null } | null>(null);
  const [failedThumbnail, setFailedThumbnail] = useState<string | null>(null);
  const [openingUrl, setOpeningUrl] = useState<string | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerLoading, setViewerLoading] = useState(false);
  const [viewerError, setViewerError] = useState(false);
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    let active = true;
    // URL-derived YouTube thumbnails/icons stay immediate. Wait until typing
    // settles before requesting optional provider metadata such as Vimeo's.
    const timer = fallback ? setTimeout(() => {
      void getWorkoutVideoPreview(fallback.url).then(preview => {
        if (active) setResolved({ key: fallback.url, preview });
      }).catch(() => {});
    }, 350) : undefined;
    return () => { active = false; if (timer !== undefined) clearTimeout(timer); };
  }, [fallback]);
  // Key state by URL so an old exercise's thumbnail/error cannot flash during a
  // route or input change, including before the previous effect cleans up.
  const preview = resolved?.key === fallback?.url ? resolved?.preview ?? fallback : fallback;
  const viewerSource = useMemo(() => ({ uri: preview
    ? instagramEmbedUrl(preview.url) ?? tiktokEmbedPlayerUrl(preview.url) ?? preview.url : '' }), [preview?.url]);
  const autoOpenedUrl = useRef<string | null>(null);
  const beforeOpen = useRef(onBeforeOpen); beforeOpen.current = onBeforeOpen;
  const afterClose = useRef(onAfterClose); afterClose.current = onAfterClose;
  useEffect(() => {
    if (!autoOpen || disabled || !preview || autoOpenedUrl.current === preview.url) return;
    autoOpenedUrl.current = preview.url;
    beforeOpen.current?.();
    setOpeningUrl(preview.url);
    setViewerError(false); setViewerLoading(true); setViewerOpen(true);
  }, [autoOpen, disabled, preview?.url]);
  useEffect(() => {
    if (!viewerOpen || !disabled && openingUrl === preview?.url) return;
    setViewerOpen(false); setViewerLoading(false); setOpeningUrl(null);
  }, [disabled, preview?.url, openingUrl, viewerOpen]);
  useEffect(() => {
    if (!viewerOpen) return;
    // Release playback ownership only after the committed viewer (and its
    // WebView) closes or unmounts, never for the initial closed or inline view.
    return () => { afterClose.current?.(); };
  }, [viewerOpen]);
  const thumbnailUrl = preview?.thumbnailUrl;
  const opening = !!preview && openingUrl === preview.url;
  const open = () => {
    if (!preview || disabled || opening) return;
    beforeOpen.current?.();
    if (onOpenInline) { onOpenInline(); return; }
    const target = preview.url;
    setOpeningUrl(target);
    setViewerError(false);
    setViewerLoading(true);
    setViewerOpen(true);
  };
  const closeViewer = () => {
    if (completionAction?.saving) return;
    setViewerOpen(false);
    setViewerLoading(false);
    setOpeningUrl(null);
  };
  const saveVideo = () => {
    if (!preview || !onSaveVideoUrl) return;
    onSaveVideoUrl(preview.url);
    closeViewer();
  };
  if (!preview) return url.trim() ? <Text style={s.invalid}>Use a public HTTPS video link to show its preview.</Text> : null;
  const label = title?.trim() || 'Open video reference';
  return <View style={s.container}>
    <TouchableOpacity
      accessibilityRole={onOpenInline ? 'button' : 'link'}
      accessibilityLabel={onOpenInline ? `${label}. Play video in the exercise image area.` : `${label}. Opens inside SpiceStrong. Use the back arrow to return to your workout.`}
      accessibilityState={{ disabled: disabled || opening, busy: opening }}
      disabled={disabled || opening}
      onPress={() => void open()}
      activeOpacity={0.75}
      style={[s.card, compact && s.compactCard, unframed && styles.unframed, (disabled || opening) && s.disabled]}
    >
      <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[s.thumbnail, compact && s.compactThumbnail]}>
        {thumbnailUrl && failedThumbnail !== thumbnailUrl ? <Image
          key={thumbnailUrl}
          source={{ uri: thumbnailUrl }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          accessible={false}
          onError={() => { if (mounted.current) setFailedThumbnail(thumbnailUrl); }}
        /> : <Ionicons name={PROVIDER_ICON[preview.provider]} size={compact ? 24 : 30} color={color(Colors.textSecondary)} />}
        <View style={s.playBadge}><Ionicons name="play" size={13} color="#FFFFFF" /></View>
      </View>
      <View style={s.details}><Text style={s.title} numberOfLines={2}>{label}</Text><Text style={s.provider} numberOfLines={1}>{preview.providerLabel} · Watch video</Text></View>
      {opening ? <ActivityIndicator size="small" color={color(Colors.primary)} /> : <Ionicons name="play-circle-outline" size={21} color={color(Colors.textSecondary)} />}
    </TouchableOpacity>
    <Modal visible={viewerOpen} animationType="slide" presentationStyle="fullScreen" onRequestClose={closeViewer}>
      <View style={[s.viewer, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <View style={s.viewerHeader}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to SpiceStrong workout"
            disabled={completionAction?.saving} onPress={closeViewer} style={[s.backButton, completionAction?.saving && s.disabled]}>
            <Ionicons name="arrow-back" size={27} color={color(Colors.text)} />
          </TouchableOpacity>
          <BrandLockup fontSize={15} logoSize={26} theme={theme} circularLogo />
          {completionAction && <TouchableOpacity accessibilityRole="button"
            accessibilityLabel={completionAction.completed ? 'Already completed today' : 'Mark this session completed'}
            accessibilityState={{ disabled: completionAction.disabled, busy: completionAction.saving }}
            disabled={completionAction.disabled} onPress={completionAction.onPress}
            style={[s.viewerSaveButton, completionAction.disabled && s.disabled]}>
            <Text style={s.viewerSaveText}>{completionAction.saving ? 'Saving…' : 'Completed'}</Text>
          </TouchableOpacity>}
          {onSaveVideoUrl && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Save ${label} to this exercise`} onPress={saveVideo} style={s.viewerSaveButton}>
            <Ionicons name="bookmark" size={16} color="#FFFFFF" />
            <Text style={s.viewerSaveText}>Save Video</Text>
          </TouchableOpacity>}
        </View>
        {!!completionAction?.error && <Text accessibilityRole="alert" style={[s.viewerErrorText, { padding: 12 }]}>{completionAction.error}</Text>}
        {viewerError ? <View style={s.viewerMessage}>
          <Text style={s.viewerErrorTitle}>Video page couldn’t load</Text>
          <Text style={s.viewerErrorText}>Close this page to return to your workout, or try opening the link again.</Text>
          <TouchableOpacity accessibilityRole="button" onPress={() => { setViewerError(false); setViewerLoading(true); }} style={s.retryButton}>
            <Text style={s.retryText}>Try again</Text>
          </TouchableOpacity>
        </View> : <View style={s.webContent}>
          {viewerLoading && <View pointerEvents="none" style={s.loadingOverlay}><ActivityIndicator size="large" color={color(Colors.primary)} /></View>}
          {viewerOpen && <WebView
            key={preview.url}
            source={viewerSource}
            style={s.webView}
            onLoadStart={() => { setViewerLoading(true); setViewerError(false); }}
            onLoadEnd={() => setViewerLoading(false)}
            onError={() => { setViewerLoading(false); setViewerError(true); }}
            onHttpError={event => { if (event.nativeEvent.statusCode >= 500) { setViewerLoading(false); setViewerError(true); } }}
            onShouldStartLoadWithRequest={request => /^https?:\/\//i.test(request.url)}
            setSupportMultipleWindows={false}
            allowsInlineMediaPlayback
            allowsFullscreenVideo
            mediaPlaybackRequiresUserAction
          />}
        </View>}
      </View>
    </Modal>
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: 6 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, backgroundColor: Colors.surface, borderColor: Colors.border, borderWidth: 1, borderRadius: 12, minHeight: 80 },
  compactCard: { minHeight: 68, padding: 8, gap: 10 },
  unframed: { borderWidth: 0, backgroundColor: 'transparent', padding: 0 },
  thumbnail: { width: 167.2, height: 104.5, borderRadius: 8, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.surfaceLight },
  compactThumbnail: { width: 158.4, height: 99 },
  playBadge: { position: 'absolute', right: 4, bottom: 4, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.72)', alignItems: 'center', justifyContent: 'center' },
  details: { flex: 1, gap: 4 },
  title: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: Typography.label, fontWeight: '700' },
  provider: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 11, lineHeight: 16 },
  disabled: { opacity: 0.5 },
  invalid: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: Typography.caption, lineHeight: 18 },
  viewer: { flex: 1, backgroundColor: Colors.background },
  viewerHeader: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, borderBottomWidth: 1, borderBottomColor: Colors.border },
  backButton: { width: 44, height: 48, alignItems: 'flex-start', justifyContent: 'center' },
  viewerSaveButton: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginLeft: 'auto', paddingHorizontal: 10, borderRadius: 12, backgroundColor: Colors.primary },
  viewerSaveText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  webContent: { flex: 1, backgroundColor: '#FFFFFF' },
  webView: { flex: 1, backgroundColor: '#FFFFFF' },
  loadingOverlay: { ...StyleSheet.absoluteFillObject, zIndex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  viewerMessage: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10 },
  viewerErrorTitle: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: Typography.cardTitle, fontWeight: '700', textAlign: 'center' },
  viewerErrorText: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: Typography.body, lineHeight: 21, textAlign: 'center' },
  retryButton: { marginTop: 6, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, borderRadius: 12, backgroundColor: Colors.primary },
  retryText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.body, fontWeight: '700' },
});
