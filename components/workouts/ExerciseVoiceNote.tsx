import { Typography } from '@/src/theme/typography';
import React, { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { assertAccount } from '@/services/accountData';
import { takeMealNote, type VoicePhase } from '@/services/mealVoiceSession';
import { interpretPlannedWorkoutNote } from '@/services/workoutVoiceService';
import { Colors } from '@/src/theme';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { mergeVoiceTranscript } from '@/src/workouts/liveTranscript';
import { applyPlannedVoiceDrafts, type PlannedSetVoiceDraft } from '@/src/workouts/plannedVoice';
import { exerciseTracksWeight } from '@/src/workouts/setRules';
import type { PlannedSet, WorkoutExercise } from '@/src/workouts/types';
import { WorkoutIconButton } from './WorkoutIconButton';
import { WorkoutButton } from './WorkoutUi';
import { WorkoutSetReviewRow } from './WorkoutSetReviewRow';

/** Inline dictation updates the editor draft, never completed workout records. */
export function ExerciseVoiceNote({ owner, exercise, onApply, onClose }: {
  owner: string; exercise: WorkoutExercise; onApply: (sets: PlannedSet[]) => void; onClose: () => void;
}) {
  const allowWeight = exerciseTracksWeight(exercise);
  const s = useThemedStyles(styles); const color = useAppThemeColor();
  const [note, setNote] = useState('');
  const [rows, setRows] = useState<PlannedSetVoiceDraft[] | null>(null);
  const [phase, setPhase] = useState<VoicePhase | null>(null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const latestExercise = useRef(exercise); latestExercise.current = exercise;
  const speechText = useRef('');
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
  const receiveSpeech = (next: string) => {
    const merged = mergeVoiceTranscript(speechText.current, next, noteRef.current);
    speechText.current = next;
    changeNote(merged);
    return noteRef.current;
  };
  const close = () => { request.current += 1; stopRecording(); onClose(); };
  const previewRows = (nextRows: PlannedSetVoiceDraft[]) => {
    const safeRows = allowWeight ? nextRows : nextRows.map(row => ({ ...row, weight: null, basis: 'bodyweight' as const }));
    if (safeRows.some(row => row.weight !== null && row.weight > 0 && row.unit === null)) return;
    try { onApply(applyPlannedVoiceDrafts(latestExercise.current.sets, safeRows)); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Review your set values.'); }
  };
  const dictate = async () => {
    if (working.current || phase === 'finishing') return;
    if (recording.current) { stopInput.current?.abort(); return; }
    const session = new AbortController(); const end = new AbortController();
    speechText.current = noteRef.current;
    recording.current = session; stopInput.current = end; setPhase('starting'); setRows(null); setError('');
    let captured: string | undefined;
    try {
      await assertAccount(owner);
      if (!alive.current || recording.current !== session) return;
      const result = await takeMealNote(noteRef.current, session.signal, end.signal,
        next => { if (alive.current && recording.current === session) setPhase(next); },
        next => { if (alive.current && recording.current === session) receiveSpeech(next); }, 'workout');
      if (alive.current && recording.current === session) { captured = receiveSpeech(result); }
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
      if (alive.current && request.current === current) { setRows(result); previewRows(result); }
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
  const missingUnits = allowWeight && (rows?.some(row => row.weight !== null && row.weight > 0 && row.unit === null) ?? false);

  return <View style={s.inline}>
      <View style={s.header}><Text accessibilityRole="header" style={s.title}>Voice Notes</Text>
        <WorkoutIconButton icon="close" label="Close voice input" onPress={close} />
      </View>
        <Text style={s.hint}>{allowWeight ? 'Say the set number, reps and weight. For example: “Three sets: 12, 10 and 8 reps, all at 25 pounds.”' : 'Say the set number and repetitions or hold time. Weight is not used for this exercise.'}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: busy || phase === 'finishing' }}
          disabled={busy || phase === 'finishing'} onPress={() => void dictate()}
          style={[s.record, (busy || phase === 'finishing') && s.disabled]}>
          <Ionicons name={phase ? 'stop-circle-outline' : 'mic-outline'} size={22} color={color(Colors.primaryLight)} />
          <Text style={s.recordLabel}>{phase === 'starting' ? 'Starting microphone…' : phase === 'finishing' ? 'Finishing…' : phase === 'listening' ? 'Stop recording' : 'Record voice note'}</Text>
        </TouchableOpacity>
        {phase === 'listening' && <Text accessibilityLiveRegion="polite" style={s.hint}>Listening. Your spoken words will appear below.</Text>}
        <TextInput accessibilityLabel="Exercise voice note" multiline editable={!busy} value={note}
          maxLength={4000} placeholder="Your words appear here. You can also type or edit them."
          placeholderTextColor={color(Colors.textSecondary)} style={s.input} onChangeText={changeNote} />
        {!rows && (note.trim() || busy) && <WorkoutButton title={busy ? 'Preparing review...' : 'Review'} primary
          disabled={busy || !note.trim() || phase === 'finishing'} onPress={() => {
            if (recording.current) { stopInput.current?.abort(); return; }
            void interpret();
          }} />}
        {rows && <View style={s.review}>
          <Text style={s.reviewTitle}>Review</Text>
          <Text style={s.hint}>Unmentioned values stay unchanged.</Text>
          {rows.map(row => <WorkoutSetReviewRow key={row.setNumber} row={row} exerciseName={exercise.name} disabled={busy} showWeight={allowWeight}
            onChange={patch => {
              const next = rows.map(value => value.setNumber === row.setNumber ? { ...value, ...patch } : value);
              setRows(next); previewRows(next);
            }} />)}
          {missingUnits && <Text style={s.hint}>Choose lb or kg for the weights you did not specify.</Text>}
        </View>}
        {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
        {!!rows?.length && !missingUnits && <Text style={s.hint}>Updated in the sets below.</Text>}
  </View>;
}

const styles = StyleSheet.create({
  inline: { gap: 10, paddingVertical: 8 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border },
  title: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: Typography.sectionTitle, fontWeight: '700' },
  hint: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: Typography.caption, lineHeight: 18 },
  record: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: Colors.border, borderRadius: 10, paddingHorizontal: 10 },
  recordLabel: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 13, fontWeight: '600' },
  input: { fontFamily: Typography.fontFamily, minHeight: 98, borderWidth: 1, borderColor: Colors.border, borderRadius: 10, padding: 10, color: Colors.text, backgroundColor: Colors.background, textAlignVertical: 'top', fontSize: Typography.label, lineHeight: 20 },
  review: { gap: 8 }, reviewTitle: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 15, fontWeight: '700' },
  set: { paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border, gap: 4 },
  setTitle: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 13, fontWeight: '700' },
  values: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 13, lineHeight: 20 },
  units: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  unit: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Colors.primaryLight, borderRadius: 8 },
  error: { fontFamily: Typography.fontFamily, color: Colors.primaryLight, fontSize: 13, lineHeight: 20 },
  disabled: { opacity: 0.5 },
});
