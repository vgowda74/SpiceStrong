import { Typography } from '@/src/theme/typography';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Linking, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { HomeButton } from '@/components/HomeButton';
import { useAuth } from '@/src/auth/AuthProvider';
import { useAppTheme } from '@/src/theme/AppTheme';
import { getSavedWorkoutVideos, removeSavedWorkoutVideo, WORKOUT_VIDEO_CATEGORIES, type SavedWorkoutVideo, type WorkoutVideoCategory } from '@/services/workoutVideoLibraryService';
import { describeWorkoutVideoReference, getWorkoutVideoPreview } from '@/services/workoutVideoPreview';
import { WORKOUT_MUSCLE_IMAGES, workoutMuscleImageKey } from '@/src/workouts/muscleImages';

const CATEGORY_PREVIEW_MUSCLE: Record<WorkoutVideoCategory, string> = {
  'Full body': 'Full body', 'Upper body': 'Chest', 'Lower body': 'Quads',
  'Core / Abs': 'Abs', 'Warm-up': 'Full body', 'Cool-down': 'Full body',
};

export default function MyWorkoutVideosScreen() {
  const owner = useAuth().session?.user.id;
  const router = useRouter(); const insets = useSafeAreaInsets(); const { theme } = useAppTheme();
  const light = theme === 'performance';
  const palette = { bg: light ? '#FFFFFF' : '#0D0B09', card: light ? '#F3F6FA' : '#1D1814', text: light ? '#172334' : '#F8F1E8', muted: light ? '#65758A' : '#D8C8B8', accent: light ? '#1664D9' : '#A94724', border: light ? '#D7E0EC' : '#49382D' };
  const [videos, setVideos] = useState<SavedWorkoutVideo[]>([]);
  const [category, setCategory] = useState<WorkoutVideoCategory | 'All'>('All');
  const [muscle, setMuscle] = useState('All');
  const [search, setSearch] = useState('');
  const [failedThumbnails, setFailedThumbnails] = useState<Set<string>>(new Set());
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
  const query = search.trim().toLocaleLowerCase();
  const shown = videos.filter(video => (category === 'All' || video.category === category)
    && (muscle === 'All' || (video.coverage === 'Specific muscle group' && video.muscle === muscle))
    && (!query || `${video.title} ${video.category} ${video.muscle ?? ''} ${video.platform}`.toLocaleLowerCase().includes(query)));
  const confirmDelete = (video: SavedWorkoutVideo) => Alert.alert('Remove this video?', `“${video.title}” will be removed from My Video Library.`, [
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
      <Text style={[s.title, { color: palette.text }]}>My Video Library</Text><HomeButton />
    </View>
    <ScrollView contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 28 }]}>
      <Image source={require('@/assets/images/workouts/my-workouts-cover.png')} style={s.libraryCover} contentFit="cover" cachePolicy="memory-disk" />
      <Text style={[s.intro, { color: palette.muted }]}>Your saved workouts, organized by focus.</Text>
      <View style={[s.searchRow, { borderColor: palette.border, backgroundColor: palette.card }]}>
        <Ionicons name="search" size={20} color={palette.muted} />
        <TextInput accessibilityLabel="Search my video library" value={search} onChangeText={setSearch} placeholder="Search videos or muscle groups" placeholderTextColor={palette.muted} returnKeyType="search" style={[s.search, { color: palette.text }]} />
        {!!search && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Clear video search" onPress={() => setSearch('')}><Ionicons name="close-circle" size={19} color={palette.muted} /></TouchableOpacity>}
      </View>
      <Text style={[s.filterLabel, { color: palette.muted }]}>Filter by workout type</Text>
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
      {!loading && <Text style={[s.resultCount, { color: palette.muted }]}>{shown.length} video{shown.length === 1 ? '' : 's'}{category !== 'All' ? ` · ${category}` : ''}</Text>}
      {loading ? <ActivityIndicator color={palette.accent} style={{ marginTop: 36 }} /> : shown.map(video => <View key={video.id} style={[s.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
        <TouchableOpacity accessibilityRole="link" accessibilityLabel={`Open ${video.title} on ${video.platform}`} onPress={() => { void Linking.openURL(video.url).catch(() => setError('Could not open this video link.')); }} style={s.thumbnailWrap}>
          {thumbnails[video.id] && !failedThumbnails.has(video.id)
            ? <Image source={{ uri: thumbnails[video.id] }} style={StyleSheet.absoluteFillObject} contentFit="cover" cachePolicy="memory-disk" onError={() => setFailedThumbnails(current => new Set(current).add(video.id))} />
            : <Image source={WORKOUT_MUSCLE_IMAGES[workoutMuscleImageKey(video.coverage === 'Specific muscle group'
              ? video.muscle ?? 'Full body' : CATEGORY_PREVIEW_MUSCLE[video.category])]} style={StyleSheet.absoluteFillObject} contentFit="cover" cachePolicy="memory-disk" />}
          <View style={s.thumbnailPlay}><Ionicons name="play" size={20} color="#FFFFFF" /></View>
        </TouchableOpacity>
        <View style={s.cardDetails}>
          <Text style={[s.name, { color: palette.text }]} numberOfLines={3}>{video.title}</Text>
          <Text style={[s.meta, { color: palette.muted }]} numberOfLines={2}>{video.category} · {video.coverage === 'Specific muscle group' ? video.muscle : 'Full workout'}</Text>
          <Text style={[s.platform, { color: palette.muted }]}>Watch on {video.platform}</Text>
          <View style={s.actions}>
            <TouchableOpacity accessibilityRole="link" onPress={() => { void Linking.openURL(video.url).catch(() => setError('Could not open this video link.')); }} style={[s.action, { backgroundColor: palette.accent }]}>
              <Ionicons name="open-outline" size={17} color="#FFFFFF" /><Text style={s.actionText}>Open</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remove ${video.title}`} onPress={() => confirmDelete(video)} style={[s.remove, { borderColor: palette.border }]}><Ionicons name="trash-outline" size={19} color={palette.muted} /></TouchableOpacity>
          </View>
        </View>
      </View>)}
      {!loading && !shown.length && <View style={[s.empty, { backgroundColor: palette.card, borderColor: palette.border }]}>
        <Ionicons name="videocam-outline" size={34} color={palette.accent} />
        <Text style={[s.name, { color: palette.text }]}>{videos.length ? 'No videos in this group yet' : 'My Video Library is empty'}</Text>
        <Text style={[s.meta, { color: palette.muted }]}>Share a public workout video to SpiceStrong and choose the Workout tab to add it.</Text>
        <TouchableOpacity accessibilityRole="button" onPress={() => router.push('/screens/SocialRecipeImportScreen')} style={[s.action, { backgroundColor: palette.accent, marginTop: 6 }]}><Ionicons name="add" size={20} color="#FFFFFF" /><Text style={s.actionText}>Import a workout video</Text></TouchableOpacity>
      </View>}
    </ScrollView>
  </View>;
}

const s = StyleSheet.create({
  screen: { flex: 1 }, header: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14 }, icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }, title: { flex: 1, fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, fontWeight: '700' },
  content: { padding: 16, gap: 14 }, libraryCover: { width: '100%', height: 150, borderRadius: 18 }, intro: { fontFamily: Typography.fontFamily, fontSize: Typography.label, lineHeight: 21 }, searchRow: { minHeight: 48, borderRadius: 14, borderWidth: 1, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 9 }, search: { flex: 1, minWidth: 0, fontFamily: Typography.fontFamily, fontSize: Typography.body, paddingVertical: 8 }, filterLabel: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, fontWeight: '700', marginBottom: -8 }, filters: { flexDirection: 'row', gap: 8, paddingVertical: 2 }, filter: { minHeight: 42, borderWidth: 1, borderRadius: 22, paddingHorizontal: 14, justifyContent: 'center' }, resultCount: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, fontWeight: '600' },
  card: { minHeight: 164, borderWidth: 1, borderRadius: 18, overflow: 'hidden', flexDirection: 'row' }, thumbnailWrap: { width: '40%', minHeight: 164, overflow: 'hidden', backgroundColor: '#35251D' }, thumbnailPlay: { position: 'absolute', left: 10, bottom: 10, width: 38, height: 38, borderRadius: 19, backgroundColor: '#A94724', alignItems: 'center', justifyContent: 'center' }, cardDetails: { flex: 1, minWidth: 0, padding: 12, gap: 7, justifyContent: 'center' }, name: { fontFamily: Typography.fontFamily, fontSize: Typography.label, fontWeight: '800', lineHeight: 21 }, meta: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, lineHeight: 18 }, platform: { fontFamily: Typography.fontFamily, fontSize: 11, fontWeight: '600' }, actions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 }, action: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 38, borderRadius: 12, paddingHorizontal: 12 }, actionText: { color: '#FFFFFF', fontFamily: Typography.fontFamily, fontWeight: '700' }, remove: { width: 40, height: 40, borderWidth: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }, empty: { alignItems: 'center', gap: 10, padding: 20, borderWidth: 1, borderRadius: 18 },
});
