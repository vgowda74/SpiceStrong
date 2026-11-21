import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { takeMealNote, type VoicePhase } from '@/services/mealVoiceSession';
import { mergeVoiceTranscript } from '@/src/workouts/liveTranscript';
import { interpretWorkoutNote } from '@/services/workoutVoiceService';
import { assertAccount } from '@/services/accountData';
import { clearWorkoutVoiceDraft, readWorkoutVoiceDraft, saveWorkoutVoiceDraft } from '@/services/workoutVoiceDraftService';
import { useThemedStyles } from '@/src/theme/AppTheme';
import { validateValues } from '@/src/workouts/domain';
import { exerciseTracksWeight, exerciseUsesTimedSets } from '@/src/workouts/setRules';
import type { WorkoutExercise, WorkoutVoiceDraft } from '@/src/workouts/types';
import { WorkoutButton, workoutStyles } from './WorkoutUi';
import { WorkoutSetReviewRow } from './WorkoutSetReviewRow';

export function WorkoutVoiceLogger({ owner, sessionId, exercise, onClose, onConfirm, completionMode = false }: {
  completionMode?: boolean; owner: string; sessionId: string; exercise: WorkoutExercise; onClose: () => void; onConfirm: (rows: WorkoutVoiceDraft[], transcript: string) => Promise<void>;
}) {
  const s = useThemedStyles(workoutStyles); const insets = useSafeAreaInsets();
  const freeform = exercise.stage === 'warmup' || exercise.stage === 'cooldown';
  const allowWeight = exerciseTracksWeight(exercise);
  const timed = exerciseUsesTimedSets(exercise);
  const normalizeRows = (rows: WorkoutVoiceDraft[]) => rows.map(row => ({ ...row,
    reps: timed ? null : row.reps, seconds: timed ? row.seconds ?? 30 : row.seconds,
    weight: allowWeight ? row.weight : null, basis: allowWeight ? row.basis : 'bodyweight' as const,
  }));
  const [manualRows] = useState<WorkoutVoiceDraft[]>(() => normalizeRows(exercise.sets.map((set, index) => ({
    setNumber: index + 1, reps: set.reps, weight: set.weight, seconds: set.seconds, unit: set.unit, basis: set.basis,
  }))));
  const [note, setNote] = useState(''); const [rows, setRows] = useState<WorkoutVoiceDraft[] | null>(freeform ? null : manualRows);
  const visibleRows = rows ?? manualRows;
  const [phase, setPhase] = useState<VoicePhase | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [ready, setReady] = useState(false); const [storageError, setStorageError] = useState('');
  const recording = useRef<AbortController | null>(null); const stopInput = useRef<AbortController | null>(null);
  const alive = useRef(true); const parsing = useRef(false);
  const revision = useRef(0); const noteRef = useRef(''); const rowsRef = useRef<WorkoutVoiceDraft[] | null>(freeform ? null : manualRows);
  const confirmed = useRef(false); const speechText = useRef('');
  const completeAfterRecording = useRef(false);
  const saveLocal = (nextNote = noteRef.current, nextRows = rowsRef.current, atRevision = revision.current) => {
    void saveWorkoutVoiceDraft(owner, sessionId, exercise.id, { version: 1, note: nextNote, rows: nextRows }).then(() => {
      if (alive.current && revision.current === atRevision) setStorageError('');
    }).catch(() => {
      if (alive.current && revision.current === atRevision) setStorageError('This draft could not be saved on this device. Your visible note is still here. Retry saving it before leaving.');
    });
  };
  const changeDraft = (nextNote: string, nextRows: WorkoutVoiceDraft[] | null) => {
    if (!alive.current || confirmed.current) return;
    revision.current += 1; noteRef.current = nextNote; rowsRef.current = nextRows;
    setNote(nextNote); setRows(nextRows); saveLocal(nextNote, nextRows, revision.current);
  };
  const receiveSpeech = (next: string) => {
    const merged = mergeVoiceTranscript(speechText.current, next, noteRef.current).slice(0, 4000);
    speechText.current = next;
    changeDraft(merged, null);
    return merged;
  };
  useEffect(() => {
    let current = true; const initialRevision = revision.current;
    void readWorkoutVoiceDraft(owner, sessionId, exercise.id).then(saved => {
      if (!current || !alive.current || revision.current !== initialRevision || !saved) return;
      const restored = saved.rows ? normalizeRows(saved.rows) : !saved.note.trim() && !freeform ? manualRows : null;
      noteRef.current = saved.note; rowsRef.current = restored; setNote(saved.note); setRows(restored);
    }).catch(() => {
      if (current && alive.current) setStorageError('Could not restore the saved draft. You can type a new note; it will not be replaced by a late restore.');
    }).finally(() => { if (current && alive.current) setReady(true); });
    return () => { current = false; };
  }, [owner, sessionId, exercise.id]);
  const saveAndClose = async () => {
    if (parsing.current) return;
    recording.current?.abort(); recording.current = null; stopInput.current = null; setPhase(null);
    parsing.current = true; setBusy(true);
    try {
      await saveWorkoutVoiceDraft(owner, sessionId, exercise.id, { version: 1, note: noteRef.current, rows: rowsRef.current });
      if (alive.current) onClose();
    } catch {
      if (alive.current) setStorageError('This draft could not be saved on this device. Your visible note is still here. Retry saving it before leaving.');
    } finally { parsing.current = false; if (alive.current) setBusy(false); }
  };
  const close = () => {
    if (busy) return;
    if (confirmed.current) {
      Alert.alert('Your sets are already saved', 'The local draft could not be cleared. Retry cleanup, or close anyway. A local copy may remain on this device; closing does not log your sets again.', [
        { text: 'Retry cleanup', onPress: () => void confirm() },
        { text: 'Close anyway', onPress: onClose },
      ]);
      return;
    }
    if (!note.trim() && !rows) { onClose(); return; }
    Alert.alert(storageError ? 'This draft is not backed up' : 'Keep this draft for later?', storageError
      ? 'Your visible note could not be saved on this device. Keep editing and retry saving, or close anyway.'
      : 'This note stays on this device for this workout and exercise. It is not logged as completed until you confirm.', [
      { text: 'Keep editing', style: 'cancel' }, { text: storageError ? 'Close anyway' : 'Close and keep draft', onPress: () => {
        if (storageError) onClose(); else void saveAndClose();
      } },
    ]);
  };
  useFocusEffect(useCallback(() => {
    alive.current = true;
    const stop = () => { recording.current?.abort(); recording.current = null; stopInput.current = null; if (alive.current) setPhase(null); };
    const listener = AppState.addEventListener('change', state => { if (state === 'background') stop(); });
    return () => { alive.current = false; listener.remove(); stop(); };
  }, []));
  const dictate = async () => {
    if (!ready || busy || confirmed.current) return;
    if (recording.current) { stopInput.current?.abort(); return; }
    const session = new AbortController(), end = new AbortController(); recording.current = session; stopInput.current = end;
    speechText.current = noteRef.current;
    changeDraft(noteRef.current, null); setError(''); setPhase('starting');
    let completedTranscript: string | undefined;
    try {
      await assertAccount(owner);
      if (!alive.current || recording.current !== session) return;
      const result = await takeMealNote(noteRef.current, session.signal, end.signal, value => { if (alive.current) setPhase(value); }, value => {
        if (alive.current && recording.current === session) receiveSpeech(value);
      }, 'workout');
      if (alive.current && recording.current === session) { completedTranscript = receiveSpeech(result); }
    } catch (error) { completeAfterRecording.current = false; if (alive.current && recording.current === session) setError(error instanceof Error ? error.message : 'Could not record your note.'); }
    finally {
      if (recording.current === session) {
        recording.current = null; stopInput.current = null;
        if (alive.current) {
          setPhase(null);
          if (freeform && completeAfterRecording.current) { completeAfterRecording.current = false; void confirm(); }
          else if (!freeform && completedTranscript?.trim()) void parse(completedTranscript);
        }
      }
    }
  };
  const parse = async (transcript?: string) => {
    if (parsing.current || !ready || confirmed.current || recording.current) return;
    parsing.current = true; setBusy(true); setError('');
    let timer: ReturnType<typeof setTimeout> | undefined;
    const atRevision = revision.current; const source = transcript ?? noteRef.current;
    try {
      await assertAccount(owner);
      if (freeform) {
        if (alive.current && revision.current === atRevision) changeDraft(source, []);
        return;
      }
      const result = await Promise.race([interpretWorkoutNote(source, exercise), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('This took too long. Your note is still here; please try again.')), 50000); })]);
      await assertAccount(owner);
      if (alive.current && revision.current === atRevision) { changeDraft(source, normalizeRows(result)); }
    } catch (error) { if (alive.current) setError(error instanceof Error ? error.message : 'Could not interpret the note.'); }
    finally { clearTimeout(timer); parsing.current = false; if (alive.current) setBusy(false); }
  };
  const confirm = async () => {
    if (parsing.current || !ready || recording.current || (!confirmed.current && !freeform && !rowsRef.current?.length)) return;
    try {
      if (freeform && exercise.addedDuringSession && !noteRef.current.trim()) throw new Error('Describe what you did before marking this activity complete.');
      const draft = freeform || confirmed.current ? [] : rowsRef.current!;
      const numbers = new Set<number>();
      for (const row of draft) {
        if (!Number.isInteger(row.setNumber) || row.setNumber < 1 || row.setNumber > 20 || numbers.has(row.setNumber)) throw new Error('Use a different set number from 1 to 20 for each row.');
        numbers.add(row.setNumber);
        if (row.weight !== null && row.weight > 0 && row.unit === null) throw new Error('Choose lb or kg for every weighted set.');
        if (allowWeight && (row.weight === null || !Number.isFinite(row.weight) || row.weight <= 0)) throw new Error(`Enter a weight for every completed set of ${exercise.name}.`);
        validateValues({ ...row, unit: row.unit ?? 'lb' }, true);
      }
      parsing.current = true; setBusy(true); setError('');
      await assertAccount(owner);
      if (!confirmed.current) { await onConfirm(draft, noteRef.current); confirmed.current = true; }
      // Queued local writes finish before deletion. Clear only after the account save succeeds.
      await clearWorkoutVoiceDraft(owner, sessionId, exercise.id);
      if (alive.current) onClose();
    } catch (error) { if (alive.current) setError(confirmed.current
      ? 'Your sets were saved to your account, but the local draft could not be cleared. Tap Retry closing saved note; it will not log the sets again.'
      : error instanceof Error ? error.message : 'Could not log these sets. Your draft is still here.'); }
    finally { parsing.current = false; if (alive.current) setBusy(false); }
  };
  return <Modal animationType="slide" onRequestClose={close}><KeyboardAvoidingView
    behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[s.screen, { paddingTop: insets.top }]}>
    <View style={s.header}><WorkoutButton title="Close" disabled={busy} onPress={close} /><Text style={s.title}>{completionMode ? 'Complete exercise' : 'Log by voice'}</Text></View>
    <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
      contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 32 }]}>
      <Text style={s.heading}>{exercise.name}</Text>
      <Text style={s.text}>{freeform ? exercise.addedDuringSession ? 'Describe what you did and how long it took, then save to complete this activity.' : 'Add a note about how it went, or simply mark completed.' : allowWeight ? 'Record completed sets with a weight for each set.' : 'Record repetitions or hold time for each set. Weight is not used for this exercise.'}</Text>
      {!ready && <Text style={s.muted}>Loading...</Text>}
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={phase ? 'Stop voice note' : 'Voice Notes'}
        accessibilityState={{ disabled: !ready || busy || confirmed.current || phase === 'finishing' }}
        disabled={!ready || busy || confirmed.current || phase === 'finishing'}
        activeOpacity={0.8} onPress={() => void dictate()} style={[s.voiceNoteButton, s.voiceNoteCompact, (!ready || busy || confirmed.current) && s.disabled]}>
        <View style={[s.voiceNoteIcon, s.voiceNoteCompactIcon]}><Ionicons accessible={false} name={phase ? 'stop' : 'mic'} size={23} color="#FFFFFF" /></View>
        <Text style={s.voiceNoteTitle}>{phase === 'starting' ? 'Starting...' : phase === 'finishing' ? 'Finishing...' : phase ? 'Stop recording' : 'Voice Notes'}</Text>
      </TouchableOpacity>
      <TextInput accessibilityLabel="Completed workout note" placeholder="Your words appear here. You can also type."
        multiline editable={ready && !busy && !confirmed.current} value={note} maxLength={4000}
        style={[s.input, s.note]} onChangeText={value => changeDraft(value, null)} />
      {!freeform && <>
        <Text style={s.label}>{rows ? 'Review' : 'Enter completed sets'}</Text>
        <View style={{ gap: 4 }}>{visibleRows.map((row, index) => <WorkoutSetReviewRow key={index} row={row} exerciseName={exercise.name} disabled={busy || confirmed.current || !!phase} showWeight={allowWeight}
          onChange={patch => changeDraft(noteRef.current, visibleRows.map((item, i) => i === index ? { ...item, ...patch } : item))} />)}</View>
        <WorkoutButton title="+ Add set" primary disabled={!ready || busy || !!phase || confirmed.current || visibleRows.length >= 20}
          onPress={() => {
            const last = visibleRows[visibleRows.length - 1];
            changeDraft(noteRef.current, [...visibleRows, { setNumber: visibleRows.length + 1,
              reps: last?.reps ?? null, seconds: last?.seconds ?? null, weight: last?.weight ?? null,
              unit: last?.unit ?? 'lb', basis: last?.basis ?? 'unspecified' }]);
          }} />
      </>}
    </ScrollView>
    <View style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: insets.bottom + 8, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.10)', gap: 8 }}>
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      {!!storageError && !confirmed.current && <><Text accessibilityRole="alert" style={s.error}>{storageError}</Text><WorkoutButton title="Retry saving draft" disabled={busy || !ready} onPress={() => saveLocal()} /></>}
      {!freeform && !rows && !!note.trim() && <WorkoutButton title={busy ? 'Preparing sets...' : 'Review'} primary
        disabled={!ready || busy || confirmed.current || phase === 'finishing'} onPress={() => {
          if (recording.current) { stopInput.current?.abort(); return; }
          void parse();
        }} />}
      {freeform ? <WorkoutButton title={confirmed.current ? 'Close saved note' : busy ? 'Saving...' : exercise.addedDuringSession ? 'Save & mark completed' : note.trim() ? 'Save & mark completed' : 'Mark completed'} primary
        disabled={!ready || busy || phase === 'finishing'} onPress={() => {
          if (recording.current) { completeAfterRecording.current = true; stopInput.current?.abort(); return; }
          void confirm();
        }} /> : <WorkoutButton title={confirmed.current ? 'Close saved note' : busy ? 'Saving...' : 'Save & return'} primary
        disabled={!ready || busy || !rows?.length || !!phase} onPress={() => void confirm()} />}
    </View>
  </KeyboardAvoidingView></Modal>;
}
