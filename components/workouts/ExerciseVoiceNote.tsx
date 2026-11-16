import React, { useEffect, useRef, useState } from 'react';
import { Alert, AppState, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { assertAccount } from '@/services/accountData';
import { takeMealNote, type VoicePhase } from '@/services/mealVoiceSession';
import { interpretPlannedWorkoutNote } from '@/services/workoutVoiceService';
import { Colors } from '@/src/theme';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { applyPlannedVoiceDrafts, type PlannedSetVoiceDraft } from '@/src/workouts/plannedVoice';
import type { PlannedSet, WorkoutExercise } from '@/src/workouts/types';
import { WorkoutIconButton } from './WorkoutIconButton';
import { WorkoutButton } from './WorkoutUi';

/** Render at the editor root, inside its existing native Modal. */
export function ExerciseVoiceNote({ owner, exercise, onApply, onClose, closeRequestRef }: {
  owner: string; exercise: WorkoutExercise; onApply: (sets: PlannedSet[]) => void | Promise<void>; onClose: () => void;
  closeRequestRef?: React.MutableRefObject<(() => void) | null>;
}) {
  const s = useThemedStyles(styles); const color = useAppThemeColor();
  const [note, setNote] = useState('');
  const [rows, setRows] = useState<PlannedSetVoiceDraft[] | null>(null);
  const [phase, setPhase] = useState<VoicePhase | null>(null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const noteRef = useRef(''); const alive = useRef(true); const request = useRef(0); const working = useRef(false);
  const recording = useRef<AbortController | null>(null); const stopInput = useRef<AbortController | null>(null);
  const stopRecording = () => {
    const current = recording.current;
    recording.current = null; stopInput.current = null;
    current?.abort();
    if (alive.current) setPhase(null);
  };
  useEffect(() => {
    alive.current = true;
    const listener = AppState.addEventListener('change', state => {
      // iOS permission prompts can be briefly inactive; do not cancel the first
      // dictation while the user grants microphone/speech access.
      if (state !== 'background') return;
      stopRecording();
      request.current += 1; working.current = false;
      if (alive.current) setBusy(false);
    });
    return () => {
      alive.current = false; request.current += 1;
      listener.remove(); stopRecording();
    };
  }, []);
  const changeNote = (next: string) => {
    noteRef.current = next.slice(0, 4000); setNote(noteRef.current); setRows(null); setError('');
    if (next.length > 4000) {
      stopInput.current?.abort();
      setError('Voice notes can contain up to 4,000 characters. Review your text below.');
    }
  };
  const close = () => {
    const discard = () => { request.current += 1; stopRecording(); onClose(); };
    if (!noteRef.current.trim()) { discard(); return; }
    Alert.alert('Close voice note?', 'This note has not been applied to your sets.', [
      { text: 'Keep editing', style: 'cancel' }, { text: 'Discard note', style: 'destructive', onPress: discard },
    ]);
  };
  const closeHandler = useRef(close);
  closeHandler.current = close;
  useEffect(() => {
    if (!closeRequestRef) return;
    const requestClose = () => closeHandler.current();
    closeRequestRef.current = requestClose;
    return () => { if (closeRequestRef.current === requestClose) closeRequestRef.current = null; };
  }, [closeRequestRef]);
  const dictate = async () => {
    if (working.current || phase === 'finishing') return;
    if (recording.current) { stopInput.current?.abort(); return; }
    const session = new AbortController(); const end = new AbortController();
    recording.current = session; stopInput.current = end; setPhase('starting'); setRows(null); setError('');
    let captured: string | undefined;
    try {
      await assertAccount(owner);
      if (!alive.current || recording.current !== session) return;
      const result = await takeMealNote(noteRef.current, session.signal, end.signal,
        next => { if (alive.current && recording.current === session) setPhase(next); },
        next => { if (alive.current && recording.current === session) changeNote(next); }, 'workout');
      if (alive.current && recording.current === session) { changeNote(result); captured = result; }
    } catch (failure) {
      if (alive.current && recording.current === session) setError(failure instanceof Error ? failure.message : 'Could not record this note. You can type it below.');
    } finally {
      if (recording.current === session) {
        recording.current = null; stopInput.current = null;
        if (alive.current) { setPhase(null); if (captured?.trim()) void interpret(); }
      }
    }
  };
  const interpret = async () => {
    if (working.current || recording.current || !noteRef.current.trim()) return;
    working.current = true; setBusy(true); setError('');
    const current = ++request.current; const source = noteRef.current;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await assertAccount(owner);
      if (!alive.current || request.current !== current) return;
      const result = await Promise.race([
        interpretPlannedWorkoutNote(source, exercise),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('This took too long. Your note is still here; please try again.')), 50000); }),
      ]);
      await assertAccount(owner);
      if (alive.current && request.current === current) setRows(result);
    } catch (failure) {
      if (alive.current && request.current === current) setError(failure instanceof Error ? failure.message : 'Could not interpret this note. Edit your words and try again.');
    } finally {
      clearTimeout(timer);
      if (request.current === current) { working.current = false; if (alive.current) setBusy(false); }
    }
  };
  // Opening Voice Notes is the user's recording gesture. Delay until mount so
  // strict-effect cleanup can cancel an initial invocation before mic access.
  useEffect(() => {
    const start = setTimeout(() => void dictate(), 0);
    return () => clearTimeout(start);
  }, []);
  const apply = async () => {
    if (working.current || !rows?.length || recording.current) return;
    working.current = true; setBusy(true); setError('');
    const current = ++request.current;
    try {
      await assertAccount(owner);
      if (!alive.current || request.current !== current) return;
      const sets = applyPlannedVoiceDrafts(exercise.sets, rows);
      await onApply(sets);
      if (alive.current) onClose();
    } catch (failure) {
      if (alive.current && request.current === current) setError(failure instanceof Error ? failure.message : 'Check the set values before applying.');
    } finally {
      if (request.current === current) { working.current = false; if (alive.current) setBusy(false); }
    }
  };
  const missingUnits = rows?.some(row => row.weight !== null && row.weight > 0 && row.unit === null) ?? false;

  return <View style={s.overlay} accessibilityViewIsModal>
    <View style={s.dialog}>
      <View style={s.header}><Text accessibilityRole="header" style={s.title}>Voice Notes</Text>
        <WorkoutIconButton icon="close" label="Close voice note" onPress={close} />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
        <Text style={s.exercise}>{exercise.name || 'Exercise'}</Text>
        <Text style={s.hint}>Say the set number, reps and weight. For example: “Three sets: 12, 10 and 8 reps, all at 25 pounds.”</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: busy || phase === 'finishing' }}
          disabled={busy || phase === 'finishing'} onPress={() => void dictate()}
          style={[s.record, (busy || phase === 'finishing') && s.disabled]}>
          <Ionicons name={phase ? 'stop-circle-outline' : 'mic-outline'} size={22} color={color(Colors.primaryLight)} />
          <Text style={s.recordLabel}>{phase === 'starting' ? 'Starting microphone…' : phase === 'finishing' ? 'Finishing…' : phase === 'listening' ? 'Stop recording' : 'Record voice note'}</Text>
        </TouchableOpacity>
        {phase === 'listening' && <Text accessibilityLiveRegion="polite" style={s.hint}>Listening. Your spoken words will appear below.</Text>}
        <TextInput accessibilityLabel="Exercise voice note" multiline editable={!busy && !phase} value={note}
          maxLength={4000} placeholder="Your words appear here. You can also type or edit them."
          placeholderTextColor={color(Colors.textSecondary)} style={s.input} onChangeText={changeNote} />
        {!rows && !phase && <WorkoutButton title={busy ? 'Preparing review...' : 'Review'} disabled={busy || !note.trim()} onPress={() => void interpret()} />}
        {rows && <View style={s.review}>
          <Text style={s.reviewTitle}>Review</Text>
          <Text style={s.hint}>Unmentioned values stay unchanged.</Text>
          {rows.map(row => <View key={row.setNumber} style={s.set}>
            <Text style={s.values}><Text style={s.setTitle}>Set {row.setNumber}</Text>{' · '}{[
              row.reps !== null ? `${row.reps} reps` : null,
              row.weight !== null ? `${row.weight}${row.unit ? ` ${row.unit}` : ' · choose unit'}` : null,
              row.weight === null && row.unit !== null ? `Weight unit: ${row.unit} (existing load converted)` : null,
              row.basis === 'bodyweight' && row.weight === null ? 'No added weight' : null,
              row.seconds !== null ? `${row.seconds} s` : null,
              row.restSeconds !== null ? `${row.restSeconds} s rest` : null,
            ].filter(Boolean).join(' · ') || 'Keep existing values'}</Text>
            {row.weight !== null && row.weight > 0 && row.unit === null && <View style={s.units}>
              <Text style={s.hint}>Weight unit:</Text>
              {(['lb', 'kg'] as const).map(unit => <TouchableOpacity key={unit} accessibilityRole="button"
                accessibilityLabel={`Set ${row.setNumber} weight unit ${unit}`} disabled={busy}
                onPress={() => setRows(previous => previous?.map(value => value.setNumber === row.setNumber ? { ...value, unit } : value) ?? null)}
                style={s.unit}><Text style={s.recordLabel}>{unit.toUpperCase()}</Text></TouchableOpacity>)}
            </View>}
          </View>)}
          {missingUnits && <Text style={s.hint}>Choose lb or kg for the weights you did not specify.</Text>}
          <WorkoutButton title="Save & return" primary disabled={busy || !!phase || !rows.length || missingUnits} onPress={() => void apply()} />
        </View>}
        {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
        <Text style={s.hint}>Updates this exercise in your plan. Save the plan when you finish editing.</Text>
      </ScrollView>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 20, backgroundColor: 'rgba(0,0,0,0.65)', padding: 12, justifyContent: 'center' },
  dialog: { maxHeight: '92%', borderRadius: 20, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border },
  title: { color: Colors.text, fontSize: 20, fontWeight: '700' },
  content: { padding: 12, gap: 12 },
  exercise: { color: Colors.text, fontSize: 16, fontWeight: '700' },
  hint: { color: Colors.textSecondary, fontSize: 12, lineHeight: 18 },
  record: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: Colors.border, borderRadius: 10, paddingHorizontal: 10 },
  recordLabel: { color: Colors.text, fontSize: 13, fontWeight: '700' },
  input: { minHeight: 98, borderWidth: 1, borderColor: Colors.border, borderRadius: 10, padding: 10, color: Colors.text, backgroundColor: Colors.background, textAlignVertical: 'top', fontSize: 14, lineHeight: 20 },
  review: { gap: 8 }, reviewTitle: { color: Colors.text, fontSize: 15, fontWeight: '700' },
  set: { paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border, gap: 4 },
  setTitle: { color: Colors.text, fontSize: 13, fontWeight: '700' },
  values: { color: Colors.text, fontSize: 13, lineHeight: 20 },
  units: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  unit: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Colors.primaryLight, borderRadius: 8 },
  error: { color: Colors.primaryLight, fontSize: 13, lineHeight: 20 },
  disabled: { opacity: 0.5 },
});
