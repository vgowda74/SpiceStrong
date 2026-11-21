import React, { useEffect, useRef, useState } from 'react';
import { AppState, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { assertAccount } from '@/services/accountData';
import { takeMealNote, type VoicePhase } from '@/services/mealVoiceSession';
import { interpretPlannedWorkoutNote } from '@/services/workoutVoiceService';
import { Colors } from '@/src/theme';
import { Typography } from '@/src/theme/typography';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { mergeVoiceTranscript } from '@/src/workouts/liveTranscript';
import { applyPlannedVoiceDrafts, type PlannedSetVoiceDraft } from '@/src/workouts/plannedVoice';
import { exerciseTracksWeight } from '@/src/workouts/setRules';
import type { PlannedSet, WorkoutExercise } from '@/src/workouts/types';
import { WorkoutButton } from './WorkoutUi';

type Props = {
  visible: boolean; owner: string; exercise: WorkoutExercise; setId: string; setNumber: number;
  onApply: (set: PlannedSet) => void; onClose: () => void; onDismiss: () => void;
};

/** Apply changes only to the open set draft; the parent Save records completion. */
export function WorkoutSetVoiceDraft({ visible, onDismiss, ...props }: Props) {
  return <Modal visible={visible} transparent presentationStyle="overFullScreen" animationType="fade"
    onRequestClose={props.onClose} onDismiss={onDismiss}>
    {visible && <SetVoiceDialog key={`${props.owner}:${props.exercise.id}:${props.setId}`} {...props} />}
  </Modal>;
}

function SetVoiceDialog({ owner, exercise, setId, setNumber, onApply, onClose }: Omit<Props, 'visible' | 'onDismiss'>) {
  const s = useThemedStyles(styles); const color = useAppThemeColor();
  const insets = useSafeAreaInsets(); const { height } = useWindowDimensions();
  const [note, setNote] = useState(''); const [row, setRow] = useState<PlannedSetVoiceDraft | null>(null);
  const [phase, setPhase] = useState<VoicePhase | null>(null); const [busy, setBusy] = useState(false);
  const [error, setError] = useState(''); const [chooseUnit, setChooseUnit] = useState(false);
  const alive = useRef(true); const working = useRef(false); const request = useRef(0);
  const noteRef = useRef(''); const speechText = useRef('');
  const latestExercise = useRef(exercise); latestExercise.current = exercise;
  const recording = useRef<AbortController | null>(null); const stopInput = useRef<AbortController | null>(null);
  const allowWeight = exerciseTracksWeight(exercise);
  const target = exercise.sets.find(set => set.id === setId);
  const timed = target?.reps === null && target?.seconds !== null;
  const stop = () => {
    const current = recording.current; recording.current = null; stopInput.current = null;
    current?.abort(); if (alive.current) setPhase(null);
  };
  const cancel = () => { request.current += 1; stop(); onClose(); };
  useEffect(() => {
    alive.current = true;
    const listener = AppState.addEventListener('change', state => {
      // Permission dialogs can briefly be inactive on iOS.
      if (state !== 'background') return;
      request.current += 1; working.current = false; stop();
      if (alive.current) setBusy(false);
    });
    return () => { alive.current = false; request.current += 1; listener.remove(); stop(); };
  }, []);
  const changeNote = (text: string) => {
    noteRef.current = text.slice(0, 3800); setNote(noteRef.current); setRow(null); setError('');
    if (text.length > 3800) { stopInput.current?.abort(); setError('Note limit reached. Review the text below.'); }
  };
  const receiveSpeech = (text: string) => {
    const next = mergeVoiceTranscript(speechText.current, text, noteRef.current);
    speechText.current = text; changeNote(next);
    return noteRef.current;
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
        interpretPlannedWorkoutNote(`For set ${setNumber}: ${source}`, latestExercise.current),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('This took too long. Your note is still here; try again.')), 50000); }),
      ]);
      await assertAccount(owner);
      if (!alive.current || request.current !== current) return;
      const selected = result.find(value => value.setNumber === setNumber);
      if (!selected) throw new Error(`Describe reps${allowWeight ? ' and weight' : ' or hold time'} for Set ${setNumber}. Only this set can be changed here.`);
      const safe = allowWeight ? selected : { ...selected, weight: null, basis: 'bodyweight' as const };
      setChooseUnit(allowWeight && safe.weight !== null && safe.weight > 0 && safe.unit === null);
      setRow(safe);
    } catch (failure) {
      if (alive.current && request.current === current) setError(failure instanceof Error ? failure.message : 'Could not read the note. Edit it and try again.');
    } finally {
      clearTimeout(timer);
      if (request.current === current) { working.current = false; if (alive.current) setBusy(false); }
    }
  };
  const dictate = async () => {
    if (working.current || phase === 'finishing') return;
    if (recording.current) { stopInput.current?.abort(); return; }
    const session = new AbortController(); const end = new AbortController();
    speechText.current = noteRef.current; recording.current = session; stopInput.current = end;
    setPhase('starting'); setRow(null); setError('');
    let captured: string | undefined;
    try {
      await assertAccount(owner);
      if (!alive.current || recording.current !== session) return;
      const result = await takeMealNote(noteRef.current, session.signal, end.signal,
        value => { if (alive.current && recording.current === session) setPhase(value); },
        value => { if (alive.current && recording.current === session) receiveSpeech(value); }, 'workout');
      if (alive.current && recording.current === session) captured = receiveSpeech(result);
    } catch (failure) {
      if (alive.current && recording.current === session) setError(failure instanceof Error ? failure.message : 'Could not record. You can type your note.');
    } finally {
      if (recording.current === session) {
        recording.current = null; stopInput.current = null;
        if (alive.current) { setPhase(null); if (captured?.trim()) void interpret(); }
      }
    }
  };
  useEffect(() => {
    const start = setTimeout(() => void dictate(), 0);
    return () => clearTimeout(start);
  }, []);
  const apply = async () => {
    if (working.current || recording.current || !row) return;
    working.current = true; setBusy(true); setError(''); const current = ++request.current;
    try {
      await assertAccount(owner);
      if (!alive.current || request.current !== current) return;
      const sets = latestExercise.current.sets;
      if (sets[setNumber - 1]?.id !== setId) throw new Error('This set changed. Cancel and reopen it.');
      const next = applyPlannedVoiceDrafts(sets, [row]).find(set => set.id === setId);
      if (!next) throw new Error('This set is no longer available. Cancel and reopen it.');
      onApply(next); onClose();
    } catch (failure) {
      if (alive.current && request.current === current) setError(failure instanceof Error ? failure.message : 'Review the set values before applying.');
    } finally {
      if (request.current === current) { working.current = false; if (alive.current) setBusy(false); }
    }
  };
  const missingUnit = allowWeight && row?.weight !== null && row?.weight !== undefined && row.weight > 0 && row.unit === null;

  return <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    style={[s.backdrop, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
    <View accessibilityViewIsModal style={[s.dialog, { maxHeight: Math.min(380, height - insets.top - insets.bottom - 24) }]}>
      <View style={s.header}><Text accessibilityRole="header" style={s.title}>Voice Notes · Set {setNumber}</Text></View>
      <ScrollView style={{ flexShrink: 1 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={s.content}>
        <Text numberOfLines={2} style={s.exercise}>{exercise.name}</Text>
        <Text style={s.hint}>{timed ? 'Say your hold duration.' : `Say your reps${allowWeight ? ' and weight' : ''}.`} Only Set {setNumber} changes.</Text>
        <TouchableOpacity accessibilityRole="button" disabled={busy || phase === 'finishing'} onPress={() => void dictate()}
          style={[s.record, (busy || phase === 'finishing') && s.disabled]}>
          <Ionicons name={phase ? 'stop-circle-outline' : 'mic-outline'} size={22} color={color(Colors.primaryLight)} />
          <Text style={s.recordText}>{phase === 'starting' ? 'Starting…' : phase === 'finishing' ? 'Finishing…' : phase ? 'Stop recording' : 'Record'}</Text>
        </TouchableOpacity>
        <TextInput accessibilityLabel={`Voice note for Set ${setNumber}`} multiline editable={!busy} maxLength={3800}
          value={note} style={s.input} placeholder="Your words appear here. You can edit them."
          placeholderTextColor={color(Colors.textSecondary)} onChangeText={changeNote} />
        {busy && <Text accessibilityLiveRegion="polite" style={s.hint}>Preparing your set…</Text>}
        {!row && !!note.trim() && !busy && !phase && <WorkoutButton title="Review" onPress={() => void interpret()} />}
        {row && <View style={s.review}><Text style={s.reviewText}>{[
          row.reps !== null ? `${row.reps} reps` : null,
          row.seconds !== null ? `${row.seconds} seconds` : null,
          allowWeight && row.weight !== null ? `${row.weight} ${row.unit ?? '(choose unit)'}` : null,
          allowWeight && row.unit !== null && row.weight === null ? `Use ${row.unit}` : null,
        ].filter(Boolean).join(' · ') || 'Keep current values'}</Text>
          {chooseUnit && <View style={s.units}><Text style={s.hint}>Weight unit</Text>
            {(['lb', 'kg'] as const).map(unit => <TouchableOpacity key={unit} accessibilityRole="radio"
              accessibilityLabel={`Use ${unit}`} accessibilityState={{ checked: row.unit === unit, disabled: busy }} disabled={busy}
              onPress={() => setRow(previous => previous ? { ...previous, unit } : previous)} style={[s.unit, row.unit === unit && s.selected]}>
              <Text style={s.reviewText}>{unit.toUpperCase()}</Text>
            </TouchableOpacity>)}
          </View>}
        </View>}
        {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
        <Text style={s.hint}>Apply updates the wheels. Save there to record the set.</Text>
      </ScrollView>
      <View style={s.actions}><View style={s.action}><WorkoutButton title="Cancel" onPress={cancel} /></View>
        <View style={s.action}><WorkoutButton title="Apply" primary disabled={busy || !!phase || !row || missingUnit} onPress={() => void apply()} /></View>
      </View>
    </View>
  </KeyboardAvoidingView>;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center' },
  dialog: { width: '100%', maxWidth: 420, borderRadius: 20, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface, overflow: 'hidden' },
  header: { paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border },
  title: { fontFamily: Typography.fontFamily, fontSize: 17, fontWeight: '700', color: Colors.text },
  content: { padding: 14, gap: 10 },
  exercise: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 14, fontWeight: '600' },
  hint: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 12, lineHeight: 17 },
  record: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: Colors.border, borderRadius: 10 },
  recordText: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 14, fontWeight: '600' },
  input: { fontFamily: Typography.fontFamily, minHeight: 72, maxHeight: 110, borderWidth: 1, borderColor: Colors.border, borderRadius: 10, backgroundColor: Colors.background, color: Colors.text, fontSize: 14, lineHeight: 19, padding: 10, textAlignVertical: 'top' },
  review: { gap: 6 }, reviewText: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 14, fontWeight: '600' },
  units: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  unit: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: Colors.border },
  selected: { borderColor: Colors.primaryLight, backgroundColor: Colors.surfaceLight },
  error: { fontFamily: Typography.fontFamily, color: Colors.primaryLight, fontSize: 12, lineHeight: 17 },
  actions: { flexDirection: 'row', gap: 10, padding: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border },
  action: { flex: 1 }, disabled: { opacity: 0.5 },
});
