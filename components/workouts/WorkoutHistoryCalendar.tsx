import { Typography } from '@/src/theme/typography';
import React, { useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useThemedStyles } from '@/src/theme/AppTheme';
import { localDay } from '@/src/workouts/domain';
import type { WorkoutSession } from '@/src/workouts/types';
import type { WorkoutVideoCompletion } from '@/src/workouts/calendar';
import { isExploreWorkoutVideoId } from '@/services/workoutExploreVisibilityService';
import { WorkoutButton, workoutStyles } from './WorkoutUi';
import { WorkoutIconButton } from './WorkoutIconButton';
import { WorkoutMuscleImage } from './WorkoutMuscleImage';
import { WorkoutHeartRateSummary } from './WorkoutHeartRateSummary';
import { MeditationSummary } from './MeditationSummary';
import { meditationMinutes } from '@/src/workouts/meditation';

export function WorkoutHistoryCalendar({ history, incomplete = [], videoCompletions = [], busy = false, onDelete }: {
  history: WorkoutSession[]; incomplete?: WorkoutSession[]; videoCompletions?: WorkoutVideoCompletion[]; busy?: boolean; onDelete: (session: WorkoutSession) => void;
}) {
  const s = useThemedStyles(workoutStyles); const router = useRouter();
  const [selected, setSelected] = useState(() => localDay(new Date().toISOString()));
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const completed = history.filter(item => item.status === 'completed');
  const records = [...completed, ...incomplete.filter(item => item.status === 'incomplete')];
  const completedVideos = [...new Map(videoCompletions.map(item => [`${item.videoId}:${item.completedDate}`, item])).values()];
  const dayOf = (item: WorkoutSession) => localDay(item.status === 'incomplete' ? item.startedAt : item.finishedAt ?? item.startedAt);
  const counts = new Map<string, number>();
  records.forEach(item => counts.set(dayOf(item), (counts.get(dayOf(item)) ?? 0) + 1));
  completedVideos.forEach(item => counts.set(item.completedDate, (counts.get(item.completedDate) ?? 0) + 1));
  const sessions = records.filter(item => dayOf(item) === selected);
  const videos = completedVideos.filter(item => item.completedDate === selected).sort((a, b) => b.completedAt.localeCompare(a.completedAt));
  const offset = (month.getDay() + 6) % 7;
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((offset + days) / 7) * 7 }, (_, index) => {
    const day = index - offset + 1;
    return day > 0 && day <= days ? new Date(month.getFullYear(), month.getMonth(), day, 12) : null;
  });
  const move = (amount: number) => setMonth(current => new Date(current.getFullYear(), current.getMonth() + amount, 1));
  const selectedDate = new Date(`${selected}T12:00:00`);
  return <View style={s.section}>
    <View style={s.row}>
      <WorkoutButton title="‹" onPress={() => move(-1)} />
      <Text accessibilityRole="header" style={[s.label, { flex: 1, textAlign: 'center' }]}>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Text>
      <WorkoutButton title="›" onPress={() => move(1)} />
    </View>
    <View style={{ flexDirection: 'row' }}>{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day =>
      <Text key={day} style={[s.muted, { flex: 1, textAlign: 'center' }]}>{day}</Text>)}</View>
    <View style={{ gap: 4 }}>{Array.from({ length: cells.length / 7 }, (_, week) => <View key={week} style={{ flexDirection: 'row', gap: 2 }}>
      {cells.slice(week * 7, week * 7 + 7).map((date, index) => {
        if (!date) return <View key={index} style={{ flex: 1 }} />;
        const key = localDay(date.toISOString()); const count = counts.get(key) ?? 0;
        return <TouchableOpacity key={key} accessibilityRole="button" accessibilityState={{ selected: key === selected }}
          accessibilityLabel={`${date.toLocaleDateString(undefined, { dateStyle: 'full' })}, ${count} workout records`}
          onPress={() => setSelected(key)} style={[s.button, { flex: 1, paddingHorizontal: 0, paddingVertical: 4, gap: 2 }, key === selected && s.selected]}>
          <Text style={s.label}>{date.getDate()}</Text>
          <Text style={[s.muted, { fontFamily: Typography.fontFamily, fontSize: 10, lineHeight: 12 }]}>{count ? `● ${count}` : ' '}</Text>
        </TouchableOpacity>;
      })}
    </View>)}</View>
    <Text accessibilityRole="header" style={s.heading}>{selectedDate.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })}</Text>
    <MeditationSummary records={videos} />
    {sessions.map(item => {
      return <View key={item.id} style={s.card}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={[s.heading, { flex: 1 }]}>{item.plan.name}</Text>
          <WorkoutIconButton icon="trash-outline" label={`Delete ${item.plan.name} from history`} disabled={busy} destructive onPress={() => onDelete(item)} />
        </View>
        <Text style={s.muted}>{item.status === 'incomplete' ? 'Incomplete · not resumable' : 'Completed'}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} nestedScrollEnabled contentContainerStyle={{ flexDirection: 'row', gap: 6 }} accessibilityLabel={`${item.plan.name} exercise thumbnails`}>
          {item.plan.workoutType === 'running' ? <Image source={require('@/assets/images/workouts/running-session.png')} style={{ width: 48, height: 48, borderRadius: 8 }} contentFit="cover" /> : item.plan.exercises.length ? item.plan.exercises.map(exercise => <WorkoutMuscleImage key={exercise.id} exercise={exercise} muscle={exercise.muscle || 'Full body'} size={48} decorative />)
            : <WorkoutMuscleImage muscle={item.plan.targetMuscles?.[0] ?? 'Full body'} size={48} decorative />}
        </ScrollView>
        <WorkoutButton title="View session" onPress={() => router.push({ pathname: '/screens/WorkoutHistoryScreen', params: { id: item.id } } as Href)} />
      </View>;
    })}
    {videos.map(item => <View key={`video:${item.id}`} style={s.card}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons accessible={false} name="checkmark-circle" size={21} color="#438A55" />
        <Text style={[s.heading, { flex: 1 }]}>{item.title}</Text>
      </View>
      <Text style={s.muted}>{item.creator}</Text>
      <Text style={s.label}>{item.category === 'meditation' ? 'Meditation completed' : 'Video session completed'}</Text>
      {item.category === 'meditation' ? <Text style={s.muted}>{item.durationSeconds === undefined
        ? 'Meditation time not recorded' : `${meditationMinutes(item.durationSeconds)} min meditation time`}</Text>
        : item.healthMetrics && <WorkoutHeartRateSummary metrics={item.healthMetrics} />}
      {isExploreWorkoutVideoId(item.videoId) && <WorkoutButton title="Open video" disabled={busy}
        onPress={() => router.push({ pathname: '/screens/ScheduledWorkoutVideoScreen', params: { videoId: item.videoId } } as Href)} />}
    </View>)}
    {!sessions.length && !videos.length && <Text style={s.muted}>No workout records on this day.</Text>}
  </View>;
}
