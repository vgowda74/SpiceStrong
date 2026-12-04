import { HeaderFrame } from '@/components/HeaderFrame';
import { BackButton } from '@/components/BackButton';
import { Typography } from '@/src/theme/typography';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, FlatList, Keyboard, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { HomeButton } from '@/components/HomeButton';
import { useAppTheme } from '@/src/theme/AppTheme';
import { EXPLORE_WORKOUT_CATEGORIES, workoutGroups, type WorkoutCategory, type WorkoutFilters } from '@/src/data/workouts';
import { CURATED_WORKOUTS } from '@/src/data/curatedWorkouts';
import { WorkoutButton } from '@/components/workouts/WorkoutUi';
import { WorkoutWeekdayPicker } from '@/components/workouts/WorkoutWeekdayPicker';
import { WorkoutCategoryDropdown } from '@/components/workouts/WorkoutCategoryDropdown';
import { WorkoutProgramCards, type ProgramLevel } from '@/components/workouts/WorkoutProgramCards';
import { WorkoutProgramFilters } from '@/components/workouts/WorkoutProgramFilters';
import { useAuth } from '@/src/auth/AuthProvider';
import { getScheduledWorkoutVideos, peekScheduledWorkoutVideos, removeWorkoutVideoFromExplore, scheduleWorkoutVideo } from '@/services/workoutCalendarService';
import { curatedExploreVideos, filterExploreWorkoutVideos, getExploreWorkoutVideo, getExploreWorkoutVideos, peekExploreWorkoutVideos, type ExploreWorkoutVideo } from '@/services/workoutDiscoveryService';
import type { ScheduledWorkoutVideo } from '@/src/workouts/calendar';
import { exploreCategoryForVideo, recategorizeSavedWorkoutVideo, type WorkoutVideoCategory } from '@/services/workoutVideoLibraryService';

export default function DiscoverWorkoutsScreen() {
  return <WorkoutDiscovery />;
}

type DiscoveryProps = { title?: string; onSelectVideo?: (url: string) => void; onClose?: () => void };

export function WorkoutDiscovery({ title = 'Explore Workouts & Packages', onSelectVideo, onClose }: DiscoveryProps) {
  const owner = useAuth().session?.user.id;
  return <WorkoutDiscoveryContent key={owner ?? 'signed-out'} owner={owner} title={title} onSelectVideo={onSelectVideo} onClose={onClose} />;
}

function WorkoutDiscoveryContent({ owner, title, onSelectVideo, onClose }: DiscoveryProps & { owner: string | undefined; title: string }) {
  const router = useRouter(); const insets = useSafeAreaInsets(); const { theme } = useAppTheme();
  const { day, category: initialCategory } = useLocalSearchParams<{ day?: string; category?: string }>();
  const requestedDay = typeof day === 'string' && /^[0-6]$/.test(day) ? Number(day) : null;
  const light = theme === 'performance';
  const p = { bg: light ? '#FFFFFF' : '#0D0B09', card: light ? '#F3F6FA' : '#1D1814', ink: light ? '#172334' : '#F8F1E8', muted: light ? '#65758A' : '#D8C8B8', accent: light ? '#1664D9' : '#A94724', border: light ? '#D7E0EC' : '#49382D' };
  const [category, setCategory] = useState<WorkoutCategory | null>(() => !onSelectVideo ? EXPLORE_WORKOUT_CATEGORIES.find(item => item.id === initialCategory) ?? null : null);
  const [packagesOpen, setPackagesOpen] = useState(!onSelectVideo && initialCategory === 'programs');
  const [programLocation, setProgramLocation] = useState<'home' | 'gym' | undefined>();
  const [programLevels, setProgramLevels] = useState<ProgramLevel[]>([]);
  const [programEquipment, setProgramEquipment] = useState<string[]>([]);
  const [search, setSearch] = useState(''); const [filters, setFilters] = useState<WorkoutFilters>({});
  const [draft, setDraft] = useState<WorkoutFilters>({}); const [filterOpen, setFilterOpen] = useState(false);
  const [error, setError] = useState('');
  const [failedImages, setFailedImages] = useState<Set<string>>(new Set());
  const [gridWidth, setGridWidth] = useState(0);
  const [scheduled, setScheduled] = useState<Map<string, ScheduledWorkoutVideo>>(() => new Map(
    (owner ? peekScheduledWorkoutVideos(owner) ?? [] : []).map(item => [item.videoId, item]),
  ));
  const [videos, setVideos] = useState<ExploreWorkoutVideo[] | null>(() => owner ? peekExploreWorkoutVideos(owner) ?? null : curatedExploreVideos());
  const [removingVideo, setRemovingVideo] = useState<string | null>(null);
  const [schedulesReady, setSchedulesReady] = useState(false);
  const [loadingSchedules, setLoadingSchedules] = useState(!!owner);
  const [scheduleVideo, setScheduleVideo] = useState<ExploreWorkoutVideo | null>(null);
  const [selectedDays, setSelectedDays] = useState<number[]>([]);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [scheduleError, setScheduleError] = useState('');
  const [groupVideo, setGroupVideo] = useState<ExploreWorkoutVideo | null>(null);
  const [groupChoice, setGroupChoice] = useState<WorkoutVideoCategory | null>(null);
  const [savingGroup, setSavingGroup] = useState(false);
  const [groupError, setGroupError] = useState('');
  const groupLock = useRef(false);
  const scheduleLock = useRef(false);
  const removeLock = useRef(false);
  const loadRevision = useRef(0);
  const mounted = useRef(true);
  const pendingSchedules = useRef<Promise<ScheduledWorkoutVideo[]> | null>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const readSchedules = useCallback((collection?: Promise<ExploreWorkoutVideo[]>) => {
    if (!owner) return Promise.reject(new Error('Sign in to schedule your workouts.'));
    if (pendingSchedules.current) return pendingSchedules.current;
    const request = getScheduledWorkoutVideos(owner, collection);
    pendingSchedules.current = request;
    const release = () => { if (pendingSchedules.current === request) pendingSchedules.current = null; };
    void request.then(release, release);
    return request;
  }, [owner]);
  const loadExplore = useCallback(async () => {
    const revision = ++loadRevision.current;
    setSchedulesReady(false);
    setLoadingSchedules(true);
    setError('');
    try {
      const collectionRequest = owner ? getExploreWorkoutVideos(owner) : Promise.resolve(curatedExploreVideos());
      const [items, collection] = owner
        ? await Promise.all([readSchedules(collectionRequest), collectionRequest])
        : [[], curatedExploreVideos()] as const;
      if (!mounted.current || revision !== loadRevision.current) return;
      setScheduled(new Map(items.filter(item => collection.some(video => video.id === item.videoId)).map(item => [item.videoId, item])));
      setVideos(collection); setSchedulesReady(true);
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
    if (!category && !search.trim() && !packagesOpen) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!category && !search.trim()) setPackagesOpen(false);
      setCategory(null); setSearch(''); setFilters({}); setError(''); return true;
    });
    return () => listener.remove();
  }, [category, search, packagesOpen]));
  const chooseVideo = async (video: ExploreWorkoutVideo) => {
    if (!owner || !onSelectVideo || scheduleLock.current || removeLock.current) return;
    scheduleLock.current = true; setSavingSchedule(true); setError(''); Keyboard.dismiss();
    try {
      const current = await getExploreWorkoutVideo(owner, video.id);
      if (!mounted.current) return;
      if (!current) throw new Error('This video is no longer available. Choose another video.');
      onSelectVideo(current.url);
    } catch (failure) {
      if (mounted.current) setError(failure instanceof Error ? failure.message : 'Could not select this video. Please try again.');
    } finally { scheduleLock.current = false; if (mounted.current) setSavingSchedule(false); }
  };
  const openSchedule = async (video: ExploreWorkoutVideo) => {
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
      const entry = await scheduleWorkoutVideo(owner, scheduleVideo.id, selectedDays);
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
  const removeVideo = async (video: ExploreWorkoutVideo) => {
    if (!owner || !mounted.current) { releaseRemoval(); return; }
    try {
      await removeWorkoutVideoFromExplore(owner, video.id);
      if (!mounted.current) return;
      // A read started before this deletion must not bring the card back.
      loadRevision.current += 1;
      setVideos(previous => (previous ?? videos ?? []).filter(item => item.id !== video.id));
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
  const confirmRemoval = async (video: ExploreWorkoutVideo) => {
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
  const openGroupPicker = (video: ExploreWorkoutVideo) => {
    if (!owner || !video.libraryId || !video.needsCategory || loadingSchedules || scheduleLock.current || removeLock.current || groupLock.current) return;
    Keyboard.dismiss(); setGroupChoice(null); setGroupError(''); setGroupVideo(video);
  };
  const closeGroupPicker = () => { if (!groupLock.current) setGroupVideo(null); };
  const saveGroup = async () => {
    if (!owner || !groupVideo?.libraryId || !groupChoice || groupLock.current) return;
    groupLock.current = true; setSavingGroup(true); setGroupError('');
    try {
      const saved = await recategorizeSavedWorkoutVideo(owner, groupVideo.libraryId, groupChoice);
      if (!mounted.current) return;
      await loadExplore();
      if (!mounted.current) return;
      setCategory(EXPLORE_WORKOUT_CATEGORIES.find(item => item.id === exploreCategoryForVideo(saved.category)) ?? null);
      setPackagesOpen(false);
      setSearch(''); setFilters({}); setGroupVideo(null);
    } catch (failure) {
      if (mounted.current) setGroupError(failure instanceof Error ? failure.message : 'Could not save this workout group. Please try again.');
    } finally {
      groupLock.current = false;
      if (mounted.current) setSavingGroup(false);
    }
  };
  // Keep the eight discovery tiles in equal-width columns.
  const cardWidth = gridWidth > 0 ? (gridWidth - 12) / 2 : '47%';
  const text = { color: p.ink }; const panel = { backgroundColor: p.card, borderColor: p.border };
  const openUrl = async (url: string) => { try { await Linking.openURL(url); } catch { setError('Could not open this resource. Please try again.'); } };
  const playVideo = async (videoId: string) => {
    setError('');
    try {
      // Cached cards are display only: resolve account visibility and the latest
      // saved link again at the tap, even if the collection refresh failed.
      const video = owner ? await getExploreWorkoutVideo(owner, videoId) : curatedExploreVideos().find(item => item.id === videoId);
      if (!mounted.current) return;
      if (!video) throw new Error('This video is no longer available. Choose another video.');
      await Linking.openURL(video.url);
    } catch (failure) {
      if (mounted.current) setError(failure instanceof Error ? failure.message : 'Could not open this video. Please try again.');
    }
  };
  const filterCuratedWorkouts = (categoryId: WorkoutCategory['id'], query: string, choices: WorkoutFilters) =>
    filterExploreWorkoutVideos(videos ?? [], categoryId, query, choices);
  const shown = filterExploreWorkoutVideos(videos ?? [], category?.id ?? null, search, category ? filters : {});
  const showVideos = !packagesOpen && (!!category || !!search.trim());
  const clearProgramFilters = () => { setSearch(''); setProgramLevels([]); setProgramEquipment([]); setProgramLocation(undefined); };
  const programCards = !onSelectVideo && (packagesOpen || !category && !!search.trim()) ? <WorkoutProgramCards query={search} location={packagesOpen ? programLocation : undefined}
    levels={packagesOpen ? programLevels : []} equipment={packagesOpen ? programEquipment : []} colors={p} onClear={clearProgramFilters}
    onOpen={id => router.push({ pathname: '/screens/WorkoutProgramScreen', params: { programId: id } } as Href)}
    onAdd={id => router.push({ pathname: '/screens/WorkoutProgramScreen', params: { programId: id, schedule: '1' } } as Href)} /> : null;
  const actionsDisabled = !owner || loadingSchedules || savingSchedule || savingGroup || removingVideo !== null || videos === null;
  const videosNeedingGroup = (videos ?? []).filter(video => video.needsCategory);
  const availableGroups = category ? Object.entries(workoutGroups(category)).reduce<Record<string, readonly string[]>>((groups, [group, options]) => {
    const available = options.filter(option => filterCuratedWorkouts(category.id, '', { [group]: [option] }).length > 0);
    if (available.length) groups[group] = available;
    return groups;
  }, {}) : {};
  const activeCount = Object.values(filters).reduce((sum, values) => sum + values.length, 0);
  const back = () => { if (scheduleLock.current) return; setError(''); if (category || search.trim()) { setCategory(null); setSearch(''); setFilters({}); }
    else if (packagesOpen) setPackagesOpen(false); else if (onClose) onClose(); else router.back(); };
  return <View style={[s.screen, { backgroundColor: p.bg, paddingTop: insets.top }]}>
    <HeaderFrame style={s.header}><BackButton accessibilityLabel="Back" accessibilityRole="button" onPress={back} style={s.icon} /><Text style={[s.title, text]}>{packagesOpen ? 'SpiceStrong Packages' : category?.name ?? title}</Text>
      {category && !onSelectVideo && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Workout Planner"
        accessibilityHint="View your schedule and start or resume a workout"
        style={[s.icon, { borderRadius: 6, borderWidth: 1, borderColor: p.accent }]}
        onPress={() => router.dismissTo('/screens/WorkoutPlannerScreen')}>
        <MaterialCommunityIcons name="weight-lifter" size={27} color={p.accent} />
      </TouchableOpacity>}
      {onClose ? <TouchableOpacity accessibilityRole="button" accessibilityLabel="Return to exercise" disabled={savingSchedule} style={s.icon} onPress={onClose}><Ionicons name="close" size={25} color={p.ink} /></TouchableOpacity> : <>
        {!packagesOpen && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Import a workout video" style={s.icon} onPress={() => router.push({ pathname: '/screens/SocialRecipeImportScreen', params: { mode: 'workout' } })}><Ionicons name="add-circle-outline" size={27} color={p.accent} /></TouchableOpacity>}<HomeButton />
      </>}</HeaderFrame>
    <View style={s.searchRow}>
      <View style={[s.searchBox, panel]}><Ionicons name="search-outline" size={20} color={p.muted} />
        <TextInput accessibilityLabel={packagesOpen ? 'Search SpiceStrong Packages' : 'Search workouts'} placeholder={packagesOpen ? 'Search packages' : category ? `Search ${category.name.toLowerCase()}` : 'Search workouts, videos or muscle groups'} placeholderTextColor={p.muted}
          value={search} onChangeText={setSearch} returnKeyType="search" autoCorrect={false} style={[s.searchInput, text]} />
        {!!search && <TouchableOpacity accessibilityRole="button" accessibilityLabel={packagesOpen ? 'Clear package search' : 'Clear workout search'} style={s.icon} onPress={() => setSearch('')}><Ionicons name="close-circle" size={20} color={p.muted} /></TouchableOpacity>}
      </View>
      {category && Object.keys(availableGroups).length > 0 && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Open workout filters, ${activeCount} selected`} onPress={() => { setDraft(filters); setFilterOpen(true); }} style={[s.filter, panel]}><Ionicons name="filter-outline" size={22} color={p.accent} />{activeCount > 0 && <View style={[s.filterBadge, { backgroundColor: p.accent }]}><Text style={s.filterBadgeText}>{activeCount}</Text></View>}</TouchableOpacity>}
      {packagesOpen && <WorkoutProgramFilters location={programLocation} onLocationChange={setProgramLocation} levels={programLevels} onLevelsChange={setProgramLevels}
        equipment={programEquipment} onEquipmentChange={setProgramEquipment} colors={p} />}
    </View>
    {onSelectVideo && <Text style={[s.helper, { color: p.muted }]}>Find a video, then tap + to use it for your exercise.</Text>}
    {showVideos && <Text style={[s.helper, { color: p.muted }]}>Most viewed first, based on recorded YouTube views. Availability may change.</Text>}
    {!showVideos ? <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 24 }]}>
      {programCards}
      {!packagesOpen && <>
      <View style={s.grid} onLayout={event => setGridWidth(event.nativeEvent.layout.width)}>
        {!onSelectVideo && <TouchableOpacity accessibilityRole="button" accessibilityLabel="SpiceStrong Packages"
          accessibilityHint="Browse built-in workout programs and add their routines to your schedule"
          onPress={() => { setPackagesOpen(true); setSearch(''); setCategory(null); setFilters({}); }}
          style={[categoryStyles.card, categoryStyles.packageCard, { width: cardWidth }]}>
          <LinearGradient pointerEvents="none" accessible={false} colors={['#DF7834', '#B64D26', '#70321F']}
            start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFillObject} />
          <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={categoryStyles.packageTealAccent} />
          <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={categoryStyles.packageDumbbell}>
            <Ionicons accessible={false} name="barbell-outline" size={96} color="#FFE3A8" />
          </View>
          <LinearGradient pointerEvents="none" accessible={false} colors={['rgba(22,11,10,0)', 'rgba(22,11,10,0.25)', 'rgba(22,11,10,0.94)']}
            locations={[0, 0.4, 1]} style={StyleSheet.absoluteFillObject} />
          <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={categoryStyles.packageEmblem}>
            <Image source={require('@/assets/images/home-hub/optimized/header-logo.png')} contentFit="contain"
              accessible={false} style={categoryStyles.packageEmblemImage} />
          </View>
          <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={categoryStyles.packageArrow}>
            <MaterialCommunityIcons accessible={false} name="arrow-top-right" size={16} color="#FFFFFF" />
          </View>
          <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.85} style={[categoryStyles.label, categoryStyles.packageLabel]}>SpiceStrong Packages</Text>
        </TouchableOpacity>}
        {EXPLORE_WORKOUT_CATEGORIES.filter(item => onSelectVideo || item.id !== 'zumba').map(item => {
        const cover = CURATED_WORKOUTS.find(video => video.category === item.id);
        return <TouchableOpacity key={item.id} accessibilityRole="button" accessibilityLabel={item.name} accessibilityHint={item.description} activeOpacity={0.8} onPress={() => { setPackagesOpen(false); setCategory(item); setSearch(''); setFilters({}); }} style={[categoryStyles.card, { width: cardWidth, borderColor: p.border, backgroundColor: p.card }]}>
          {cover && !failedImages.has(cover.id) && <Image source={{ uri: `https://i.ytimg.com/vi/${cover.id}/hqdefault.jpg` }} contentFit="cover" cachePolicy="memory-disk" style={StyleSheet.absoluteFillObject} onError={() => setFailedImages(old => new Set(old).add(cover.id))} />}
          <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0.02)', 'rgba(0,0,0,0.82)']} style={StyleSheet.absoluteFillObject} />
          <Text style={categoryStyles.label} numberOfLines={2}>{item.name}</Text>
        </TouchableOpacity>;
      })}</View>
      {!onSelectVideo && videosNeedingGroup.map(video => <TouchableOpacity key={video.id} accessibilityRole="button"
        accessibilityLabel={`Choose a group for ${video.title}`} disabled={actionsDisabled} onPress={() => openGroupPicker(video)}
        style={{ minHeight: 44, justifyContent: 'center', marginTop: 8, opacity: actionsDisabled ? 0.5 : 1 }}>
        <Text style={{ fontFamily: Typography.fontFamily, color: p.accent }}>Choose a group: {video.title}</Text>
      </TouchableOpacity>)}
      </>}
    </ScrollView> : <>
      <Text style={[s.helper, { color: p.muted }]}>{videos === null ? (loadingSchedules ? 'Loading your collection…' : 'Collection unavailable') : `${shown.length} video${shown.length === 1 ? '' : 's'}${category ? ` · ${category.name}` : ' · All categories'}`}</Text>
      {!!error && <Text accessibilityRole="alert" style={[s.helper, { color: p.muted }]}>{error}</Text>}
      <FlatList key={category?.id ?? 'search'} keyboardShouldPersistTaps="handled" data={shown} keyExtractor={item => item.id}
        ListHeaderComponent={programCards ? <>{programCards}<Text accessibilityRole="header" style={[s.heading, text]}>Video workouts</Text></> : null}
        contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 24 }]} renderItem={({ item }) => <View style={[s.video, panel]}><TouchableOpacity accessibilityRole="link" accessibilityLabel={`Play ${item.title} on ${item.platform}`} onPress={() => { void playVideo(item.id); }} style={s.videoLink}>
        <View style={s.photo}>
          {!item.thumbnailUrl || failedImages.has(item.id) ? <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="videocam-outline" size={32} color="#FFFFFF" /></View> : <Image source={{ uri: item.thumbnailUrl }} onError={() => setFailedImages(old => new Set(old).add(item.id))} style={StyleSheet.absoluteFillObject} contentFit="cover" cachePolicy="memory-disk" />}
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
          <Text style={{ fontFamily: Typography.fontFamily, color: p.muted, fontSize: 11 }}>Watch on {item.platform}</Text>
        </View>
      </TouchableOpacity><View style={s.scheduleAction}><TouchableOpacity accessibilityRole="button" accessibilityLabel={`${onSelectVideo ? 'Use' : 'Schedule'} ${item.title}`}
        accessibilityHint={onSelectVideo ? 'Attach this video and return to your exercise' : 'Choose the days this video appears in your workout schedule'} accessibilityState={{ disabled: actionsDisabled }}
        disabled={actionsDisabled} onPress={() => { if (onSelectVideo) void chooseVideo(item); else void openSchedule(item); }}
        style={[s.schedulePlus, { backgroundColor: p.accent, opacity: actionsDisabled ? 0.5 : 1 }]}>
        <Ionicons name="add" size={26} color="#FFFFFF" />
      </TouchableOpacity>{onSelectVideo ? <Text style={[s.scheduledDays, { color: p.accent }]}>Use video</Text> : scheduled.has(item.id) && <Text style={[s.scheduledDays, { color: p.muted }]}>{scheduled.get(item.id)!.weekdays.length} {scheduled.get(item.id)!.weekdays.length === 1 ? 'day' : 'days'}</Text>}
      {!onSelectVideo && item.needsCategory && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Choose a group for ${item.title}`}
        disabled={actionsDisabled} onPress={() => openGroupPicker(item)} style={s.icon}>
        <Ionicons name="folder-open-outline" size={21} color={p.accent} />
      </TouchableOpacity>}
      {item.sourceUrl && <TouchableOpacity accessibilityRole="link" accessibilityLabel={`Read ${item.creator} practice guidance`}
        onPress={() => { void openUrl(item.sourceUrl!); }} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', gap: 2 }}>
        <Ionicons name="book-outline" size={18} color={p.accent} />
        <Text style={{ color: p.accent, fontFamily: Typography.fontFamily, fontSize: 10, textDecorationLine: 'underline' }}>Guide</Text>
      </TouchableOpacity>}
      {!onSelectVideo && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remove ${item.title}`}
        accessibilityHint="Shows confirmation before removing this video from Explore and your schedule"
        accessibilityState={{ disabled: actionsDisabled, busy: removingVideo === item.id }} disabled={actionsDisabled}
        onPress={() => { void confirmRemoval(item); }}
        style={[s.removeVideo, { borderColor: p.border, backgroundColor: p.bg, opacity: actionsDisabled ? 0.5 : 1 }]}>
        <Ionicons name="trash-outline" size={21} color={p.accent} />
      </TouchableOpacity>}</View></View>}
        ListEmptyComponent={videos === null
          ? <View><Text style={[s.empty, text]}>{loadingSchedules ? 'Loading workouts…' : 'Your collection could not be loaded.'}</Text>{!loadingSchedules && <WorkoutButton title="Try again" onPress={() => { void loadExplore(); }} />}</View>
          : <View><Text style={[s.empty, text]}>No videos to show. Try fewer filters or another category.</Text><TouchableOpacity style={[s.action, panel]} onPress={() => { setSearch(''); setFilters({}); }}><Text style={{ fontFamily: Typography.fontFamily, color: p.accent, fontWeight: '700' }}>Clear search and filters</Text></TouchableOpacity></View>}
        ListFooterComponent={<Text style={[s.helper, { color: p.muted }]}>Session lengths are approximate. Videos remain hosted by their original platform, where availability can change.</Text>} />
    </>}
    <Modal visible={!!groupVideo} transparent animationType="slide" onRequestClose={closeGroupPicker}>
      <View style={s.scheduleBackdrop}><Pressable accessibilityRole="button" accessibilityLabel="Close workout group picker" disabled={savingGroup} onPress={closeGroupPicker} style={StyleSheet.absoluteFillObject} />
        <View accessibilityViewIsModal style={[s.scheduleSheet, { backgroundColor: p.bg, paddingBottom: insets.bottom + 20 }]}>
          <View style={s.scheduleHeader}><Text style={[s.heading, text, { flex: 1, marginBottom: 0 }]}>Choose a workout group</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close workout group picker" disabled={savingGroup} onPress={closeGroupPicker} style={s.icon}><Ionicons name="close" size={25} color={p.ink} /></TouchableOpacity>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 14 }}>
            <Text style={[s.videoTitle, text]}>{groupVideo?.title}</Text>
            <WorkoutCategoryDropdown key={groupVideo?.id} value={groupChoice} onChange={setGroupChoice} disabled={savingGroup}
              colors={{ text: p.ink, secondary: p.muted, primary: p.accent, border: p.border, card: p.card }} />
            {!!groupError && <Text accessibilityRole="alert" style={{ color: p.accent }}>{groupError}</Text>}
          </ScrollView>
          <View style={{ paddingTop: 12 }}><WorkoutButton title={savingGroup ? 'Saving…' : 'Save group'} primary disabled={savingGroup || !groupChoice} onPress={() => { void saveGroup(); }} /></View>
        </View>
      </View>
    </Modal>
    <Modal visible={!!scheduleVideo} transparent animationType="slide" onRequestClose={closeSchedule}>
      <View style={s.scheduleBackdrop}><Pressable accessibilityRole="button" accessibilityLabel="Close day picker" disabled={savingSchedule} onPress={closeSchedule} style={StyleSheet.absoluteFillObject} />
        <View style={[s.scheduleSheet, { backgroundColor: p.bg, paddingBottom: insets.bottom + 20 }]}>
          <View style={s.scheduleHeader}><Text style={[s.heading, text, { flex: 1, marginBottom: 0 }]}>Add to Workout Planner</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel="Close day picker" disabled={savingSchedule} onPress={closeSchedule} style={s.icon}><Ionicons name="close" size={25} color={p.ink} /></TouchableOpacity></View>
          <ScrollView contentContainerStyle={{ gap: 14 }}><Text style={[s.videoTitle, text]}>{scheduleVideo?.title}</Text>
            <Text style={{ color: p.muted }}>Choose the days to repeat this video each week.</Text>
            <WorkoutWeekdayPicker value={selectedDays} onChange={setSelectedDays} disabled={savingSchedule} />
            {!!scheduleError && <Text accessibilityRole="alert" style={{ color: p.accent }}>{scheduleError}</Text>}
          </ScrollView>
          <View style={{ paddingTop: 12 }}><WorkoutButton title={savingSchedule ? 'Saving…' : 'Save to Schedule'} primary disabled={savingSchedule || !selectedDays.length} onPress={() => { void saveSchedule(); }} /></View>
        </View>
      </View>
    </Modal>
    <Modal visible={filterOpen} animationType="slide" onRequestClose={() => setFilterOpen(false)}><View style={[s.screen, { backgroundColor: p.bg, paddingTop: insets.top }]}><View style={s.header}><Text style={[s.title, text]}>Workout filters</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel="Close filters" onPress={() => setFilterOpen(false)} style={s.icon}><Ionicons name="close" size={26} color={p.ink} /></TouchableOpacity></View><ScrollView contentContainerStyle={s.content}><Text style={{ color: p.muted, marginBottom: 20 }}>Choose one or more options in each row. Selections within a row match any selected option; different rows combine.</Text>{Object.entries(availableGroups).map(([group, options]) => <View key={group} style={{ marginBottom: 20 }}><Text style={[s.categoryName, text]}>{group}</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7, paddingRight: 18 }}>{options.map(option => { const checked = draft[group]?.includes(option) ?? false; return <TouchableOpacity key={option} accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={() => setDraft(old => ({ ...old, [group]: checked ? (old[group] || []).filter(value => value !== option) : [...(old[group] || []), option] }))} style={{ minHeight: 42, paddingHorizontal: 14, borderRadius: 6, borderWidth: 1, borderColor: checked ? p.accent : p.border, backgroundColor: checked ? p.accent : p.card, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: checked ? '#FFFFFF' : p.ink, fontFamily: Typography.fontFamily, fontSize: 14, fontWeight: '700' }}>{option}</Text></TouchableOpacity>; })}</ScrollView></View>)}</ScrollView><View style={[s.footer, { paddingBottom: insets.bottom + 12 }]}><TouchableOpacity accessibilityRole="button" onPress={() => setDraft({})} style={[s.action, panel]}><Text style={{ color: p.accent }}>Reset</Text></TouchableOpacity><TouchableOpacity accessibilityRole="button" onPress={() => { setFilters(draft); setFilterOpen(false); }} style={[s.action, { backgroundColor: p.accent, flex: 1 }]}><Text style={s.playText}>Apply filters{category ? ` (${filterCuratedWorkouts(category.id, search, draft).length})` : ''}</Text></TouchableOpacity></View></View></Modal>
  </View>;
}
const categoryStyles = StyleSheet.create({
  packageCard: { backgroundColor: '#B64D26', borderColor: '#E7B976', borderWidth: 1.5 },
  packageTealAccent: { position: 'absolute', top: -28, right: -24, width: 112, height: 112, borderRadius: 56, backgroundColor: '#237E78', opacity: 0.72 },
  packageDumbbell: { position: 'absolute', top: 20, right: -17, width: 96, height: 96, opacity: 0.17, transform: [{ rotate: '-28deg' }] },
  packageEmblem: { position: 'absolute', top: 2, left: 12, width: 70, height: 70, borderRadius: 6, overflow: 'hidden' },
  packageEmblemImage: { width: 70, height: 70, transform: [{ scale: 1.4 }] },
  packageArrow: { position: 'absolute', top: 9, right: 9, width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,239,211,0.16)', borderWidth: 1, borderColor: 'rgba(255,226,168,0.5)' },
  packageLabel: { fontSize: 14, lineHeight: 18, fontWeight: '700', paddingHorizontal: 10, paddingBottom: 10 },
  card: { flexGrow: 0, flexShrink: 0, height: 120, borderWidth: 1, borderRadius: 6, overflow: 'hidden', justifyContent: 'flex-end' },
  label: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.body, lineHeight: 21, fontWeight: '600', paddingHorizontal: 12, paddingBottom: 12, textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
});
const badgeStyles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 6, paddingHorizontal: 9, paddingVertical: 6 },
  label: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
});
const s = StyleSheet.create({
  searchBox: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 6, paddingLeft: 12, gap: 8 },
  searchInput: { flex: 1, minWidth: 0, minHeight: 48, fontFamily: Typography.fontFamily, fontSize: 14, paddingVertical: 10, paddingRight: 8 },
  videoLink: { flex: 1, minWidth: 0, flexDirection: 'row' },
  scheduleAction: { width: 60, paddingVertical: 12, gap: 5, alignItems: 'center', justifyContent: 'flex-start' },
  schedulePlus: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  removeVideo: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, marginTop: 'auto', alignItems: 'center', justifyContent: 'center' },
  scheduledDays: { fontFamily: Typography.fontFamily, fontSize: 11, textAlign: 'center' },
  scheduleBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' },
  scheduleSheet: { width: '100%', maxWidth: 720, maxHeight: '75%', alignSelf: 'center', borderTopLeftRadius: 6, borderTopRightRadius: 6, paddingVertical: 20, paddingHorizontal: 12, gap: 18 },
  scheduleHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  screen: { flex: 1 }, header: { padding: 16, flexDirection: 'row', alignItems: 'center', gap: 10 }, icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }, title: { fontFamily: Typography.fontFamily, flex: 1, fontSize: 22, fontWeight: '700' }, content: { paddingVertical: 20, paddingHorizontal: 12 }, heading: { fontFamily: Typography.fontFamily, fontSize: Typography.sectionTitle, fontWeight: '700', marginBottom: 8 }, grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 }, category: { width: '48%', flexGrow: 1, borderWidth: 1, borderRadius: 6, padding: 16, minHeight: 182, gap: 8 }, emoji: { fontSize: 38 }, categoryName: { fontFamily: Typography.fontFamily, fontSize: 17, fontWeight: '700', marginBottom: 4 }, caption: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, lineHeight: 18 }, searchRow: { flexDirection: 'row', paddingHorizontal: 12, gap: 10 }, search: { fontFamily: Typography.fontFamily, flex: 1, minWidth: 0, borderWidth: 1, borderRadius: 6, padding: 14, fontSize: Typography.body }, filter: { width: 46, height: 46, borderWidth: 1, borderRadius: 6, alignItems: 'center', justifyContent: 'center', position: 'relative' }, filterBadge: { position: 'absolute', top: -5, right: -5, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 6, alignItems: 'center', justifyContent: 'center' }, filterBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' }, helper: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, lineHeight: 17, marginHorizontal: 12, marginTop: 12 }, video: { flexDirection: 'row', borderWidth: 1, borderRadius: 6, overflow: 'hidden', marginBottom: 12, minHeight: 174 }, photo: { width: '40%', backgroundColor: '#49382D' }, play: { position: 'absolute', bottom: 10, left: 10, flexDirection: 'row', gap: 4, borderRadius: 6, padding: 9, backgroundColor: '#B11D24' }, playText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontWeight: '700' }, details: { flex: 1, minWidth: 0, padding: 12, gap: 6 }, videoTitle: { fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '700', lineHeight: 20 }, empty: { textAlign: 'center', padding: 24, lineHeight: 22 }, action: { minHeight: 46, borderRadius: 6, padding: 14, alignItems: 'center', justifyContent: 'center' }, option: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1 }, footer: { padding: 16, flexDirection: 'row', gap: 12 } });
