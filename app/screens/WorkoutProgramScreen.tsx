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
import { WEEKDAYS } from '@/src/workouts/domain';
import { getWorkoutProgram, type WorkoutProgram } from '@/src/workouts/programs';
import type { WorkoutExercise } from '@/src/workouts/types';
import { createRoutinePlan, saveWorkoutProgram } from '@/services/workoutProgramService';

const weekday = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 6;
const titleCase = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
type RoutinePreview = { routine: WorkoutProgram['routines'][number]; exercises: WorkoutExercise[] };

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
  const [days, setDays] = useState<Partial<Record<string, number>>>({});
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
      const routines = program.routines.map(routine => {
        // This temporary plan supplies canonical poster/guide data only. The
        // displayed schedule stays empty until the user chooses each weekday.
        const exercises = createRoutinePlan(program, routine.id, 0).exercises.filter(exercise => exercise.stage === 'strength');
        if (exercises.length !== routine.exercises.length
          || exercises.some((exercise, index) => exercise.libraryId !== routine.exercises[index].libraryId)) throw new Error('Unavailable program exercise.');
        return { routine, exercises };
      });
      return { routines, error: '' };
    } catch {
      return { routines: [], error: 'This program preview is unavailable. Go back and choose another program.' };
    }
  }, [program]);
  const selectedDays = program?.routines.map(routine => days[routine.id]) ?? [];
  const selectedCount = selectedDays.filter(weekday).length;
  const selectionComplete = !!program && program.routines.length > 0 && selectedCount === program.routines.length
    && new Set(selectedDays).size === program.routines.length;

  const chooseDay = (routineId: string, values: number[]) => {
    if (saveLock.current || !program) return;
    const day = values[0];
    if (!weekday(day)) return;
    const conflict = program.routines.find(routine => routine.id !== routineId && days[routine.id] === day);
    if (conflict) { setError(`${WEEKDAYS[day]} is already selected for ${conflict.name}. Choose a different day.`); setSaveFailed(false); return; }
    setDays(previous => ({ ...previous, [routineId]: day })); setError(''); setSaveFailed(false);
  };
  const clearDay = (routineId: string) => {
    if (saveLock.current) return;
    setDays(previous => { const next = { ...previous }; delete next[routineId]; return next; });
    setError(''); setSaveFailed(false);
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
    if (!selectionComplete) { setError('Choose one different weekday for each routine.'); return; }
    const schedule: Record<string, number> = {};
    for (const routine of program.routines) {
      const day = days[routine.id];
      if (!weekday(day)) return;
      schedule[routine.id] = day;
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
      const savedDay = plans.flatMap(plan => plan.weekdays).find(weekday) ?? schedule[program.routines[0].id];
      router.replace({ pathname: '/screens/WorkoutPlannerScreen', params: { day: String(savedDay), selection: String(Date.now()) } });
    } catch (failure) {
      if (isCurrent()) { setError(failure instanceof Error ? failure.message : 'Could not add this program. Please try again.'); setSaveFailed(true); }
    } finally {
      saveLock.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const panel = { backgroundColor: colors.card, borderColor: colors.border };
  const header = <View style={[styles.header, { borderBottomColor: colors.border }]}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to workout programs" onPress={() => router.back()} style={[styles.back, panel]}>
      <Ionicons name="arrow-back" size={24} color={colors.text} />
    </TouchableOpacity>
    <Text accessibilityRole="header" style={[styles.headerTitle, { color: colors.text }]}>Workout program</Text>
    <HomeButton />
  </View>;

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
        <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{program.name}</Text>
        <Text style={[styles.body, { color: colors.muted }]}>{program.description}</Text>
        <View style={styles.summary}>
          <Ionicons name="calendar-outline" size={20} color={colors.primary} />
          <Text style={[styles.summaryText, { color: colors.text }]}>{program.routines.length} routines each week</Text>
        </View>
      </View>
      <View style={[styles.note, panel]}>
        <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>Equipment</Text>
        <Text style={[styles.body, { color: colors.muted }]}>{program.requiredEquipment.join(' · ')}</Text>
        {program.equipmentNotes.map(note => <Text key={note} style={[styles.small, { color: colors.muted }]}>{note}</Text>)}
      </View>
      <View style={[styles.note, panel]}>
        <View style={styles.summary}><Ionicons name="play-circle-outline" size={21} color={colors.primary} /><Text style={[styles.sectionTitle, { color: colors.text }]}>Guided warm-up included</Text></View>
        <Text style={[styles.small, { color: colors.muted }]}>Warm-up videos advance automatically, using the app's editable timing.</Text>
        <Text style={[styles.small, { color: colors.muted }]}>Saved sets start at the lower end of each rep range. Choose your own weights, then edit targets and rest in your saved routine.</Text>
        <Text style={[styles.small, { color: colors.muted }]}>The source does not specify rest intervals or a progression scheme. Rest starts at the app's editable 60-second default.</Text>
      </View>
      <View style={styles.sectionHeading}>
        <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>Your weekly routines</Text>
        <Text style={[styles.small, { color: colors.muted }]}>Tap an exercise for its form guide. Add the program to choose your training days.</Text>
      </View>
      {preview.routines.map(({ routine, exercises }, routineIndex) => {
        const open = expanded[routine.id] !== false;
        return <View key={routine.id} style={[styles.routine, panel]}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${routine.name}, ${routine.exercises.length} exercises`}
            accessibilityHint={open ? 'Hide exercise preview' : 'Show exercise preview'} accessibilityState={{ expanded: open, disabled: busy }} disabled={busy}
            onPress={() => setExpanded(previous => ({ ...previous, [routine.id]: !open }))} style={styles.routineHeader}>
            <View style={[styles.ordinal, { backgroundColor: colors.soft }]}><Text style={[styles.ordinalText, { color: colors.primary }]}>{String(routineIndex + 1).padStart(2, '0')}</Text></View>
            <View style={styles.routineCopy}>
              <Text accessibilityRole="header" style={[styles.routineTitle, { color: colors.text }]}>{routine.name}</Text>
              <Text style={[styles.small, { color: colors.muted }]}>{routine.exercises.length} exercises</Text>
            </View>
            <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={21} color={colors.muted} />
          </TouchableOpacity>
          <Text style={[styles.small, { color: colors.muted }]}>{routine.description}</Text>
          {open && <View style={[styles.exercises, { borderTopColor: colors.border }]}>
            {routine.exercises.map((entry, exerciseIndex) => {
              const exercise = exercises[exerciseIndex];
              const range = entry.reps.min === entry.reps.max ? String(entry.reps.min) : `${entry.reps.min}–${entry.reps.max}`;
              return <View key={`${entry.libraryId}:${exerciseIndex}`} style={styles.exerciseBlock}>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${entry.sourceName}, ${entry.sets} sets of ${range} reps. Open form guide.`}
                  accessibilityState={{ disabled: busy }} disabled={busy} activeOpacity={0.8} onPress={() => { if (!saveLock.current) setGuide(exercise); }} style={styles.exercise}>
                  <WorkoutMuscleImage muscle={exercise.muscle} exercise={exercise} size={76} decorative style={{ borderRadius: 13 }} />
                  <View style={styles.exerciseCopy}>
                    <Text style={[styles.exerciseName, { color: colors.text }]}>{entry.sourceName}</Text>
                    <Text style={[styles.small, { color: colors.muted }]}>{exercise.muscle}</Text>
                    <Text style={[styles.target, { color: colors.primary }]}>{entry.sets} sets × {range} reps</Text>
                  </View>
                  <Ionicons name="information-circle-outline" size={21} color={colors.primary} />
                </TouchableOpacity>
                {!!entry.variantNote && <Text style={[styles.variantNote, { color: colors.muted }]}>{entry.variantNote}</Text>}
              </View>;
            })}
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
            <Text style={[styles.small, { color: colors.muted }]}>Choose one different weekday for each routine.</Text>
            {program.routines.map(routine => {
              const day = days[routine.id];
              return <View key={routine.id} style={[styles.scheduleRoutine, panel]}>
                <View style={styles.dayHeader}>
                  <View style={styles.routineCopy}>
                    <Text style={[styles.exerciseName, { color: colors.text }]}>{routine.name}</Text>
                    <Text style={[styles.small, { color: colors.muted }]}>{weekday(day) ? WEEKDAYS[day] : 'Choose a day'}</Text>
                  </View>
                  {weekday(day) && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Clear selected day for ${routine.name}`} disabled={busy}
                    onPress={() => clearDay(routine.id)} style={styles.clear}><Text style={[styles.clearText, { color: colors.primary }]}>Clear</Text></TouchableOpacity>}
                </View>
                <WorkoutWeekdayPicker value={weekday(day) ? [day] : []} multiple={false} disabled={busy} onChange={values => chooseDay(routine.id, values)} />
              </View>;
            })}
            <Text style={[styles.small, { color: colors.muted }]}>Existing saved routines keep their schedules and edits.</Text>
          </ScrollView>
          <View style={[styles.sheetFooter, { borderTopColor: colors.border, paddingBottom: insets.bottom + 12 }]}>
            {!!error && <Text accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>{error}</Text>}
            <Text accessibilityLiveRegion="polite" style={[styles.small, { color: colors.muted }]}>{selectedCount} of {program.routines.length} training days selected</Text>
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
  back: { minWidth: 44, minHeight: 44, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, fontFamily: Typography.fontFamily, fontSize: Typography.sectionTitle, fontWeight: '700' },
  scroll: { flex: 1 },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 18, gap: 16 },
  hero: { borderRadius: 22, borderWidth: 1, padding: 18, gap: 12 },
  title: { fontFamily: Typography.fontFamily, fontSize: 28, lineHeight: 35, fontWeight: '800' },
  body: { fontFamily: Typography.fontFamily, fontSize: Typography.body, lineHeight: 23 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 6 },
  badgeText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  summaryText: { flex: 1, fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '600' },
  note: { padding: 15, gap: 8, borderWidth: 1, borderRadius: 17 },
  sectionHeading: { gap: 6, marginTop: 4 },
  sectionTitle: { flexShrink: 1, fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, lineHeight: 24, fontWeight: '700' },
  small: { fontFamily: Typography.fontFamily, fontSize: 13, lineHeight: 20 },
  routine: { padding: 14, gap: 10, borderWidth: 1, borderRadius: 20 },
  routineHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  ordinal: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  ordinalText: { fontFamily: Typography.fontFamily, fontSize: 17, fontWeight: '800' },
  routineCopy: { flex: 1, minWidth: 0, gap: 3 },
  routineTitle: { fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, lineHeight: 24, fontWeight: '700' },
  dayHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  clear: { minHeight: 44, minWidth: 48, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  clearText: { fontFamily: Typography.fontFamily, fontSize: 13, fontWeight: '600' },
  exercises: { marginTop: 4, borderTopWidth: 1, paddingTop: 12, gap: 14 },
  exerciseBlock: { gap: 5 },
  exercise: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 80 },
  exerciseCopy: { flex: 1, minWidth: 0, gap: 3 },
  exerciseName: { fontFamily: Typography.fontFamily, fontSize: 15, lineHeight: 21, fontWeight: '700' },
  target: { fontFamily: Typography.fontFamily, fontSize: 13, lineHeight: 19, fontWeight: '700' },
  variantNote: { fontFamily: Typography.fontFamily, fontSize: 12, lineHeight: 18 },
  footer: { borderTopWidth: 1, paddingTop: 12, paddingHorizontal: 16 },
  footerContent: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: 8 },
  primary: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 9, paddingHorizontal: 15, paddingVertical: 14, minHeight: 52, borderRadius: 16 },
  primaryText: { flexShrink: 1, fontFamily: Typography.fontFamily, fontSize: 15, lineHeight: 21, fontWeight: '700', color: '#FFFFFF', textAlign: 'center' },
  error: { fontFamily: Typography.fontFamily, fontSize: 14, lineHeight: 20 },
  unavailable: { flex: 1, padding: 24, gap: 16, justifyContent: 'center' },
  sheetBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { width: '100%', maxWidth: 720, maxHeight: '95%', alignSelf: 'center', borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, overflow: 'hidden' },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderBottomWidth: 1 },
  sheetScroll: { flexGrow: 0, flexShrink: 1 },
  scheduleContent: { padding: 16, gap: 12 },
  scheduleRoutine: { paddingHorizontal: 12, paddingBottom: 12, gap: 8, borderWidth: 1, borderRadius: 16 },
  sheetFooter: { paddingTop: 12, paddingHorizontal: 16, gap: 8, borderTopWidth: 1 },
});
