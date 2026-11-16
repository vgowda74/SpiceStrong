import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Modal, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { takeMealNote, type VoicePhase } from '@/services/mealVoiceSession';
import { interpretWorkoutNote } from '@/services/workoutVoiceService';
import { assertAccount } from '@/services/accountData';
import { clearWorkoutVoiceDraft, readWorkoutVoiceDraft, saveWorkoutVoiceDraft } from '@/services/workoutVoiceDraftService';
import { useThemedStyles } from '@/src/theme/AppTheme';
import { validateValues } from '@/src/workouts/domain';
import type { WorkoutExercise, WorkoutVoiceDraft } from '@/src/workouts/types';
import { SetEditor, WorkoutButton, workoutStyles } from './WorkoutUi';

export function WorkoutVoiceLogger({ owner, sessionId, exercise, onClose, onConfirm, completionMode = false }: {
  completionMode?: boolean; owner: string; sessionId: string; exercise: WorkoutExercise; onClose: () => void; onConfirm: (rows: WorkoutVoiceDraft[], transcript: string) => Promise<void>;
}) {
  const s = useThemedStyles(workoutStyles); const insets = useSafeAreaInsets();
  const [note, setNote] = useState(''); const [rows, setRows] = useState<WorkoutVoiceDraft[] | null>(null);
  const [phase, setPhase] = useState<VoicePhase | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [editingRow, setEditingRow] = useState<number | null>(null);
  const [ready, setReady] = useState(false); const [storageError, setStorageError] = useState('');
  const recording = useRef<AbortController | null>(null); const stopInput = useRef<AbortController | null>(null);
  const alive = useRef(true); const parsing = useRef(false);
  const revision = useRef(0); const noteRef = useRef(''); const rowsRef = useRef<WorkoutVoiceDraft[] | null>(null);
  const confirmed = useRef(false);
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
  useEffect(() => {
    let current = true; const initialRevision = revision.current;
    void readWorkoutVoiceDraft(owner, sessionId, exercise.id).then(saved => {
      if (!current || !alive.current || revision.current !== initialRevision || !saved) return;
      noteRef.current = saved.note; rowsRef.current = saved.rows; setNote(saved.note); setRows(saved.rows);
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
    changeDraft(noteRef.current, null); setError(''); setPhase('starting');
    let completedTranscript: string | undefined;
    try {
      await assertAccount(owner);
      if (!alive.current || recording.current !== session) return;
      const result = await takeMealNote(noteRef.current, session.signal, end.signal, value => { if (alive.current) setPhase(value); }, value => {
        if (alive.current && recording.current === session) changeDraft(value, null);
      }, 'workout');
      if (alive.current && recording.current === session) { changeDraft(result, null); completedTranscript = result; }
    } catch (error) { if (alive.current && recording.current === session) setError(error instanceof Error ? error.message : 'Could not record your note.'); }
    finally {
      if (recording.current === session) {
        recording.current = null; stopInput.current = null;
        if (alive.current) { setPhase(null); if (completedTranscript?.trim()) void parse(completedTranscript); }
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
      const result = await Promise.race([interpretWorkoutNote(source, exercise), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('This took too long. Your note is still here; please try again.')), 50000); })]);
      await assertAccount(owner);
      if (alive.current && revision.current === atRevision) { changeDraft(source, result); setEditingRow(null); }
    } catch (error) { if (alive.current) setError(error instanceof Error ? error.message : 'Could not interpret the note.'); }
    finally { clearTimeout(timer); parsing.current = false; if (alive.current) setBusy(false); }
  };
  const confirm = async () => {
    if (parsing.current || !ready || !rows?.length) return;
    try {
      const draft = rowsRef.current!;
      const numbers = new Set<number>();
      for (const row of draft) {
        if (!Number.isInteger(row.setNumber) || row.setNumber < 1 || row.setNumber > 20 || numbers.has(row.setNumber)) throw new Error('Use a different set number from 1 to 20 for each row.');
        numbers.add(row.setNumber);
        if (row.weight !== null && row.weight > 0 && row.unit === null) throw new Error('Choose lb or kg for every weighted set.');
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
  const completeWithoutDetails = async () => {
    if (parsing.current || !ready || phase) return;
    parsing.current = true; setBusy(true); setError('');
    try {
      await assertAccount(owner);
      if (!confirmed.current) { await onConfirm([], noteRef.current.trim()); confirmed.current = true; }
      await clearWorkoutVoiceDraft(owner, sessionId, exercise.id);
      if (alive.current) onClose();
    } catch (failure) {
      if (alive.current) setError(confirmed.current ? 'Completion was saved. Close this window to return to your workout.'
        : failure instanceof Error ? failure.message : 'Could not save completion. Please try again.');
    } finally { parsing.current = false; if (alive.current) setBusy(false); }
  };
  return <Modal animationType="slide" onRequestClose={close}><View style={[s.screen, { paddingTop: insets.top }]}>
    <View style={s.header}><WorkoutButton title="Close" disabled={busy} onPress={close} /><Text style={s.title}>{completionMode ? 'Complete exercise' : 'Log by voice'}</Text></View>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
      <Text style={s.heading}>{exercise.name}</Text>
      <Text style={s.text}>Describe the sets you completed.</Text>
      {!ready && <Text style={s.muted}>Loading...</Text>}
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={phase ? 'Stop voice note' : 'Voice Notes'}
        accessibilityState={{ disabled: !ready || busy || confirmed.current || phase === 'finishing' }}
        disabled={!ready || busy || confirmed.current || phase === 'finishing'}
        activeOpacity={0.8} onPress={() => void dictate()} style={[s.voiceNoteButton, s.voiceNoteCompact, (!ready || busy || confirmed.current) && s.disabled]}>
        <View style={[s.voiceNoteIcon, s.voiceNoteCompactIcon]}><Ionicons accessible={false} name={phase ? 'stop' : 'mic'} size={23} color="#FFFFFF" /></View>
        <Text style={s.voiceNoteTitle}>{phase === 'starting' ? 'Starting...' : phase === 'finishing' ? 'Finishing...' : phase ? 'Stop recording' : 'Voice Notes'}</Text>
      </TouchableOpacity>
      <TextInput accessibilityLabel="Completed workout note" placeholder="Your words appear here. You can also type."
        multiline editable={ready && !busy && !phase && !confirmed.current} value={note} maxLength={4000}
        style={[s.input, s.note]} onChangeText={value => changeDraft(value, null)} />
      {!rows && !!note.trim() && <WorkoutButton title={busy ? 'Preparing sets...' : 'Review'} primary
        disabled={!ready || busy || confirmed.current || !!phase} onPress={() => void parse()} />}
      {rows && <>
        <Text style={s.label}>Review</Text>
        {rows.map((row, index) => <View key={index} style={s.card}>
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <Text style={s.label}>Set {row.setNumber}</Text>
            <WorkoutButton title={editingRow === index ? 'Done' : 'Edit'} disabled={busy || confirmed.current}
              onPress={() => setEditingRow(current => current === index ? null : index)} />
          </View>
          <Text style={s.text}>{[
            row.reps !== null ? `${row.reps} reps` : null,
            row.seconds !== null ? `${row.seconds} seconds` : null,
            row.weight !== null ? `${row.weight} ${row.unit ?? '(choose lb or kg)'}` : null,
            row.basis === 'per_hand' ? 'per hand' : row.basis === 'total' ? 'total load' : row.basis === 'bodyweight' ? 'bodyweight' : null,
          ].filter(Boolean).join(' - ')}</Text>
          {editingRow === index && <>
            <TextInput accessibilityLabel={`Draft row ${index + 1} set number`} editable={!busy && !confirmed.current} keyboardType="number-pad" maxLength={2}
              value={Number.isFinite(row.setNumber) ? String(row.setNumber) : ''} style={s.input}
              onChangeText={text => changeDraft(noteRef.current, rows.map((item, i) => i === index ? { ...item, setNumber: text.trim() ? Number(text) : NaN } : item))} />
            <SetEditor label={`Voice set ${row.setNumber}`} disabled={busy || confirmed.current} value={{ ...row, unit: row.unit ?? 'lb' }}
              unitMissing={row.unit === null && row.weight !== null && row.weight > 0}
              showSeconds={exercise.stage !== 'strength' || row.seconds !== null}
              onUnitChange={unit => changeDraft(noteRef.current, rows.map((value, i) => i === index ? { ...value, unit } : value))}
              onChange={value => changeDraft(noteRef.current, rows.map((item, i) => i === index ? { ...item, ...value, unit: item.unit } : item))} />
            <WorkoutButton title="Remove set" disabled={busy || confirmed.current}
              onPress={() => { changeDraft(noteRef.current, rows.filter((_, i) => i !== index)); setEditingRow(null); }} />
          </>}
        </View>)}
        <WorkoutButton title={confirmed.current ? 'Close saved note' : busy ? 'Saving...' : 'Save & return'} primary
          disabled={busy || !rows.length || !!phase} onPress={() => void confirm()} />
      </>}
      {completionMode && !rows?.length && (!note.trim() || !!error) && <WorkoutButton
        title={note.trim() ? 'Save note only' : 'All good'} disabled={!ready || busy || confirmed.current || !!phase}
        onPress={() => void completeWithoutDetails()} />}
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      {!!storageError && !confirmed.current && <><Text accessibilityRole="alert" style={s.error}>{storageError}</Text><WorkoutButton title="Retry saving draft" disabled={busy || !ready} onPress={() => saveLocal()} /></>}
    </ScrollView>
  </View></Modal>;
}
