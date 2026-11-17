import { Typography } from '@/src/theme/typography';
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Video, ResizeMode } from 'expo-av';
import { useRecipeCreationTheme } from './RecipeCreationHeader';

export type ImportTutorialKind = 'copy' | 'share';
const guides = {
  copy: {
    title: 'Copy a recipe link', video: require('@/assets/videos/import-copy-link.mp4'),
    steps: ['Open a public recipe post in Instagram, TikTok, YouTube, or Facebook.', 'Tap Share or the three-dot menu on the post.', 'Choose Copy link.', 'Open SpiceStrong → Create a Recipe → Import from Social Media.', 'Touch and hold the Recipe link field, then tap Paste.', 'Tap Import Recipe. Review the result, then save if approved.'],
  },
  share: {
    title: 'Share to SpiceStrong', video: require('@/assets/videos/import-share-to-spicestrong.mp4'),
    steps: ['Open a public recipe post in your social app.', 'Tap Share, then choose the system share sheet or More.', 'Find SpiceStrong in the app row. Scroll the row or tap More if needed.', 'Tap SpiceStrong. Sign in if prompted; your recipe link will be filled in.', 'Tap Import Recipe to start importing.', 'Review the recipe and its SpiceStrong result. Tap Save Recipe if approved.'],
  },
};

export function RecipeImportTutorial({ kind, onClose }: { kind: ImportTutorialKind; onClose: () => void }) {
  const color = useRecipeCreationTheme();
  const video = useRef<Video>(null);
  const [play, setPlay] = useState(false);
  const [error, setError] = useState(false);
  const guide = guides[kind];
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(reduced => { if (active) setPlay(!reduced); }).catch(() => {});
    const listener = AppState.addEventListener('change', state => {
      if (state !== 'active') { setPlay(false); void video.current?.pauseAsync().catch(() => {}); }
    });
    return () => { active = false; listener.remove(); };
  }, []);
  return <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
    <SafeAreaView style={{ flex: 1, backgroundColor: color.background }}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[styles.title, { color: color.text }]}>{guide.title}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close tutorial" onPress={onClose} style={[styles.close, { backgroundColor: color.card, borderColor: color.border }]}>
          <Ionicons name="close" size={25} color={color.text} />
          <Text style={{ fontFamily: Typography.fontFamily, color: color.text, fontWeight: '700' }}>Close</Text>
        </TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {!error ? <Video ref={video} source={guide.video} style={[styles.video, { backgroundColor: '#0D0B09' }]}
          resizeMode={ResizeMode.CONTAIN} useNativeControls={false} shouldPlay={play} isLooping={false}
          onPlaybackStatusUpdate={status => { if (status.isLoaded && status.didJustFinish) setPlay(false); }}
          onError={() => setError(true)} accessibilityLabel={`${guide.title}. Captioned animated tutorial.`} />
          : <Text style={{ color: color.secondary }}>Video unavailable. Follow the steps below.</Text>}
        {!error && <View style={styles.controls}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={play ? 'Pause tutorial video' : 'Play tutorial video'} onPress={() => setPlay(value => !value)} style={styles.replay}>
            <Ionicons name={play ? 'pause' : 'play'} size={18} color={color.primary} /><Text style={{ fontFamily: Typography.fontFamily, color: color.primary, fontWeight: '700' }}>{play ? 'Pause' : 'Play'}</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" onPress={() => { setPlay(true); void video.current?.replayAsync().catch(() => setError(true)); }} style={styles.replay}>
          <Ionicons name="refresh" size={18} color={color.primary} /><Text style={{ fontFamily: Typography.fontFamily, color: color.primary, fontWeight: '700' }}>Replay tutorial</Text>
          </TouchableOpacity>
        </View>}
        <Text style={[styles.note, { color: color.secondary }]}>Animated guide • No sound needed. Share menus vary by app and device. Share a public link, rather than a downloaded video. If SpiceStrong is missing, use Copy link instead.</Text>
        {guide.steps.map((step, index) => <View key={step} style={styles.step}>
          <Text style={[styles.number, { color: color.primary }]}>{index + 1}.</Text>
          <Text style={[styles.instruction, { color: color.text }]}>{step}</Text>
        </View>)}
      </ScrollView>
      <View style={[styles.footer, { borderTopColor: color.border, backgroundColor: color.background }]}>
        <TouchableOpacity accessibilityRole="button" onPress={onClose} style={[styles.exitButton, { backgroundColor: color.primary }]}>
          <Ionicons name="close-circle-outline" size={22} color="#FFFFFF" />
          <Text style={styles.exitText}>Close tutorial</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  </Modal>;
}
const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontFamily: Typography.fontFamily, flex: 1, fontSize: 23, fontWeight: '700' }, close: { paddingHorizontal: 12, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderRadius: 12 },
  content: { padding: 20, paddingTop: 4, gap: 14, paddingBottom: 32 },
  video: { width: '100%', aspectRatio: 720 / 1100, borderRadius: 22, overflow: 'hidden', maxHeight: 520 },
  replay: { minHeight: 44, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  controls: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 24 },
  footer: { paddingHorizontal: 20, paddingVertical: 12, borderTopWidth: 1 },
  exitButton: { minHeight: 50, borderRadius: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  exitText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.body, fontWeight: '700' },
  note: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, lineHeight: 19 }, step: { flexDirection: 'row', gap: 10 },
  number: { fontFamily: Typography.fontFamily, fontWeight: '700', fontSize: 15, lineHeight: 23 }, instruction: { fontFamily: Typography.fontFamily, flex: 1, fontSize: 15, lineHeight: 23 },
});
