import React, { useCallback, useRef, useState } from 'react';
import { Alert, AppState, Modal, ScrollView, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { takeMealNote, type VoicePhase } from '@/services/mealVoiceSession';
import { interpretWorkoutNote } from '@/services/workoutVoiceService';
import { useThemedStyles } from '@/src/theme/AppTheme';
import { validateValues } from '@/src/workouts/domain';
import type { WorkoutExercise, WorkoutVoiceDraft } from '@/src/workouts/types';
import { SetEditor, WorkoutButton, workoutStyles } from './WorkoutUi';

export function WorkoutVoiceLogger({ exercise, onClose, onConfirm }: {
  exercise: WorkoutExercise; onClose: () => void; onConfirm: (rows: WorkoutVoiceDraft[], transcript: string) => Promise<void>;
}) {
  const s = useThemedStyles(workoutStyles); const insets = useSafeAreaInsets();
  const [note, setNote] = useState(''); const [rows, setRows] = useState<WorkoutVoiceDraft[] | null>(null);
  const [phase, setPhase] = useState<VoicePhase | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const recording = useRef<AbortController | null>(null); const stopInput = useRef<AbortController | null>(null);
  const alive = useRef(true); const parsing = useRef(false);
  const close = () => {
    if (busy) return;
    if (!note.trim()) { onClose(); return; }
    Alert.alert('Discard this workout note?', 'Confirm the set records to save them with your workout, or keep editing.', [
      { text: 'Keep editing', style: 'cancel' }, { text: 'Discard note', style: 'destructive', onPress: onClose },
    ]);
  };
  useFocusEffect(useCallback(() => {
    alive.current = true;
    const stop = () => { recording.current?.abort(); recording.current = null; stopInput.current = null; if (alive.current) setPhase(null); };
    const listener = AppState.addEventListener('change', state => { if (state !== 'active') stop(); });
    return () => { alive.current = false; listener.remove(); stop(); };
  }, []));
  const dictate = async () => {
    if (recording.current) { stopInput.current?.abort(); return; }
    const session = new AbortController(), end = new AbortController(); recording.current = session; stopInput.current = end;
    setRows(null); setError(''); setPhase('starting');
    try {
      const result = await takeMealNote(note, session.signal, end.signal, value => { if (alive.current) setPhase(value); }, value => { if (alive.current) setNote(value); }, 'workout');
      if (alive.current && recording.current === session) setNote(result);
    } catch (error) { if (alive.current && recording.current === session) setError(error instanceof Error ? error.message : 'Could not record your note.'); }
    finally { if (recording.current === session) { recording.current = null; stopInput.current = null; if (alive.current) setPhase(null); } }
  };
  const parse = async () => {
    if (parsing.current) return;
    parsing.current = true; setBusy(true); setError('');
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([interpretWorkoutNote(note, exercise), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('This took too long. Your note is still here; please try again.')), 50000); })]);
      if (alive.current) setRows(result);
    } catch (error) { if (alive.current) setError(error instanceof Error ? error.message : 'Could not interpret the note.'); }
    finally { clearTimeout(timer); parsing.current = false; if (alive.current) setBusy(false); }
  };
  const confirm = async () => {
    if (!rows || parsing.current) return;
    try {
      const numbers = new Set<number>();
      for (const row of rows) {
        if (!Number.isInteger(row.setNumber) || row.setNumber < 1 || row.setNumber > 20 || numbers.has(row.setNumber)) throw new Error('Use a different set number from 1 to 20 for each row.');
        numbers.add(row.setNumber);
        if (row.weight !== null && row.weight > 0 && row.unit === null) throw new Error('Choose lb or kg for every weighted set.');
        validateValues({ ...row, unit: row.unit ?? 'lb' }, true);
      }
      parsing.current = true; setBusy(true); setError('');
      await onConfirm(rows, note);
    } catch (error) { if (alive.current) setError(error instanceof Error ? error.message : 'Could not log these sets.'); }
    finally { parsing.current = false; if (alive.current) setBusy(false); }
  };
  return <Modal animationType="slide" onRequestClose={close}><View style={[s.screen, { paddingTop: insets.top }]}>
    <View style={s.header}><WorkoutButton title="Close" disabled={busy} onPress={close} /><Text style={s.title}>Log by voice</Text></View>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
      <Text style={s.heading}>{exercise.name}</Text><Text style={s.muted}>Describe the sets you completed. For example: “First set, 12 reps with 20 pounds per hand. Second set, 10 reps with 15 pounds per hand.”</Text>
      <WorkoutButton title={phase === 'finishing' ? 'Finishing dictation…' : phase ? 'Stop dictation' : 'Dictate completed sets'} disabled={busy || phase === 'finishing'} onPress={() => void dictate()} />
      <TextInput accessibilityLabel="Completed workout note" multiline editable={!busy && !phase} value={note} maxLength={4000} style={[s.input, s.note]} onChangeText={value => { setNote(value); setRows(null); }} />
      <WorkoutButton title={busy ? 'Working…' : 'Interpret note'} disabled={busy || !!phase || !note.trim()} onPress={() => void parse()} />
      {rows && <><Text style={s.heading}>Review before logging</Text><Text style={s.muted}>Check the set numbers, repetitions, weights and units. Confirming logs these sets as completed and replaces any existing values for the same set numbers.</Text>
        {rows.map((row, index) => <View key={index} style={s.card}><Text style={s.label}>Set number</Text>
          <TextInput accessibilityLabel={`Draft row ${index + 1} set number`} editable={!busy} keyboardType="number-pad" maxLength={2}
            value={Number.isFinite(row.setNumber) ? String(row.setNumber) : ''} style={s.input}
            onChangeText={text => setRows(rows.map((item, i) => i === index ? { ...item, setNumber: text.trim() ? Number(text) : NaN } : item))} />
          <SetEditor label={`Voice set ${row.setNumber}`} disabled={busy} value={{ ...row, unit: row.unit ?? 'lb' }} unitMissing={row.unit === null && row.weight !== null && row.weight > 0}
            onUnitChange={unit => setRows(rows.map((value, i) => i === index ? { ...value, unit } : value))}
            onChange={value => setRows(rows.map((item, i) => i === index ? { ...item, ...value, unit: item.unit } : item))} />
          <WorkoutButton title="Remove from draft" disabled={busy} onPress={() => setRows(rows.filter((_, i) => i !== index))} />
        </View>)}
        <WorkoutButton title="Confirm and log these sets" primary disabled={busy || !rows.length} onPress={() => void confirm()} />
      </>}
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      <Text style={s.muted}>Dictation becomes text. Your note is saved with the workout only when you confirm the set records.</Text>
    </ScrollView>
  </View></Modal>;
}
