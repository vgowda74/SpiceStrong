import { Typography } from '@/src/theme/typography';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '@/src/theme';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { describeWorkoutVideoReference, getWorkoutVideoPreview, type WorkoutVideoPreview, type WorkoutVideoProvider } from '@/services/workoutVideoPreview';

export type WorkoutVideoReferenceProps = {
  url: string;
  title?: string;
  compact?: boolean;
  disabled?: boolean;
  unframed?: boolean;
};

const PROVIDER_ICON: Record<WorkoutVideoProvider, React.ComponentProps<typeof Ionicons>['name']> = {
  youtube: 'logo-youtube', vimeo: 'logo-vimeo', instagram: 'logo-instagram', tiktok: 'logo-tiktok', video: 'videocam-outline',
};

/** A thumbnail/link only; never auto-plays, embeds provider HTML, or alters the URL. */
export function WorkoutVideoReference({ url, title, compact = false, disabled = false, unframed = false }: WorkoutVideoReferenceProps) {
  const s = useThemedStyles(styles);
  const color = useAppThemeColor();
  const fallback = useMemo(() => describeWorkoutVideoReference(url), [url]);
  const [resolved, setResolved] = useState<{ key: string; preview: WorkoutVideoPreview | null } | null>(null);
  const [failedThumbnail, setFailedThumbnail] = useState<string | null>(null);
  const [openingUrl, setOpeningUrl] = useState<string | null>(null);
  const [openError, setOpenError] = useState<{ key: string; message: string } | null>(null);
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
  const thumbnailUrl = preview?.thumbnailUrl;
  const opening = !!preview && openingUrl === preview.url;
  const error = openError?.key === preview?.url ? openError?.message : null;
  const open = async () => {
    if (!preview || disabled || opening) return;
    const target = preview.url;
    setOpeningUrl(target); setOpenError(null);
    try {
      await WebBrowser.openBrowserAsync(target, {
        dismissButtonStyle: 'close',
        presentationStyle: WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN,
        toolbarColor: color(Colors.background),
        controlsColor: color(Colors.text),
        showTitle: true,
        createTask: false,
        showInRecents: false,
      });
    }
    catch {
      if (mounted.current) setOpenError({ key: target, message: 'Could not open this video. Please try again.' });
    } finally {
      if (mounted.current) setOpeningUrl(current => current === target ? null : current);
    }
  };
  if (!preview) return url.trim() ? <Text style={s.invalid}>Use a public HTTPS video link to show its preview.</Text> : null;
  const label = title?.trim() || 'Open video reference';
  return <View style={s.container}>
    <TouchableOpacity
      accessibilityRole="link"
      accessibilityLabel={`${label}. Opens ${preview.providerLabel} in a browser. Close it to return to your workout.`}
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
      {opening ? <ActivityIndicator size="small" color={color(Colors.primary)} /> : <Ionicons name="open-outline" size={18} color={color(Colors.textSecondary)} />}
    </TouchableOpacity>
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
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
  error: { fontFamily: Typography.fontFamily, color: Colors.primaryLight, fontSize: Typography.caption, lineHeight: 18 },
});
