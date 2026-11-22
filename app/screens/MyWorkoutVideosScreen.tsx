import { Typography } from '@/src/theme/typography';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { HomeButton } from '@/components/HomeButton';
import { useAuth } from '@/src/auth/AuthProvider';
import { useAppTheme } from '@/src/theme/AppTheme';
import { getSavedWorkoutVideos, isNonMuscleWorkoutVideoCategory, musclesForWorkoutCategory, removeSavedWorkoutVideo, WORKOUT_VIDEO_CATEGORIES, type SavedWorkoutVideo, type WorkoutVideoCategory } from '@/services/workoutVideoLibraryService';
import { describeWorkoutVideoReference, getWorkoutVideoPreview } from '@/services/workoutVideoPreview';

export default function MyWorkoutVideosScreen() {
  const owner = useAuth().session?.user.id;
  const { category: importedCategory } = useLocalSearchParams<{ category?: string }>();
  const router = useRouter(); const insets = useSafeAreaInsets(); const { theme } = useAppTheme();
  const light = theme === 'performance';
  const palette = { bg: light ? '#FFFFFF' : '#0D0B09', card: light ? '#F3F6FA' : '#1D1814', text: light ? '#172334' : '#F8F1E8', muted: light ? '#65758A' : '#D8C8B8', accent: light ? '#1664D9' : '#A94724', border: light ? '#D7E0EC' : '#49382D' };
  const [videos, setVideos] = useState<SavedWorkoutVideo[]>([]);
  const [categories, setCategories] = useState<WorkoutVideoCategory[]>(['Full body']);
  const [muscles, setMuscles] = useState<string[]>([]);
  const [draftCategories, setDraftCategories] = useState<WorkoutVideoCategory[]>(['Full body']);
  const [draftMuscles, setDraftMuscles] = useState<string[]>([]);
  const [filterOpen, setFilterOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [failedThumbnails, setFailedThumbnails] = useState<Set<string>>(new Set());
  const [libraryCoverFailed, setLibraryCoverFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  useEffect(() => {
    if (typeof importedCategory !== 'string' || !WORKOUT_VIDEO_CATEGORIES.includes(importedCategory as WorkoutVideoCategory)) return;
    const selected = importedCategory as WorkoutVideoCategory;
    setCategories([selected]); setDraftCategories([selected]); setMuscles([]); setDraftMuscles([]); setSearch('');
  }, [importedCategory]);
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
  const query = search.trim().toLocaleLowerCase();
  const shown = videos.filter(video => (categories.includes(video.category as WorkoutVideoCategory) || (video.category === 'Core / Abs' && (categories.includes('Core') || categories.includes('Abs'))))
    && (isNonMuscleWorkoutVideoCategory(video.category) || !muscles.length || (video.coverage === 'Specific muscle group' && !!video.muscle && muscles.includes(video.muscle)))
    && (!query || `${video.title} ${video.category} ${video.muscle ?? ''} ${video.platform}`.toLocaleLowerCase().includes(query)));
  const toggleDraftMuscle = (value: string) => setDraftMuscles(current => current.includes(value) ? current.filter(item => item !== value) : [...current, value]);
  const toggleDraftCategory = (value: WorkoutVideoCategory) => {
    const next = draftCategories.includes(value)
      ? draftCategories.length > 1 ? draftCategories.filter(item => item !== value) : draftCategories
      : [...draftCategories, value];
    setDraftCategories(next);
    const allowedMuscles = new Set(next.flatMap(musclesForWorkoutCategory));
    setDraftMuscles(current => current.filter(item => allowedMuscles.has(item)));
  };
  const draftMuscleOptions = [...new Set(draftCategories.flatMap(musclesForWorkoutCategory))];
  const applyFilters = () => { setCategories(draftCategories); setMuscles(draftMuscles); setFilterOpen(false); };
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
      <View style={[s.libraryCover, { backgroundColor: light ? '#29384D' : '#27150F' }]}>
        {!libraryCoverFailed
          ? <Image source={require('@/assets/images/workouts/optimized/my-workouts-cover.jpg')} style={StyleSheet.absoluteFillObject} contentFit="cover" cachePolicy="memory-disk" onError={() => setLibraryCoverFailed(true)} />
          : <View style={s.coverFallback}><Ionicons name="barbell-outline" size={54} color="#F5A26D" /><Text style={s.coverFallbackText}>SPICESTRONG WORKOUTS</Text></View>}
        <LinearGradient pointerEvents="none" colors={['rgba(12,8,6,0.02)', 'rgba(12,8,6,0.72)']} style={StyleSheet.absoluteFillObject} />
        <Text style={s.coverTitle}>MY VIDEO LIBRARY</Text>
      </View>
      <Text style={[s.intro, { color: palette.muted }]}>Your saved workouts, organized by focus.</Text>
      <View style={[s.searchRow, { borderColor: palette.border, backgroundColor: palette.card }]}>
        <Ionicons name="search" size={20} color={palette.muted} />
        <TextInput accessibilityLabel="Search my video library" value={search} onChangeText={setSearch} placeholder="Search videos or muscle groups" placeholderTextColor={palette.muted} returnKeyType="search" style={[s.search, { color: palette.text }]} />
        {!!search && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Clear video search" onPress={() => setSearch('')}><Ionicons name="close-circle" size={19} color={palette.muted} /></TouchableOpacity>}
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Open video filters, ${categories.join(', ')} selected${muscles.length ? `, ${muscles.length} muscle groups` : ''}`}
          onPress={() => { setDraftCategories(categories); setDraftMuscles(muscles); setFilterOpen(true); }} style={[s.filterButton, { borderColor: palette.border }]}>
          <Ionicons name="filter-outline" size={21} color={palette.accent} />
          {(categories.length !== 1 || categories[0] !== 'Full body' || muscles.length > 0) && <View style={[s.filterDot, { backgroundColor: palette.accent }]} />}
        </TouchableOpacity>
      </View>
      {!!error && <Text accessibilityRole="alert" style={{ color: palette.accent, marginVertical: 12 }}>{error}</Text>}
      {!loading && <Text style={[s.resultCount, { color: palette.muted }]}>{shown.length} video{shown.length === 1 ? '' : 's'} · {categories.length === 1 ? categories[0] : `${categories.length} workout types`}</Text>}
      {loading ? <ActivityIndicator color={palette.accent} style={{ marginTop: 36 }} /> : shown.map(video => <View key={video.id} style={[s.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
        <TouchableOpacity accessibilityRole="link" accessibilityLabel={`Open ${video.title} on ${video.platform}`} onPress={() => { void Linking.openURL(video.url).catch(() => setError('Could not open this video link.')); }} style={s.thumbnailWrap}>
          {thumbnails[video.id] && !failedThumbnails.has(video.id)
            ? <Image source={{ uri: thumbnails[video.id] }} style={StyleSheet.absoluteFillObject} contentFit="cover" cachePolicy="memory-disk" onError={() => setFailedThumbnails(current => new Set(current).add(video.id))} />
            : <View style={[s.thumbnailPlaceholder, { backgroundColor: light ? '#E8EEF6' : '#30251F' }]}>
              <Ionicons name="videocam-outline" size={34} color={palette.accent} />
              <Text style={[s.thumbnailPlaceholderText, { color: palette.muted }]}>{failedThumbnails.has(video.id) ? 'Preview unavailable' : `${video.platform} video`}</Text>
            </View>}
          {!!thumbnails[video.id] && !failedThumbnails.has(video.id) && <View style={s.thumbnailPlay}><Ionicons name="play" size={20} color="#FFFFFF" /></View>}
        </TouchableOpacity>
        <View style={s.cardDetails}>
          <Text style={[s.name, { color: palette.text }]} numberOfLines={3}>{video.title}</Text>
          <Text style={[s.meta, { color: palette.muted }]} numberOfLines={2}>{video.category}{!isNonMuscleWorkoutVideoCategory(video.category) ? ` · ${video.coverage === 'Specific muscle group' ? video.muscle : 'Full workout'}` : ''}</Text>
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
    <Modal visible={filterOpen} transparent animationType="slide" onRequestClose={() => setFilterOpen(false)}>
      <View style={s.filterBackdrop}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close filters" activeOpacity={1} onPress={() => setFilterOpen(false)} style={StyleSheet.absoluteFillObject} />
        <View style={[s.filterSheet, { backgroundColor: palette.bg, paddingBottom: insets.bottom + 18 }]}>
          <View style={s.filterHeader}><Text style={[s.filterTitle, { color: palette.text }]}>Filter videos</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel="Close filters" onPress={() => setFilterOpen(false)} style={s.closeFilter}><Ionicons name="close" size={23} color={palette.text} /></TouchableOpacity></View>
          <ScrollView contentContainerStyle={s.filterContent}>
            <Text style={[s.filterSection, { color: palette.text }]}>Workout type</Text>
            <Text style={[s.filterHelp, { color: palette.muted }]}>Choose one or more.</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>
              {WORKOUT_VIDEO_CATEGORIES.map(option => {
                const checked = draftCategories.includes(option);
                return <TouchableOpacity key={option} accessibilityRole="checkbox" accessibilityState={{ checked }}
                  onPress={() => toggleDraftCategory(option)} style={[s.choiceChip, { backgroundColor: checked ? palette.accent : palette.card, borderColor: checked ? palette.accent : palette.border }]}>
                  <Text style={[s.choiceChipText, { color: checked ? '#FFFFFF' : palette.text }]}>{option}</Text>
                </TouchableOpacity>;
              })}
            </ScrollView>
            {!!draftMuscleOptions.length && <>
              <View style={s.muscleFilterHeading}><Text style={[s.filterSection, { color: palette.text }]}>Muscle groups</Text>
                {!!draftMuscles.length && <TouchableOpacity accessibilityRole="button" onPress={() => setDraftMuscles([])}><Text style={{ color: palette.accent, fontWeight: '700' }}>Clear</Text></TouchableOpacity>}
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>
              {draftMuscleOptions.map(option => {
                const checked = draftMuscles.includes(option);
                return <TouchableOpacity key={option} accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={() => toggleDraftMuscle(option)} style={[s.choiceChip, { backgroundColor: checked ? palette.accent : palette.card, borderColor: checked ? palette.accent : palette.border }]}>
                  <Text style={[s.choiceChipText, { color: checked ? '#FFFFFF' : palette.text }]}>{option}</Text>
                </TouchableOpacity>;
              })}
              </ScrollView>
              <Text style={[s.filterHelp, { color: palette.muted }]}>Leave muscle groups unchecked to include every video in this workout type.</Text>
            </>}
          </ScrollView>
          <TouchableOpacity accessibilityRole="button" onPress={applyFilters} style={[s.applyFilter, { backgroundColor: palette.accent }]}><Text style={s.applyFilterText}>Show videos</Text></TouchableOpacity>
        </View>
      </View>
    </Modal>
  </View>;
}

const s = StyleSheet.create({
  screen: { flex: 1 }, header: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14 }, icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }, title: { flex: 1, fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, fontWeight: '700' },
  content: { padding: 16, gap: 14 }, libraryCover: { width: '100%', height: 150, borderRadius: 18, overflow: 'hidden', justifyContent: 'flex-end' }, coverTitle: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 16, fontWeight: '900', letterSpacing: 1.2, padding: 14, textShadowColor: 'rgba(0,0,0,0.65)', textShadowRadius: 5 }, coverFallback: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: 8 }, coverFallbackText: { color: '#FFFFFF', fontFamily: Typography.fontFamily, fontWeight: '900', letterSpacing: 1.2 }, intro: { fontFamily: Typography.fontFamily, fontSize: Typography.label, lineHeight: 21 }, searchRow: { minHeight: 48, borderRadius: 14, borderWidth: 1, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 9 }, search: { flex: 1, minWidth: 0, fontFamily: Typography.fontFamily, fontSize: Typography.body, paddingVertical: 8 }, filterButton: { width: 42, height: 42, borderWidth: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }, filterDot: { position: 'absolute', right: 4, top: 4, width: 7, height: 7, borderRadius: 4 }, resultCount: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, fontWeight: '600' },
  card: { minHeight: 164, borderWidth: 1, borderRadius: 18, overflow: 'hidden', flexDirection: 'row' }, thumbnailWrap: { width: '40%', minHeight: 164, overflow: 'hidden', backgroundColor: '#35251D' }, thumbnailPlaceholder: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 10 }, thumbnailPlaceholderText: { fontFamily: Typography.fontFamily, fontSize: 11, fontWeight: '700', textAlign: 'center' }, thumbnailPlay: { position: 'absolute', left: 10, bottom: 10, width: 38, height: 38, borderRadius: 19, backgroundColor: '#A94724', alignItems: 'center', justifyContent: 'center' }, cardDetails: { flex: 1, minWidth: 0, padding: 12, gap: 7, justifyContent: 'center' }, name: { fontFamily: Typography.fontFamily, fontSize: Typography.label, fontWeight: '800', lineHeight: 21 }, meta: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, lineHeight: 18 }, platform: { fontFamily: Typography.fontFamily, fontSize: 11, fontWeight: '600' }, actions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 }, action: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 38, borderRadius: 12, paddingHorizontal: 12 }, actionText: { color: '#FFFFFF', fontFamily: Typography.fontFamily, fontWeight: '700' }, remove: { width: 40, height: 40, borderWidth: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }, empty: { alignItems: 'center', gap: 10, padding: 20, borderWidth: 1, borderRadius: 18 },
  filterBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.48)' }, filterSheet: { maxHeight: '90%', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingTop: 12 }, filterHeader: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, filterTitle: { fontFamily: Typography.fontFamily, fontSize: 21, fontWeight: '800' }, closeFilter: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' }, filterContent: { paddingBottom: 16 }, filterSection: { fontFamily: Typography.fontFamily, fontSize: 16, fontWeight: '800', marginTop: 12, marginBottom: 5 }, chipRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, paddingRight: 18 }, choiceChip: { minHeight: 42, borderRadius: 22, borderWidth: 1, paddingHorizontal: 15, alignItems: 'center', justifyContent: 'center' }, choiceChipText: { fontFamily: Typography.fontFamily, fontSize: 14, fontWeight: '700' }, muscleFilterHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }, filterHelp: { fontFamily: Typography.fontFamily, fontSize: 12, lineHeight: 18, marginTop: 8 }, applyFilter: { minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' }, applyFilterText: { color: '#FFFFFF', fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '800' },
});
