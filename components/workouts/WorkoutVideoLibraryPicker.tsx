import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { assertAccount } from '@/services/accountData';
import { getSavedWorkoutVideos, isNonMuscleWorkoutVideoCategory, isSupportedWorkoutVideoUrl, type SavedWorkoutVideo } from '@/services/workoutVideoLibraryService';
import { Colors } from '@/src/theme';
import { Typography } from '@/src/theme/typography';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import type { WorkoutExercise } from '@/src/workouts/types';

type Props = { owner: string; exercise: WorkoutExercise; onSelect: (url: string) => void; disabled?: boolean };

/** Re-mount for an account change before its predecessor's library can appear. */
export function WorkoutVideoLibraryPicker(props: Props) {
  return <VideoLibraryPickerContent key={props.owner} {...props} />;
}

function normalizeMuscle(value?: string) {
  return (value ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function matchesExercise(video: SavedWorkoutVideo, exercise: WorkoutExercise) {
  if (!isSupportedWorkoutVideoUrl(video.url)) return false;
  if (exercise.stage === 'warmup') return video.category === 'Warm-up';
  if (exercise.stage === 'cooldown') return video.category === 'Cool-down';
  if (exercise.stage !== 'strength' || isNonMuscleWorkoutVideoCategory(video.category)) return false;
  const muscle = normalizeMuscle(exercise.muscle);
  return !!muscle && video.coverage === 'Specific muscle group' && normalizeMuscle(video.muscle) === muscle;
}

function VideoLibraryPickerContent({ owner, exercise, onSelect, disabled = false }: Props) {
  const s = useThemedStyles(styles); const color = useAppThemeColor();
  const [open, setOpen] = useState(false); const [loading, setLoading] = useState(false);
  const [videos, setVideos] = useState<SavedWorkoutVideo[]>([]); const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0); const [selecting, setSelecting] = useState<string | null>(null);
  const mounted = useRef(true); const selectionLock = useRef(false); const selectionRevision = useRef(0);
  const latest = useRef({ exercise, onSelect, disabled }); latest.current = { exercise, onSelect, disabled };
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; selectionRevision.current += 1; };
  }, []);
  useEffect(() => {
    if (!open) return;
    let active = true; setLoading(true); setError('');
    void (async () => {
      await assertAccount(owner);
      const saved = await getSavedWorkoutVideos(owner);
      await assertAccount(owner);
      if (active && mounted.current) setVideos(saved);
    })().catch(failure => {
      if (active && mounted.current) setError(failure instanceof Error ? failure.message : 'Could not load your video library.');
    }).finally(() => { if (active && mounted.current) setLoading(false); });
    return () => { active = false; };
  }, [open, owner, attempt]);
  const matching = videos.filter(video => matchesExercise(video, exercise));
  const subject = exercise.stage === 'warmup' ? 'warm-ups' : exercise.stage === 'cooldown' ? 'cool-downs' : exercise.muscle.trim();
  const canMatch = exercise.stage === 'warmup' || exercise.stage === 'cooldown' || (exercise.stage === 'strength' && !!normalizeMuscle(exercise.muscle));
  const blocked = disabled || selecting !== null;
  const choose = async (video: SavedWorkoutVideo) => {
    if (disabled || selectionLock.current || !matchesExercise(video, exercise)) return;
    selectionLock.current = true; setSelecting(video.id); setError('');
    const revision = ++selectionRevision.current;
    try {
      await assertAccount(owner);
      if (!mounted.current || selectionRevision.current !== revision) return;
      if (latest.current.disabled || !matchesExercise(video, latest.current.exercise)) return;
      latest.current.onSelect(video.url); setOpen(false);
    } catch (failure) {
      if (mounted.current && selectionRevision.current === revision) setError(failure instanceof Error ? failure.message : 'Could not select this video.');
    } finally {
      if (selectionRevision.current === revision) { selectionLock.current = false; if (mounted.current) setSelecting(null); }
    }
  };

  return <View style={s.container}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel="My Video Library"
      accessibilityState={{ expanded: open, disabled: blocked }} disabled={blocked}
      onPress={() => setOpen(value => !value)} style={[s.trigger, blocked && s.disabled]}>
      <Ionicons name="videocam-outline" size={19} color={color(Colors.text)} />
      <Text style={s.triggerLabel}>My Video Library</Text>
      <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={17} color={color(Colors.textSecondary)} />
    </TouchableOpacity>
    {open && <View style={s.panel}>
      <Text style={s.hint}>{canMatch ? `Choose a saved video for ${subject}.` : 'Choose a muscle group to see matching saved videos.'}</Text>
      {loading ? <View style={s.loading}><ActivityIndicator size="small" color={color(Colors.primary)} /><Text style={s.hint}>Loading your videos…</Text></View>
        : error ? <><Text accessibilityRole="alert" style={s.error}>{error}</Text>
          <TouchableOpacity accessibilityRole="button" disabled={blocked} onPress={() => setAttempt(value => value + 1)} style={s.retry}>
            <Text style={s.triggerLabel}>Retry</Text>
          </TouchableOpacity></>
        : !matching.length ? <Text style={s.hint}>{canMatch ? `No saved videos for ${subject} yet. Import one into My Video Library to use it here.` : 'No matching videos are available for this activity.'}</Text>
          : <ScrollView style={s.list} nestedScrollEnabled keyboardShouldPersistTaps="handled">
            {matching.map(video => <TouchableOpacity key={video.id} accessibilityRole="button"
              accessibilityLabel={`Use ${video.title || 'saved workout video'}`}
              accessibilityState={{ disabled: blocked, busy: selecting === video.id }} disabled={blocked}
              onPress={() => void choose(video)} style={[s.item, blocked && s.disabled]}>
              <Ionicons name="play-circle-outline" size={25} color={color(Colors.primaryLight)} />
              <View style={s.details}><Text numberOfLines={2} style={s.itemTitle}>{video.title || 'Saved workout video'}</Text>
                <Text style={s.hint}>{video.platform}{video.durationMinutes ? ` · ${video.durationMinutes} min` : ''}</Text></View>
              {selecting === video.id ? <ActivityIndicator size="small" color={color(Colors.primary)} /> : <Ionicons name="add-circle-outline" size={21} color={color(Colors.textSecondary)} />}
            </TouchableOpacity>)}
          </ScrollView>}
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  trigger: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: Colors.border, borderRadius: 10, paddingHorizontal: 12, backgroundColor: Colors.surface },
  triggerLabel: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 13, fontWeight: '600', flexShrink: 1 },
  panel: { gap: 8, borderWidth: 1, borderColor: Colors.border, borderRadius: 12, padding: 10, backgroundColor: Colors.surface },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  list: { maxHeight: 240 },
  item: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border },
  details: { flex: 1, minWidth: 0, gap: 3 },
  itemTitle: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 13, fontWeight: '600' },
  hint: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 12, lineHeight: 17 },
  error: { fontFamily: Typography.fontFamily, color: Colors.primaryLight, fontSize: 12, lineHeight: 17 },
  retry: { minHeight: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Colors.border, borderRadius: 8 },
  disabled: { opacity: 0.5 },
});
