import { Typography } from '@/src/theme/typography';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { HomeButton } from '@/components/HomeButton';
import { useAuth } from '@/src/auth/AuthProvider';
import { useAppTheme } from '@/src/theme/AppTheme';
import { getSavedWorkoutVideos, removeSavedWorkoutVideo, WORKOUT_VIDEO_CATEGORIES, type SavedWorkoutVideo, type WorkoutVideoCategory } from '@/services/workoutVideoLibraryService';
import { describeWorkoutVideoReference, getWorkoutVideoPreview } from '@/services/workoutVideoPreview';

export default function MyWorkoutVideosScreen() {
  const owner = useAuth().session?.user.id;
  const router = useRouter(); const insets = useSafeAreaInsets(); const { theme } = useAppTheme();
  const light = theme === 'performance';
  const palette = { bg: light ? '#FFFFFF' : '#0D0B09', card: light ? '#F3F6FA' : '#1D1814', text: light ? '#172334' : '#F8F1E8', muted: light ? '#65758A' : '#D8C8B8', accent: light ? '#1664D9' : '#A94724', border: light ? '#D7E0EC' : '#49382D' };
  const [videos, setVideos] = useState<SavedWorkoutVideo[]>([]);
  const [category, setCategory] = useState<WorkoutVideoCategory | 'All'>('All');
  const [muscle, setMuscle] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  const refresh = useCallback(() => {
    if (!owner) { setVideos([]); setLoading(false); return () => {}; }
    let active = true;
    setLoading(true); setError('');
    void getSavedWorkoutVideos(owner).then(value => { if (active) setVideos(value); })
      .catch(failure => { if (active) setError(failure instanceof Error ? failure.message : 'Could not load your workout videos.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [owner]);
  useFocusEffect(refresh);
  useEffect(() => {
    let active = true;
    const previews = videos.map(video => ({ id: video.id, initial: describeWorkoutVideoReference(video.url)?.thumbnailUrl ?? null, url: video.url }));
    setThumbnails(Object.fromEntries(previews.filter(item => item.initial).map(item => [item.id, item.initial!] )));
    void Promise.all(previews.map(async item => {
      const preview = await getWorkoutVideoPreview(item.url);
      if (active && preview?.thumbnailUrl) setThumbnails(current => ({ ...current, [item.id]: preview.thumbnailUrl! }));
    }));
    return () => { active = false; };
  }, [videos]);
  const muscles = useMemo(() => [...new Set(videos.filter(video => video.coverage === 'Specific muscle group'
    && (category === 'All' || video.category === category)).map(video => video.muscle).filter((value): value is string => !!value))].sort(), [videos, category]);
  const shown = videos.filter(video => (category === 'All' || video.category === category)
    && (muscle === 'All' || (video.coverage === 'Specific muscle group' && video.muscle === muscle)));
  const confirmDelete = (video: SavedWorkoutVideo) => Alert.alert('Remove this video?', `“${video.title}” will be removed from your Workout Video Library.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: () => {
      if (!owner) return;
      void removeSavedWorkoutVideo(owner, video.id).then(() => setVideos(current => current.filter(item => item.id !== video.id)))
        .catch(failure => setError(failure instanceof Error ? failure.message : 'Could not remove this video.'));
    } },
  ]);
  return <View style={[s.screen, { backgroundColor: palette.bg, paddingTop: insets.top }]}>
    <View style={s.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={s.icon}><Ionicons name="arrow-back" size={26} color={palette.text} /></TouchableOpacity>
      <Text style={[s.title, { color: palette.text }]}>Workout Video Library</Text><HomeButton />
    </View>
    <ScrollView contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 28 }]}>
      <Image source={require('@/assets/images/workouts/my-workouts-cover.png')} style={s.libraryCover} resizeMode="cover" />
      <Text style={[s.intro, { color: palette.muted }]}>Your saved workout videos, organized by focus.</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filters}>
        {(['All', ...WORKOUT_VIDEO_CATEGORIES] as const).map(item => <TouchableOpacity key={item} accessibilityRole="tab" accessibilityState={{ selected: category === item }} onPress={() => { setCategory(item); setMuscle('All'); }} style={[s.filter, { borderColor: palette.border, backgroundColor: category === item ? palette.accent : palette.card }]}>
          <Text style={{ color: category === item ? '#FFFFFF' : palette.text, fontWeight: '700' }}>{item}</Text>
        </TouchableOpacity>)}
      </ScrollView>
      {category !== 'Warm-up' && category !== 'Cool-down' && !!muscles.length && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filters}>
        {(['All', ...muscles] as const).map(item => <TouchableOpacity key={item} accessibilityRole="tab" accessibilityState={{ selected: muscle === item }} onPress={() => setMuscle(item)} style={[s.filter, { borderColor: palette.border, backgroundColor: muscle === item ? palette.accent : palette.card }]}>
          <Text style={{ color: muscle === item ? '#FFFFFF' : palette.text, fontWeight: '700' }}>{item}</Text>
        </TouchableOpacity>)}
      </ScrollView>}
      {!!error && <Text accessibilityRole="alert" style={{ color: palette.accent, marginVertical: 12 }}>{error}</Text>}
      {loading ? <ActivityIndicator color={palette.accent} style={{ marginTop: 36 }} /> : shown.map(video => <View key={video.id} style={[s.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
        <View style={s.thumbnailWrap}>{thumbnails[video.id] ? <Image source={{ uri: thumbnails[video.id] }} style={StyleSheet.absoluteFillObject} resizeMode="cover" /> : <Image source={require('@/assets/images/workouts/my-workouts-cover.png')} style={StyleSheet.absoluteFillObject} resizeMode="cover" />}<View style={s.thumbnailPlay}><Ionicons name="play" size={20} color="#FFFFFF" /></View></View>
        <View style={s.cardTop}><View style={s.videoIcon}><Ionicons name="play" size={22} color="#FFFFFF" /></View><View style={{ flex: 1, gap: 5 }}>
          <Text style={[s.name, { color: palette.text }]}>{video.title}</Text>
          <Text style={[s.meta, { color: palette.muted }]}>{video.category} · {video.coverage === 'Specific muscle group' ? video.muscle : 'Full workout'} · {video.platform}</Text>
        </View></View>
        <View style={s.actions}>
          <TouchableOpacity accessibilityRole="link" onPress={() => { void Linking.openURL(video.url).catch(() => setError('Could not open this video link.')); }} style={[s.action, { backgroundColor: palette.accent }]}>
            <Ionicons name="open-outline" size={17} color="#FFFFFF" /><Text style={s.actionText}>Open video</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remove ${video.title}`} onPress={() => confirmDelete(video)} style={[s.remove, { borderColor: palette.border }]}><Ionicons name="trash-outline" size={19} color={palette.muted} /></TouchableOpacity>
        </View>
      </View>)}
      {!loading && !shown.length && <View style={[s.empty, { backgroundColor: palette.card, borderColor: palette.border }]}>
        <Ionicons name="videocam-outline" size={34} color={palette.accent} />
        <Text style={[s.name, { color: palette.text }]}>{videos.length ? 'No videos in this group yet' : 'Your workout video library is empty'}</Text>
        <Text style={[s.meta, { color: palette.muted }]}>Share a public workout video to SpiceStrong and choose the Workout tab to add it.</Text>
        <TouchableOpacity accessibilityRole="button" onPress={() => router.push('/screens/SocialRecipeImportScreen')} style={[s.action, { backgroundColor: palette.accent, marginTop: 6 }]}><Ionicons name="add" size={20} color="#FFFFFF" /><Text style={s.actionText}>Import a workout video</Text></TouchableOpacity>
      </View>}
    </ScrollView>
  </View>;
}

const s = StyleSheet.create({
  screen: { flex: 1 }, header: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14 }, icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }, title: { flex: 1, fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, fontWeight: '700' },
  content: { padding: 16, gap: 14 }, libraryCover: { width: '100%', height: 150, borderRadius: 18 }, intro: { fontFamily: Typography.fontFamily, fontSize: Typography.label, lineHeight: 21 }, filters: { flexDirection: 'row', gap: 8, paddingVertical: 2 }, filter: { minHeight: 42, borderWidth: 1, borderRadius: 22, paddingHorizontal: 14, justifyContent: 'center' },
  thumbnailWrap: { height: 180, borderRadius: 14, overflow: 'hidden', backgroundColor: '#35251D' }, thumbnailPlay: { position: 'absolute', left: 12, bottom: 12, width: 40, height: 40, borderRadius: 20, backgroundColor: '#A94724', alignItems: 'center', justifyContent: 'center' },
  card: { borderWidth: 1, borderRadius: 18, padding: 14, gap: 12 }, cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 }, videoIcon: { width: 48, height: 48, borderRadius: 14, backgroundColor: '#B11D24', alignItems: 'center', justifyContent: 'center' }, name: { fontFamily: Typography.fontFamily, fontSize: Typography.label, fontWeight: '700', lineHeight: 21 }, meta: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, lineHeight: 18 }, actions: { flexDirection: 'row', alignItems: 'center', gap: 10 }, action: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, minHeight: 44, borderRadius: 13, paddingHorizontal: 14 }, actionText: { color: '#FFFFFF', fontFamily: Typography.fontFamily, fontWeight: '700' }, remove: { width: 44, height: 44, borderWidth: 1, borderRadius: 13, alignItems: 'center', justifyContent: 'center' }, empty: { alignItems: 'center', gap: 10, padding: 20, borderWidth: 1, borderRadius: 18 },
});
