import { HeaderFrame } from '@/components/HeaderFrame';
import { BackButton } from '@/components/BackButton';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { HomeButton } from '@/components/HomeButton';
import { WorkoutExerciseFormGuide } from '@/components/workouts/WorkoutExerciseFormGuide';
import { WorkoutMuscleImage } from '@/components/workouts/WorkoutMuscleImage';
import { WorkoutWeekdayPicker } from '@/components/workouts/WorkoutWeekdayPicker';
import { useAuth } from '@/src/auth/AuthProvider';
import { useAppTheme } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';
import { WEEKDAYS, localDay } from '@/src/workouts/domain';
import { getWorkoutProgram, getWorkoutProgramTrainingDayCount, type WorkoutProgram } from '@/src/workouts/programs';
import { getWorkoutRepeatWeekdays, nextAlternatingWeekAnchor, nextWorkoutScheduledDate } from '@/src/workouts/calendar';
import type { WorkoutExercise } from '@/src/workouts/types';
import { createRoutinePlan, saveWorkoutProgram } from '@/services/workoutProgramService';
import { plannedLoadLabel, startingLoadNote } from '@/src/workouts/startingLoads';

const weekday = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 6;
const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
const titleCase = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
type RoutinePreview = { routine: WorkoutProgram['routines'][number]; exercises: WorkoutExercise[]; warmupSeconds: number; cooldownSeconds: number };
const durationLabel = (seconds: number) => seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m${seconds % 60 ? ` ${seconds % 60}s` : ''}`;
const shortDate = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
function rotationTrainingDate(anchor: string, day: number, week: number): string {
  const date = new Date(`${anchor}T12:00:00`);
  date.setDate(date.getDate() + (day - date.getDay() + 7) % 7 + week * 7);
  return localDay(date.toISOString());
}

export default function WorkoutProgramScreen() {
  const params = useLocalSearchParams<{ programId?: string | string[]; schedule?: string | string[] }>();
  const id = Array.isArray(params.programId) ? params.programId[0] : params.programId;
  const schedule = Array.isArray(params.schedule) ? params.schedule[0] : params.schedule;
  const owner = useAuth().session?.user.id;
  const currentOwner = useRef(owner);
  currentOwner.current = owner;
  const isOwnerCurrent = useCallback((expected: string) => currentOwner.current === expected, []);
  return <WorkoutProgramContent key={`${owner ?? 'signed-out'}:${id ?? 'missing'}`} owner={owner} programId={id} openScheduleOnArrival={schedule === '1'} isOwnerCurrent={isOwnerCurrent} />;
}

function WorkoutProgramContent({ owner, programId, openScheduleOnArrival, isOwnerCurrent }: {
  owner: string | undefined; programId: string | undefined; openScheduleOnArrival: boolean; isOwnerCurrent: (owner: string) => boolean;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const colors = light
    ? { background: '#FFFFFF', card: '#F3F6FA', soft: '#EAF2FF', text: '#172334', muted: '#526175', border: '#D7E0EC', primary: '#1664D9', danger: '#B42332' }
    : { background: '#0D0B09', card: '#1D1814', soft: '#302219', text: '#F8F1E8', muted: '#D8C8B8', border: '#49382D', primary: '#A94724', danger: '#F39A9A' };
  const program = programId ? getWorkoutProgram(programId) : undefined;
  const alternating = program?.schedule?.kind === 'alternating';
  const trainingDayCount = program ? getWorkoutProgramTrainingDayCount(program) : 0;
  const [selectedWeekdays, setSelectedWeekdays] = useState<number[]>([]);
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() => Object.fromEntries((program?.routines ?? []).map(routine => [routine.id, true])));
  const [guide, setGuide] = useState<WorkoutExercise | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(openScheduleOnArrival);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saveFailed, setSaveFailed] = useState(false);
  const mounted = useRef(true);
  const saveLock = useRef(false);
  const revision = useRef(0);
  const screenFocused = useRef(focused);
  screenFocused.current = focused;
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; revision.current += 1; };
  }, []);
  useFocusEffect(useCallback(() => {
    screenFocused.current = true;
    return () => { screenFocused.current = false; revision.current += 1; };
  }, []));
  useEffect(() => {
    if (openScheduleOnArrival) { setGuide(null); setScheduleOpen(true); }
  }, [openScheduleOnArrival]);

  const preview = useMemo<{ routines: RoutinePreview[]; error: string }>(() => {
    if (!program) return { routines: [], error: '' };
    try {
      if (program.schedule?.kind === 'alternating' && program.routines.length !== 2) throw new Error('Unavailable alternating routines.');
      const routines = program.routines.map(routine => {
        // This temporary plan supplies canonical poster/guide data only. The
        // displayed schedule stays empty until the user chooses each weekday.
        const plan = createRoutinePlan(program, routine.id, 0);
        const exercises = plan.exercises.filter(exercise => exercise.stage === 'strength' || exercise.stage === 'cardio');
        if (exercises.length !== routine.exercises.length
          || exercises.some((exercise, index) => exercise.libraryId !== routine.exercises[index].libraryId)) throw new Error('Unavailable program exercise.');
        const stageSeconds = (stage: 'warmup' | 'cooldown') => plan.exercises.filter(exercise => exercise.stage === stage)
          .reduce((total, exercise) => total + exercise.sets.reduce((sum, set) => sum + (set.seconds ?? 0), 0), 0);
        return { routine, exercises, warmupSeconds: stageSeconds('warmup'), cooldownSeconds: stageSeconds('cooldown') };
      });
      return { routines, error: '' };
    } catch {
      return { routines: [], error: 'This program preview is unavailable. Go back and choose another program.' };
    }
  }, [program]);
  const selectedDays = WEEKDAY_ORDER.filter(day => selectedWeekdays.includes(day));
  const selectedCount = selectedDays.length;
  const selectionComplete = !!program && trainingDayCount > 0 && selectedCount === trainingDayCount
    && new Set(selectedDays).size === trainingDayCount;
  const rotationAnchor = alternating && selectionComplete ? nextAlternatingWeekAnchor(selectedDays, localDay(new Date().toISOString())) : null;

  const chooseDays = (values: number[]) => {
    if (saveLock.current || !program) return;
    const next = WEEKDAY_ORDER.filter(day => values.includes(day));
    if (next.length > trainingDayCount) {
      setError(`Choose exactly ${trainingDayCount} days. Deselect a day before choosing another.`); setSaveFailed(false); return;
    }
    setSelectedWeekdays(next); setError(''); setSaveFailed(false);
  };
  const clearDays = () => {
    if (saveLock.current) return;
    setSelectedWeekdays([]); setError(''); setSaveFailed(false);
  };
  const openSchedule = () => {
    if (saveLock.current) return;
    setGuide(null); setError(''); setSaveFailed(false); setScheduleOpen(true);
  };
  const closeSchedule = () => {
    // Keep the in-flight confirmation visible until its outcome is known.
    if (saveLock.current) return;
    revision.current += 1;
    setScheduleOpen(false); setError(''); setSaveFailed(false);
  };
  const save = async () => {
    if (!owner || !isOwnerCurrent(owner) || !screenFocused.current || !program || saveLock.current || preview.error) return;
    if (!selectionComplete) { setError(`Choose exactly ${trainingDayCount} training days.`); return; }
    let schedule: Record<string, number> | readonly number[] = [...selectedDays];
    if (!alternating) {
      const fixedDays: Record<string, number> = {};
      for (const [index, routine] of program.routines.entries()) {
        const day = selectedDays[index];
        if (!weekday(day)) return;
        fixedDays[routine.id] = day;
      }
      schedule = fixedDays;
    }
    saveLock.current = true;
    const attempt = ++revision.current;
    const isCurrent = () => mounted.current && screenFocused.current && isOwnerCurrent(owner) && attempt === revision.current;
    setBusy(true); setError(''); setSaveFailed(false);
    try {
      const plans = await saveWorkoutProgram(owner, program.id, schedule);
      if (!isCurrent()) return;
      // Existing program copies keep edited schedules, so navigate using the
      // actual saved plans instead of claiming the newly requested days won.
      const nextDates = plans.some(plan => !!plan.repeatCycle)
        ? plans.map(plan => nextWorkoutScheduledDate(plan, localDay(new Date().toISOString())))
          .filter((date): date is string => date !== null).sort() : [];
      const savedDay = nextDates[0] ? new Date(`${nextDates[0]}T12:00:00`).getDay()
        : plans.flatMap(plan => plan.repeatCycle ? getWorkoutRepeatWeekdays(plan) : plan.weekdays).find(weekday) ?? selectedDays[0];
      router.replace({ pathname: '/screens/WorkoutPlannerScreen', params: { day: String(savedDay), selection: String(Date.now()) } });
    } catch (failure) {
      if (isCurrent()) { setError(failure instanceof Error ? failure.message : 'Could not add this program. Please try again.'); setSaveFailed(true); }
    } finally {
      saveLock.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const panel = { backgroundColor: colors.card, borderColor: colors.border };
  const header = <HeaderFrame style={[styles.header, { borderBottomColor: colors.border }]}>
    <BackButton accessibilityRole="button" accessibilityLabel="Back to workout programs" onPress={() => router.back()} style={[styles.back, panel]} />
    <Text accessibilityRole="header" style={[styles.headerTitle, { color: colors.text }]}>Workout program</Text>
    <HomeButton />
  </HeaderFrame>;

  if (!program || preview.error) return <View style={[styles.screen, { backgroundColor: colors.background, paddingTop: insets.top }]}>
    {header}
    <View style={styles.unavailable}>
      <Ionicons name="barbell-outline" size={42} color={colors.primary} />
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Program unavailable</Text>
      <Text style={[styles.body, { color: colors.muted }]}>{preview.error || 'This workout program could not be found. Go back to browse the available programs.'}</Text>
      <TouchableOpacity accessibilityRole="button" onPress={() => router.replace('/screens/DiscoverWorkoutsScreen')} style={[styles.primary, { backgroundColor: colors.primary }]}>
        <Text style={styles.primaryText}>Browse workout programs</Text>
      </TouchableOpacity>
    </View>
  </View>;

  return <View style={[styles.screen, { backgroundColor: colors.background, paddingTop: insets.top }]}>
    {header}
    <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, { paddingBottom: 24 }]} keyboardShouldPersistTaps="handled">
      <View style={[styles.hero, { backgroundColor: colors.soft, borderColor: colors.border }]}>
        <View style={styles.badges}>
          <View style={[styles.badge, { backgroundColor: colors.primary }]}><Text style={styles.badgeText}>{titleCase(program.level)}</Text></View>
          <View style={[styles.badge, { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }]}>
            <Ionicons name={program.location === 'gym' ? 'barbell-outline' : 'home-outline'} size={14} color={colors.text} />
            <Text style={[styles.badgeText, { color: colors.text }]}>{program.location === 'gym' ? 'Gym' : 'Home'}</Text>
          </View>
        </View>
        <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}
          style={[styles.programTitle, { color: colors.text }]}>{program.name}</Text>
        <Text style={[styles.body, { color: colors.muted }]}>{program.description}</Text>
        <View style={styles.summary}>
          <Ionicons name="calendar-outline" size={20} color={colors.primary} />
          <Text style={[styles.summaryText, { color: colors.text }]}>{alternating ? `${trainingDayCount} training days each week` : `${program.routines.length} routines each week`}</Text>
        </View>
        {alternating && <Text style={[styles.small, { color: colors.muted }]}>Week 1: A · B · A. Week 2: B · A · B. Repeat every two weeks.</Text>}
        <Text style={[styles.small, { color: colors.muted }]}>
          <Text style={{ fontWeight: '700' }}>Equipment: </Text>{program.requiredEquipment.join(' · ')}
        </Text>
      </View>
      <View style={styles.sectionHeading}>
        <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>{alternating ? 'Your alternating routines' : 'Your weekly routines'}</Text>
        <Text style={[styles.small, { color: colors.muted }]}>Tap an exercise for its form guide. Add the program to choose your training days.</Text>
      </View>
      {preview.routines.map(({ routine, exercises, warmupSeconds, cooldownSeconds }, routineIndex) => {
        const open = expanded[routine.id] !== false;
        return <View key={routine.id} style={[styles.routine, panel]}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${alternating ? routine.name : `Day ${routineIndex + 1}, ${routine.name}`}, ${routine.exercises.length} exercises`}
            accessibilityHint={open ? 'Hide exercise preview' : 'Show exercise preview'} accessibilityState={{ expanded: open, disabled: busy }} disabled={busy}
            onPress={() => setExpanded(previous => ({ ...previous, [routine.id]: !open }))} style={styles.routineHeader}>
            <View style={[styles.ordinal, { backgroundColor: colors.soft }]}><Text style={[styles.ordinalText, { color: colors.primary }]}>{alternating ? String.fromCharCode(65 + routineIndex) : `Day ${routineIndex + 1}`}</Text></View>
            <View style={styles.routineCopy}>
              <Text accessibilityRole="header" style={[styles.routineTitle, { color: colors.text }]}>{routine.name}</Text>
              <Text style={[styles.small, { color: colors.muted }]}>{routine.exercises.length} exercises</Text>
            </View>
            <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={21} color={colors.muted} />
          </TouchableOpacity>
          <Text style={[styles.small, { color: colors.muted }]}>{routine.description}</Text>
          {open && <View style={[styles.exercises, { borderTopColor: colors.border }]}>
            {warmupSeconds > 0 && <View style={styles.guidedSummary}>
              <Ionicons name="sunny-outline" size={20} color={colors.primary} />
              <Text style={[styles.small, { color: colors.text }]}>Warm-up</Text>
              <Text style={[styles.small, { color: colors.muted, marginLeft: 'auto' }]}>{durationLabel(warmupSeconds)}</Text>
            </View>}
            {routine.exercises.map((entry, exerciseIndex) => {
              const exercise = exercises[exerciseIndex];
              const repetitionBased = entry.reps !== undefined;
              const repetitionDefault = entry.reps === null;
              const defaultReps = repetitionDefault ? exercise.sets[0]?.reps : null;
              const range = entry.reps != null
                ? entry.reps.min === entry.reps.max ? String(entry.reps.min) : `${entry.reps.min}–${entry.reps.max}`
                : typeof defaultReps === 'number' && Number.isInteger(defaultReps) && defaultReps > 0 ? String(defaultReps) : null;
              const seconds = entry.reps === undefined ? entry.seconds ?? exercise.sets[0]?.seconds : null;
              const editableDefault = entry.reps === undefined && entry.seconds === null;
              const validSeconds = typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0;
              const target = repetitionBased ? range !== null ? `${entry.sets} sets × ${range} reps${repetitionDefault ? ' · editable default' : ''}` : `${entry.sets} sets · choose repetitions`
                : validSeconds ? `${entry.sets} sets × ${seconds}s${editableDefault ? ' · editable default' : ''}` : `${entry.sets} timed sets · choose duration`;
              const spokenTarget = repetitionBased ? range !== null ? `${entry.sets} sets of ${range} reps${repetitionDefault ? ', editable default repetition target' : ''}` : `${entry.sets} sets, choose repetitions`
                : validSeconds ? `${entry.sets} sets of ${seconds} seconds${editableDefault ? ', editable default duration' : ''}` : `${entry.sets} timed sets, choose duration`;
              return <View key={`${entry.libraryId}:${exerciseIndex}`} style={styles.exerciseBlock}>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${entry.sourceName}, ${spokenTarget}. Open form guide.`}
                  accessibilityState={{ disabled: busy }} disabled={busy} activeOpacity={0.8} onPress={() => { if (!saveLock.current) setGuide(exercise); }} style={styles.exercise}>
                  <WorkoutMuscleImage muscle={exercise.muscle} exercise={exercise} size={76} decorative style={{ borderRadius: 6 }} />
                  <View style={styles.exerciseCopy}>
                    <Text style={[styles.exerciseName, { color: colors.text }]}>{entry.sourceName}</Text>
                    <Text style={[styles.small, { color: colors.muted }]}>{exercise.muscle}</Text>
                    <Text style={[styles.target, { color: colors.primary }]}>{target}</Text>
                    {exercise.sets[0] && <Text style={[styles.small, { color: colors.muted }]}>{plannedLoadLabel(exercise.sets[0])}</Text>}
                    {!!startingLoadNote(exercise) && <Text style={[styles.small, { color: colors.muted }]}>{startingLoadNote(exercise)}</Text>}
                  </View>
                  <Ionicons name="information-circle-outline" size={21} color={colors.primary} />
                </TouchableOpacity>
                {!!entry.variantNote && <Text style={[styles.variantNote, { color: colors.muted }]}>{entry.variantNote}</Text>}
              </View>;
            })}
            {cooldownSeconds > 0 && <View style={styles.guidedSummary}>
              <Ionicons name="leaf-outline" size={20} color={colors.primary} />
              <Text style={[styles.small, { color: colors.text }]}>Cool-down</Text>
              <Text style={[styles.small, { color: colors.muted, marginLeft: 'auto' }]}>{durationLabel(cooldownSeconds)}</Text>
            </View>}
          </View>}
        </View>;
      })}
      {!!program.notes.length && <View style={[styles.note, panel]}>
        <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>Program notes</Text>
        {program.notes.map(note => <Text key={note} style={[styles.small, { color: colors.muted }]}>{note}</Text>)}
      </View>}
      <Text style={[styles.small, { color: colors.muted }]}>Existing saved copies keep their edited schedules and targets when you add this program again.</Text>
    </ScrollView>
    <View style={[styles.footer, { backgroundColor: colors.background, borderTopColor: colors.border, paddingBottom: insets.bottom + 12 }]}>
      <View style={styles.footerContent}>
        <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: busy }} disabled={busy} onPress={openSchedule}
          style={[styles.primary, { backgroundColor: colors.primary, opacity: busy ? 0.55 : 1 }]}>
          <Ionicons name="add" size={23} color="#FFFFFF" />
          <Text style={styles.primaryText}>Add program to my schedule</Text>
        </TouchableOpacity>
      </View>
    </View>
    <Modal transparent animationType="slide" visible={scheduleOpen && focused} onRequestClose={closeSchedule}>
      <View style={[styles.sheetBackdrop, { paddingTop: insets.top + 16 }]}>
        <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: colors.background, borderColor: colors.border }]}>
          <View style={[styles.sheetHeader, { borderBottomColor: colors.border }]}>
            <View style={styles.routineCopy}>
              <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>Choose training days</Text>
              <Text style={[styles.small, { color: colors.muted }]}>{program.name}</Text>
            </View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close scheduling" accessibilityState={{ disabled: busy }} disabled={busy}
              onPress={closeSchedule} style={[styles.back, panel]}><Ionicons name="close" size={23} color={colors.text} /></TouchableOpacity>
          </View>
          <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.scheduleContent} keyboardShouldPersistTaps="handled">
            <View style={styles.dayHeader}>
              <Text style={[styles.exerciseName, { color: colors.text }]}>Select {trainingDayCount} days</Text>
              {!!selectedCount && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Clear selected training days" disabled={busy}
                onPress={clearDays} style={styles.clear}><Text style={[styles.clearText, { color: colors.primary }]}>Clear</Text></TouchableOpacity>}
            </View>
            <WorkoutWeekdayPicker value={selectedDays} multiple disabled={busy} onChange={chooseDays} />
            <Text style={[styles.small, { color: colors.muted }]}>{alternating ? 'A and B alternate across your selected days. The rotation starts with a full week next Monday.' : 'Routines follow the selected days in Monday-to-Sunday order.'}</Text>
            {rotationAnchor && <View style={styles.assignmentPreview}>
              <Text style={[styles.assignment, { color: colors.text }]}>Starts {shortDate(rotationTrainingDate(rotationAnchor, selectedDays[0], 0))}</Text>
              {[0, 1].map(week => <View key={week} style={styles.assignmentPreview}>
                <Text style={[styles.assignment, { color: colors.primary }]}>Week {week + 1}</Text>
                {selectedDays.map((day, index) => <Text key={day} style={[styles.small, { color: colors.text }]}>
                  {shortDate(rotationTrainingDate(rotationAnchor, day, week))} — {program.routines[(index + week) % 2].name}
                </Text>)}
              </View>)}
            </View>}
            {!alternating && !!selectedCount && <View style={styles.assignmentPreview}>
              {selectedDays.map((day, index) => <Text key={day} style={[styles.assignment, { color: colors.text }]}>
                {WEEKDAYS[day].slice(0, 3)} — {program.routines[index].name}
              </Text>)}
            </View>}
            <Text style={[styles.small, { color: colors.muted }]}>Existing saved routines keep their schedules and edits.</Text>
          </ScrollView>
          <View style={[styles.sheetFooter, { borderTopColor: colors.border, paddingBottom: insets.bottom + 12 }]}>
            {!!error && <Text accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>{error}</Text>}
            <Text accessibilityLiveRegion="polite" style={[styles.small, { color: colors.muted }]}>{selectedCount} of {trainingDayCount} training days selected</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: busy || !!owner && !selectionComplete, busy }}
              disabled={busy || !!owner && !selectionComplete} onPress={() => { if (owner) void save(); else router.push('/screens/SignInScreen'); }}
              style={[styles.primary, { backgroundColor: colors.primary, opacity: busy || !!owner && !selectionComplete ? 0.55 : 1 }]}>
              {busy ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name="calendar-outline" size={21} color="#FFFFFF" />}
              <Text style={styles.primaryText}>{busy ? 'Saving routines…' : !owner ? 'Sign in to add program' : saveFailed ? 'Try adding program again' : 'Save program'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
    {guide && <WorkoutExerciseFormGuide exercise={guide} active={focused} onClose={() => setGuide(null)} />}
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1 },
  back: { minWidth: 44, minHeight: 44, borderRadius: 6, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, fontFamily: Typography.fontFamily, fontSize: Typography.sectionTitle, fontWeight: '700' },
  scroll: { flex: 1 },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 18, gap: 16 },
  hero: { borderRadius: 6, borderWidth: 1, padding: 18, gap: 12 },
  title: { fontFamily: Typography.fontFamily, fontSize: 28, lineHeight: 35, fontWeight: '800' },
  programTitle: { fontFamily: Typography.fontFamily, fontSize: 20, lineHeight: 26, fontWeight: '800' },
  body: { fontFamily: Typography.fontFamily, fontSize: Typography.body, lineHeight: 23 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 6 },
  badgeText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  summaryText: { flex: 1, fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '600' },
  note: { padding: 15, gap: 8, borderWidth: 1, borderRadius: 6 },
  sectionHeading: { gap: 6, marginTop: 4 },
  sectionTitle: { flexShrink: 1, fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, lineHeight: 24, fontWeight: '700' },
  small: { fontFamily: Typography.fontFamily, fontSize: 13, lineHeight: 20 },
  routine: { padding: 14, gap: 10, borderWidth: 1, borderRadius: 6 },
  routineHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  ordinal: { minWidth: 62, minHeight: 42, paddingHorizontal: 8, flexShrink: 0, alignItems: 'center', justifyContent: 'center', borderRadius: 6 },
  ordinalText: { fontFamily: Typography.fontFamily, fontSize: 14, fontWeight: '800' },
  routineCopy: { flex: 1, minWidth: 0, gap: 3 },
  routineTitle: { fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, lineHeight: 24, fontWeight: '700' },
  dayHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  clear: { minHeight: 44, minWidth: 48, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  clearText: { fontFamily: Typography.fontFamily, fontSize: 13, fontWeight: '600' },
  exercises: { marginTop: 4, borderTopWidth: 1, paddingTop: 12, gap: 14 },
  guidedSummary: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 },
  exerciseBlock: { gap: 5 },
  exercise: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 80 },
  exerciseCopy: { flex: 1, minWidth: 0, gap: 3 },
  exerciseName: { fontFamily: Typography.fontFamily, fontSize: 15, lineHeight: 21, fontWeight: '700' },
  target: { fontFamily: Typography.fontFamily, fontSize: 13, lineHeight: 19, fontWeight: '700' },
  variantNote: { fontFamily: Typography.fontFamily, fontSize: 12, lineHeight: 18 },
  footer: { borderTopWidth: 1, paddingTop: 12, paddingHorizontal: 16 },
  footerContent: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: 8 },
  primary: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 9, paddingHorizontal: 15, paddingVertical: 14, minHeight: 52, borderRadius: 6 },
  primaryText: { flexShrink: 1, fontFamily: Typography.fontFamily, fontSize: 15, lineHeight: 21, fontWeight: '700', color: '#FFFFFF', textAlign: 'center' },
  error: { fontFamily: Typography.fontFamily, fontSize: 14, lineHeight: 20 },
  unavailable: { flex: 1, padding: 24, gap: 16, justifyContent: 'center' },
  sheetBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { width: '100%', maxWidth: 720, maxHeight: '95%', alignSelf: 'center', borderTopLeftRadius: 6, borderTopRightRadius: 6, borderWidth: 1, overflow: 'hidden' },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderBottomWidth: 1 },
  sheetScroll: { flexGrow: 0, flexShrink: 1 },
  scheduleContent: { padding: 16, gap: 12 },
  assignmentPreview: { gap: 6 },
  assignment: { fontFamily: Typography.fontFamily, fontSize: 14, lineHeight: 21, fontWeight: '600' },
  sheetFooter: { paddingTop: 12, paddingHorizontal: 16, gap: 8, borderTopWidth: 1 },
});
