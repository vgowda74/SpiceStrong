import { Typography } from '@/src/theme/typography';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, FlatList, Keyboard, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { HomeButton } from '@/components/HomeButton';
import { useAppTheme } from '@/src/theme/AppTheme';
import { WORKOUTS, workoutGroups, type WorkoutCategory, type WorkoutFilters } from '@/src/data/workouts';
import { CURATED_WORKOUTS, filterCuratedWorkouts as filterCatalogWorkouts, workoutUrl, type CuratedWorkout } from '@/src/data/curatedWorkouts';
import { WorkoutButton } from '@/components/workouts/WorkoutUi';
import { WorkoutWeekdayPicker } from '@/components/workouts/WorkoutWeekdayPicker';
import { useAuth } from '@/src/auth/AuthProvider';
import { getScheduledWorkoutVideos, removeCuratedWorkoutFromExplore, scheduleCuratedWorkout } from '@/services/workoutCalendarService';
import { getHiddenWorkoutVideoIds } from '@/services/workoutExploreVisibilityService';
import type { ScheduledWorkoutVideo } from '@/src/workouts/calendar';

export default function DiscoverWorkoutsScreen() {
  return <WorkoutDiscovery />;
}

export function WorkoutDiscovery({ title = 'Explore Workouts' }: { title?: string }) {
  const owner = useAuth().session?.user.id;
  return <WorkoutDiscoveryContent key={owner ?? 'signed-out'} owner={owner} title={title} />;
}

const EXPLORE_WORKOUT_CARDS = [
  // Meditation and Yoga lead discovery. Keep the legacy cardio catalog for
  // existing scheduled videos; only its Explore tile is replaced.
  ...WORKOUTS.filter(item => item.id !== 'running' && item.id !== 'cardio'),
  { id: 'my-workouts', name: 'My Video Library', icon: '🎬', description: 'Your saved workout video library' },
];

function WorkoutDiscoveryContent({ owner, title }: { owner: string | undefined; title: string }) {
  const router = useRouter(); const insets = useSafeAreaInsets(); const { theme } = useAppTheme();
  const { day } = useLocalSearchParams<{ day?: string }>();
  const requestedDay = typeof day === 'string' && /^[0-6]$/.test(day) ? Number(day) : null;
  const light = theme === 'performance';
  const p = { bg: light ? '#FFFFFF' : '#0D0B09', card: light ? '#F3F6FA' : '#1D1814', ink: light ? '#172334' : '#F8F1E8', muted: light ? '#65758A' : '#D8C8B8', accent: light ? '#1664D9' : '#A94724', border: light ? '#D7E0EC' : '#49382D' };
  const [category, setCategory] = useState<WorkoutCategory | null>(null);
  const [search, setSearch] = useState(''); const [filters, setFilters] = useState<WorkoutFilters>({});
  const [draft, setDraft] = useState<WorkoutFilters>({}); const [filterOpen, setFilterOpen] = useState(false);
  const [error, setError] = useState('');
  const [failedImages, setFailedImages] = useState<Set<string>>(new Set());
  const [libraryCoverFailed, setLibraryCoverFailed] = useState(false);
  const [gridWidth, setGridWidth] = useState(0);
  const [scheduled, setScheduled] = useState<Map<string, ScheduledWorkoutVideo>>(new Map());
  const [hiddenVideos, setHiddenVideos] = useState<Set<string> | null>(null);
  const [removingVideo, setRemovingVideo] = useState<string | null>(null);
  const [schedulesReady, setSchedulesReady] = useState(false);
  const [loadingSchedules, setLoadingSchedules] = useState(false);
  const [scheduleVideo, setScheduleVideo] = useState<CuratedWorkout | null>(null);
  const [selectedDays, setSelectedDays] = useState<number[]>([]);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [scheduleError, setScheduleError] = useState('');
  const scheduleLock = useRef(false);
  const removeLock = useRef(false);
  const loadRevision = useRef(0);
  const mounted = useRef(true);
  const pendingSchedules = useRef<Promise<ScheduledWorkoutVideo[]> | null>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const readSchedules = useCallback(() => {
    if (!owner) return Promise.reject(new Error('Sign in to schedule your workouts.'));
    if (pendingSchedules.current) return pendingSchedules.current;
    const request = getScheduledWorkoutVideos(owner);
    pendingSchedules.current = request;
    const release = () => { if (pendingSchedules.current === request) pendingSchedules.current = null; };
    void request.then(release, release);
    return request;
  }, [owner]);
  const loadExplore = useCallback(async () => {
    const revision = ++loadRevision.current;
    setSchedulesReady(false);
    setLoadingSchedules(true);
    setHiddenVideos(null);
    setError('');
    try {
      const [items, hidden] = owner
        ? await Promise.all([readSchedules(), getHiddenWorkoutVideoIds(owner)])
        : [[], new Set<string>()] as const;
      if (!mounted.current || revision !== loadRevision.current) return;
      setScheduled(new Map(items.filter(item => !hidden.has(item.videoId)).map(item => [item.videoId, item])));
      setHiddenVideos(hidden); setSchedulesReady(true);
    } catch {
      if (mounted.current && revision === loadRevision.current) setError('Could not load your workout collection. Please try again.');
    } finally {
      if (mounted.current && revision === loadRevision.current) setLoadingSchedules(false);
    }
  }, [owner, readSchedules]);
  useFocusEffect(useCallback(() => {
    void loadExplore();
    return () => { loadRevision.current += 1; };
  }, [loadExplore]));
  useFocusEffect(useCallback(() => {
    if (!category) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      setCategory(null); setSearch(''); setFilters({}); setError(''); return true;
    });
    return () => listener.remove();
  }, [category]));
  const openSchedule = async (video: CuratedWorkout) => {
    if (removeLock.current || scheduleLock.current || !owner) return;
    Keyboard.dismiss(); setError(''); setScheduleError('');
    try {
      let saved = scheduled.get(video.id);
      if (!schedulesReady) {
        setLoadingSchedules(true);
        const items = await readSchedules();
        if (!mounted.current) return;
        setScheduled(new Map(items.map(item => [item.videoId, item]))); setSchedulesReady(true);
        saved = items.find(item => item.videoId === video.id);
      }
      if (mounted.current) { setSelectedDays(saved?.weekdays.slice() ?? [requestedDay ?? new Date().getDay()]); setScheduleVideo(video); }
    } catch (failure) {
      if (mounted.current) setError(failure instanceof Error ? failure.message : 'Could not load scheduled days. Please try again.');
    } finally { if (mounted.current) setLoadingSchedules(false); }
  };
  const closeSchedule = () => { if (!scheduleLock.current) setScheduleVideo(null); };
  const saveSchedule = async () => {
    if (!owner || !scheduleVideo || scheduleLock.current || removeLock.current || !selectedDays.length) return;
    scheduleLock.current = true; setSavingSchedule(true); setScheduleError('');
    try {
      const entry = await scheduleCuratedWorkout(owner, scheduleVideo.id, selectedDays);
      if (!mounted.current) return;
      setScheduled(previous => new Map(previous).set(entry.videoId, entry));
      setScheduleVideo(null);
      router.dismissTo({ pathname: '/screens/WorkoutPlannerScreen', params: { day: String(selectedDays[0]), selection: String(Date.now()) } });
    } catch (failure) {
      if (mounted.current) setScheduleError(failure instanceof Error ? failure.message : 'Could not save your workout days. Please try again.');
    } finally {
      scheduleLock.current = false;
      if (mounted.current) setSavingSchedule(false);
    }
  };
  const releaseRemoval = () => {
    removeLock.current = false;
    if (mounted.current) setRemovingVideo(null);
  };
  const removeVideo = async (video: CuratedWorkout) => {
    if (!owner || !mounted.current) { releaseRemoval(); return; }
    try {
      await removeCuratedWorkoutFromExplore(owner, video.id);
      if (!mounted.current) return;
      // A read started before this deletion must not bring the card back.
      loadRevision.current += 1;
      setHiddenVideos(previous => new Set(previous ?? hiddenVideos ?? []).add(video.id));
      setScheduled(previous => { const next = new Map(previous); next.delete(video.id); return next; });
      setLoadingSchedules(false);
      setSchedulesReady(true);
    } catch {
      if (mounted.current) {
        // Refresh both stores after an interrupted write so a retry is truthful.
        await loadExplore();
        if (mounted.current) setError('Could not finish removing this video. Please try again.');
      }
    } finally { releaseRemoval(); }
  };
  const confirmRemoval = async (video: CuratedWorkout) => {
    if (!owner || removeLock.current || scheduleLock.current || loadingSchedules) return;
    removeLock.current = true; setRemovingVideo(video.id); setError(''); Keyboard.dismiss();
    try {
      const items = await getScheduledWorkoutVideos(owner);
      if (!mounted.current) { releaseRemoval(); return; }
      const entry = items.find(item => item.videoId === video.id);
      setScheduled(new Map(items.map(item => [item.videoId, item])));
      const message = entry
        ? `“${video.title}” is currently scheduled on ${entry.weekdays.length} ${entry.weekdays.length === 1 ? 'day' : 'days'} each week. Remove it from Explore Workouts and every day in your schedule?`
        : `Remove “${video.title}” from Explore Workouts and any scheduled days?`;
      Alert.alert('Remove this workout video?', `${message}\n\nCompleted workout history will be kept.`, [
        { text: 'Cancel', style: 'cancel', onPress: releaseRemoval },
        { text: 'Remove video', style: 'destructive', onPress: () => { void removeVideo(video); } },
      ], { cancelable: false });
    } catch {
      if (mounted.current) setError('Could not check this video’s schedule. Please try again.');
      releaseRemoval();
    }
  };
  // Keep the eight discovery tiles in equal-width columns.
  const cardWidth = gridWidth > 0 ? (gridWidth - 12) / 2 : '47%';
  const text = { color: p.ink }; const panel = { backgroundColor: p.card, borderColor: p.border };
  const openUrl = async (url: string) => { try { await Linking.openURL(url); } catch { setError('Could not open this resource. Please try again.'); } };
  const videoVisible = (video: CuratedWorkout) => hiddenVideos !== null && !hiddenVideos.has(video.id);
  const filterCuratedWorkouts = (categoryId: WorkoutCategory['id'], query: string, choices: WorkoutFilters) =>
    filterCatalogWorkouts(categoryId, query, choices).filter(videoVisible);
  const shown = category ? filterCuratedWorkouts(category.id, search, filters) : [];
  const actionsDisabled = !owner || loadingSchedules || savingSchedule || removingVideo !== null || hiddenVideos === null;
  const availableGroups = category ? Object.entries(workoutGroups(category)).reduce<Record<string, readonly string[]>>((groups, [group, options]) => {
    const available = options.filter(option => filterCuratedWorkouts(category.id, '', { [group]: [option] }).length > 0);
    if (available.length) groups[group] = available;
    return groups;
  }, {}) : {};
  const activeCount = Object.values(filters).reduce((sum, values) => sum + values.length, 0);
  const back = () => { setError(''); if (category) { setCategory(null); setSearch(''); setFilters({}); } else router.back(); };
  return <View style={[s.screen, { backgroundColor: p.bg, paddingTop: insets.top }]}>
    <View style={s.header}><TouchableOpacity accessibilityLabel="Back" accessibilityRole="button" onPress={back} style={s.icon}><Ionicons name="arrow-back" size={26} color={p.ink} /></TouchableOpacity><Text style={[s.title, text]}>{category?.name ?? title}</Text>
      {category && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Workout Planner"
        accessibilityHint="View your schedule and start or resume a workout"
        style={[s.icon, { borderRadius: 22, borderWidth: 1, borderColor: p.accent }]}
        onPress={() => router.dismissTo('/screens/WorkoutPlannerScreen')}>
        <MaterialCommunityIcons name="weight-lifter" size={27} color={p.accent} />
      </TouchableOpacity>}
      <HomeButton /></View>
    {!category ? <ScrollView contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 24 }]}>
      <Text style={[s.heading, text]}>How will you move or unwind today?</Text>
      <Text style={{ color: p.muted, marginBottom: 20 }}>Find a session, then use + to add it to your week.</Text>
      <View style={s.grid} onLayout={event => setGridWidth(event.nativeEvent.layout.width)}>
        {EXPLORE_WORKOUT_CARDS.map(item => {
        const cover = CURATED_WORKOUTS.find(video => video.category === item.id);
        return <TouchableOpacity key={item.id} accessibilityRole="button" accessibilityLabel={item.name} accessibilityHint={item.description} activeOpacity={0.8} onPress={() => item.id === 'my-workouts' ? router.push('/screens/MyWorkoutVideosScreen') : setCategory(item as WorkoutCategory)} style={[categoryStyles.card, { width: cardWidth, borderColor: p.border, backgroundColor: p.card }]}>
          {cover && !failedImages.has(cover.id) && <Image source={{ uri: `https://i.ytimg.com/vi/${cover.id}/hqdefault.jpg` }} contentFit="cover" cachePolicy="memory-disk" style={StyleSheet.absoluteFillObject} onError={() => setFailedImages(old => new Set(old).add(cover.id))} />}
          {item.id === 'my-workouts' && (libraryCoverFailed
            ? <View pointerEvents="none" style={[StyleSheet.absoluteFillObject, { alignItems: 'center', justifyContent: 'center', backgroundColor: p.card }]}><MaterialCommunityIcons name="weight-lifter" size={58} color={p.accent} /></View>
            : <Image source={require('@/assets/images/workouts/optimized/my-workouts-cover.jpg')} contentFit="cover" cachePolicy="memory-disk" style={StyleSheet.absoluteFillObject} onError={() => setLibraryCoverFailed(true)} />)}
          <LinearGradient pointerEvents="none" colors={item.id === 'my-workouts' ? ['rgba(232,93,38,0.16)', 'rgba(0,0,0,0.46)'] : ['rgba(0,0,0,0.02)', 'rgba(0,0,0,0.82)']} style={StyleSheet.absoluteFillObject} />
          <Text style={categoryStyles.label} numberOfLines={2}>{item.name}</Text>
        </TouchableOpacity>;
      })}</View>
    </ScrollView> : <>
      <View style={s.searchRow}><TextInput accessibilityLabel="Search workout videos" placeholder="Search workouts" placeholderTextColor={p.muted} value={search} onChangeText={setSearch} returnKeyType="search" style={[s.search, panel, text]} /><TouchableOpacity accessibilityRole="button" accessibilityLabel={`Open workout filters, ${activeCount} selected`} onPress={() => { setDraft(filters); setFilterOpen(true); }} style={[s.filter, panel]}><Ionicons name="filter-outline" size={22} color={p.accent} />{activeCount > 0 && <View style={[s.filterBadge, { backgroundColor: p.accent }]}><Text style={s.filterBadgeText}>{activeCount}</Text></View>}</TouchableOpacity></View>
      <Text style={[s.helper, { color: p.muted }]}>{hiddenVideos === null ? 'Loading your collection…' : `${shown.length} of ${CURATED_WORKOUTS.filter(item => item.category === category.id && videoVisible(item)).length} curated videos · Search this collection`}</Text>
      {!!error && <Text accessibilityRole="alert" style={[s.helper, { color: p.muted }]}>{error}</Text>}
      <FlatList key={category.id} data={shown} keyExtractor={item => item.id} contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 24 }]} renderItem={({ item }) => <View style={[s.video, panel]}><TouchableOpacity accessibilityRole="link" accessibilityLabel={`Play ${item.title} by ${item.creator} on YouTube`} onPress={() => { setError(''); void openUrl(workoutUrl(item.id)); }} style={s.videoLink}>
        <View style={s.photo}>
          {failedImages.has(item.id) ? <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="videocam-outline" size={32} color="#FFFFFF" /></View> : <Image source={{ uri: `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg` }} onError={() => setFailedImages(old => new Set(old).add(item.id))} style={StyleSheet.absoluteFillObject} contentFit="cover" cachePolicy="memory-disk" />}
          <View style={s.play}><Ionicons name="play" size={18} color="#FFFFFF" /><Text style={s.playText}>Play</Text></View>
        </View>
        <View style={s.details}>
          <Text numberOfLines={3} style={[s.videoTitle, text]}>{item.title}</Text>
          <Text numberOfLines={1} style={{ fontFamily: Typography.fontFamily, color: p.muted, fontSize: Typography.caption }}>{item.creator}</Text>
          <View style={badgeStyles.row}>
            {item.tags.filter(tag => ['Beginner', 'Intermediate', 'Advanced'].includes(tag)).map(level => <View key={level} style={[badgeStyles.badge, { backgroundColor: p.accent }]}><Text style={badgeStyles.label}>{level}</Text></View>)}
            {item.minutes !== null && <View accessibilityLabel={`Approximately ${item.minutes} minutes`} style={[badgeStyles.badge, { backgroundColor: p.accent }]}><Ionicons name="time-outline" size={13} color="#FFFFFF" /><Text style={badgeStyles.label}>~{item.minutes} min</Text></View>}
          </View>
          <Text numberOfLines={3} style={[s.caption, { color: p.muted }]}>{item.description}</Text>
          {item.practiceNote && <Text style={[s.caption, { color: p.muted }]}>{item.practiceNote}</Text>}
          <Text style={{ fontFamily: Typography.fontFamily, color: p.muted, fontSize: 11 }}>Watch on YouTube</Text>
        </View>
      </TouchableOpacity><View style={s.scheduleAction}><TouchableOpacity accessibilityRole="button" accessibilityLabel={`Schedule ${item.title}`}
        accessibilityHint="Choose the days this video appears in your workout schedule" accessibilityState={{ disabled: actionsDisabled }}
        disabled={actionsDisabled} onPress={() => { void openSchedule(item); }}
        style={[s.schedulePlus, { backgroundColor: p.accent, opacity: actionsDisabled ? 0.5 : 1 }]}>
        <Ionicons name="add" size={26} color="#FFFFFF" />
      </TouchableOpacity>{scheduled.has(item.id) && <Text style={[s.scheduledDays, { color: p.muted }]}>{scheduled.get(item.id)!.weekdays.length} {scheduled.get(item.id)!.weekdays.length === 1 ? 'day' : 'days'}</Text>}
      {item.sourceUrl && <TouchableOpacity accessibilityRole="link" accessibilityLabel={`Read ${item.creator} practice guidance`}
        onPress={() => { void openUrl(item.sourceUrl!); }} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', gap: 2 }}>
        <Ionicons name="book-outline" size={18} color={p.accent} />
        <Text style={{ color: p.accent, fontFamily: Typography.fontFamily, fontSize: 10, textDecorationLine: 'underline' }}>Guide</Text>
      </TouchableOpacity>}
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remove ${item.title}`}
        accessibilityHint="Shows confirmation before removing this video from Explore and your schedule"
        accessibilityState={{ disabled: actionsDisabled, busy: removingVideo === item.id }} disabled={actionsDisabled}
        onPress={() => { void confirmRemoval(item); }}
        style={[s.removeVideo, { borderColor: p.border, backgroundColor: p.bg, opacity: actionsDisabled ? 0.5 : 1 }]}>
        <Ionicons name="trash-outline" size={21} color={p.accent} />
      </TouchableOpacity></View></View>}
        ListEmptyComponent={hiddenVideos === null
          ? <View><Text style={[s.empty, text]}>{loadingSchedules ? 'Loading workouts…' : 'Your collection could not be loaded.'}</Text>{!loadingSchedules && <WorkoutButton title="Try again" onPress={() => { void loadExplore(); }} />}</View>
          : <View><Text style={[s.empty, text]}>No videos to show. Try fewer filters or another category.</Text><TouchableOpacity style={[s.action, panel]} onPress={() => { setSearch(''); setFilters({}); }}><Text style={{ fontFamily: Typography.fontFamily, color: p.accent, fontWeight: '700' }}>Clear search and filters</Text></TouchableOpacity></View>}
        ListFooterComponent={<Text style={[s.helper, { color: p.muted }]}>Session lengths are approximate and based on creator titles or descriptions. Tutorials may be shorter than full workouts. Video availability can change on YouTube.</Text>} />
    </>}
    <Modal visible={!!scheduleVideo} transparent animationType="slide" onRequestClose={closeSchedule}>
      <View style={s.scheduleBackdrop}><Pressable accessibilityRole="button" accessibilityLabel="Close day picker" disabled={savingSchedule} onPress={closeSchedule} style={StyleSheet.absoluteFillObject} />
        <View style={[s.scheduleSheet, { backgroundColor: p.bg, paddingBottom: insets.bottom + 20 }]}>
          <View style={s.scheduleHeader}><Text style={[s.heading, text, { flex: 1, marginBottom: 0 }]}>Add to Workout Planner</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel="Close day picker" disabled={savingSchedule} onPress={closeSchedule} style={s.icon}><Ionicons name="close" size={25} color={p.ink} /></TouchableOpacity></View>
          <ScrollView contentContainerStyle={{ gap: 14 }}><Text style={[s.videoTitle, text]}>{scheduleVideo?.title}</Text>
            <Text style={{ color: p.muted }}>Choose the days to repeat this video each week.</Text>
            <WorkoutWeekdayPicker value={selectedDays} onChange={setSelectedDays} disabled={savingSchedule} />
            {!!scheduleError && <Text accessibilityRole="alert" style={{ color: p.accent }}>{scheduleError}</Text>}
            <WorkoutButton title={savingSchedule ? 'Saving…' : 'Save to Schedule'} primary disabled={savingSchedule || !selectedDays.length} onPress={() => { void saveSchedule(); }} />
          </ScrollView>
        </View>
      </View>
    </Modal>
    <Modal visible={filterOpen} animationType="slide" onRequestClose={() => setFilterOpen(false)}><View style={[s.screen, { backgroundColor: p.bg, paddingTop: insets.top }]}><View style={s.header}><Text style={[s.title, text]}>Workout filters</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel="Close filters" onPress={() => setFilterOpen(false)} style={s.icon}><Ionicons name="close" size={26} color={p.ink} /></TouchableOpacity></View><ScrollView contentContainerStyle={s.content}><Text style={{ color: p.muted, marginBottom: 20 }}>Choose one or more options in each row. Selections within a row match any selected option; different rows combine.</Text>{Object.entries(availableGroups).map(([group, options]) => <View key={group} style={{ marginBottom: 20 }}><Text style={[s.categoryName, text]}>{group}</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7, paddingRight: 18 }}>{options.map(option => { const checked = draft[group]?.includes(option) ?? false; return <TouchableOpacity key={option} accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={() => setDraft(old => ({ ...old, [group]: checked ? (old[group] || []).filter(value => value !== option) : [...(old[group] || []), option] }))} style={{ minHeight: 42, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: checked ? p.accent : p.border, backgroundColor: checked ? p.accent : p.card, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: checked ? '#FFFFFF' : p.ink, fontFamily: Typography.fontFamily, fontSize: 14, fontWeight: '700' }}>{option}</Text></TouchableOpacity>; })}</ScrollView></View>)}</ScrollView><View style={[s.footer, { paddingBottom: insets.bottom + 12 }]}><TouchableOpacity accessibilityRole="button" onPress={() => setDraft({})} style={[s.action, panel]}><Text style={{ color: p.accent }}>Reset</Text></TouchableOpacity><TouchableOpacity accessibilityRole="button" onPress={() => { setFilters(draft); setFilterOpen(false); }} style={[s.action, { backgroundColor: p.accent, flex: 1 }]}><Text style={s.playText}>Apply filters{category ? ` (${filterCuratedWorkouts(category.id, search, draft).length})` : ''}</Text></TouchableOpacity></View></View></Modal>
  </View>;
}
const categoryStyles = StyleSheet.create({
  card: { flexGrow: 0, flexShrink: 0, height: 120, borderWidth: 1, borderRadius: 18, overflow: 'hidden', justifyContent: 'flex-end' },
  label: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.body, lineHeight: 21, fontWeight: '600', paddingHorizontal: 12, paddingBottom: 12, textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
});
const badgeStyles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 18, paddingHorizontal: 9, paddingVertical: 6 },
  label: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
});
const s = StyleSheet.create({
  videoLink: { flex: 1, minWidth: 0, flexDirection: 'row' },
  scheduleAction: { width: 60, paddingVertical: 12, gap: 5, alignItems: 'center', justifyContent: 'flex-start' },
  schedulePlus: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  removeVideo: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, marginTop: 'auto', alignItems: 'center', justifyContent: 'center' },
  scheduledDays: { fontFamily: Typography.fontFamily, fontSize: 11, textAlign: 'center' },
  scheduleBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' },
  scheduleSheet: { width: '100%', maxWidth: 720, maxHeight: '75%', alignSelf: 'center', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingVertical: 20, paddingHorizontal: 12, gap: 18 },
  scheduleHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  screen: { flex: 1 }, header: { padding: 16, flexDirection: 'row', alignItems: 'center', gap: 10 }, icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }, title: { fontFamily: Typography.fontFamily, flex: 1, fontSize: 22, fontWeight: '700' }, content: { paddingVertical: 20, paddingHorizontal: 12 }, heading: { fontFamily: Typography.fontFamily, fontSize: Typography.sectionTitle, fontWeight: '700', marginBottom: 8 }, grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 }, category: { width: '48%', flexGrow: 1, borderWidth: 1, borderRadius: 22, padding: 16, minHeight: 182, gap: 8 }, emoji: { fontSize: 38 }, categoryName: { fontFamily: Typography.fontFamily, fontSize: 17, fontWeight: '700', marginBottom: 4 }, caption: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, lineHeight: 18 }, searchRow: { flexDirection: 'row', paddingHorizontal: 12, gap: 10 }, search: { fontFamily: Typography.fontFamily, flex: 1, minWidth: 0, borderWidth: 1, borderRadius: 14, padding: 14, fontSize: Typography.body }, filter: { width: 46, height: 46, borderWidth: 1, borderRadius: 14, alignItems: 'center', justifyContent: 'center', position: 'relative' }, filterBadge: { position: 'absolute', top: -5, right: -5, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, alignItems: 'center', justifyContent: 'center' }, filterBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' }, helper: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, lineHeight: 17, marginHorizontal: 12, marginTop: 12 }, video: { flexDirection: 'row', borderWidth: 1, borderRadius: 20, overflow: 'hidden', marginBottom: 12, minHeight: 174 }, photo: { width: '40%', backgroundColor: '#49382D' }, play: { position: 'absolute', bottom: 10, left: 10, flexDirection: 'row', gap: 4, borderRadius: 18, padding: 9, backgroundColor: '#B11D24' }, playText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontWeight: '700' }, details: { flex: 1, minWidth: 0, padding: 12, gap: 6 }, videoTitle: { fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '700', lineHeight: 20 }, empty: { textAlign: 'center', padding: 24, lineHeight: 22 }, action: { minHeight: 46, borderRadius: 14, padding: 14, alignItems: 'center', justifyContent: 'center' }, option: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1 }, footer: { padding: 16, flexDirection: 'row', gap: 12 } });
