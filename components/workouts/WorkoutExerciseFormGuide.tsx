import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/src/theme';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';
import type { WorkoutExercise } from '@/src/workouts/types';
import { resolveMoveKitExercise } from '@/src/workouts/moveKitCompatibility';
import { canonicalMoveKitEquipment } from '@/src/workouts/moveKitCatalog';
import { LEGACY_EXERCISE_TEMPLATES } from '@/src/workouts/legacyExercises';
import { EXERCISE_INSTRUCTIONS } from '@/src/workouts/exercises';
import { getMoveKitMedia, MOVEKIT_VIDEO_BACKGROUND } from '@/src/workouts/moveKitMedia';
import { getExerciseFormCoaching } from '@/src/workouts/formCoaching';
import { speakWorkoutFormSpeech, stopWorkoutFormSpeech } from '@/services/workoutFormSpeech';
import { MoveKitDemoVideo } from './MoveKitDemoVideo';
import { WorkoutMuscleImage } from './WorkoutMuscleImage';

const normalized = (value: string) => value.trim().toLowerCase();

/** Saved/vendor instructions with optional, explicitly requested local speech. */
export function WorkoutExerciseFormGuide({ exercise, active, onClose }: {
  exercise: WorkoutExercise; active: boolean; onClose: () => void;
}) {
  const s = useThemedStyles(styles); const color = useAppThemeColor();
  const insets = useSafeAreaInsets(); const focused = useIsFocused(); const { height } = useWindowDimensions();
  const [appState, setAppState] = useState(AppState.currentState);
  const [listening, setListening] = useState(false);
  const [speechError, setSpeechError] = useState('');
  const mounted = useRef(true);
  const generation = useRef(0);
  const running = useRef(false);
  const speechOwner = useRef(Symbol('workout-form-popup'));
  const canPlay = active && focused && appState === 'active';
  const usable = useRef(canPlay); usable.current = canPlay;
  const movement = resolveMoveKitExercise(exercise);
  const media = getMoveKitMedia(exercise);
  const identity = JSON.stringify([exercise.id, exercise.libraryId, exercise.stage, exercise.name, exercise.muscle, exercise.equipment, exercise.description]);
  const legacy = LEGACY_EXERCISE_TEMPLATES.filter(item =>
    (!exercise.libraryId || item.id === exercise.libraryId)
    && normalized(item.name) === normalized(exercise.name)
    && normalized(canonicalMoveKitEquipment(item.equipment)) === normalized(canonicalMoveKitEquipment(exercise.equipment)));
  const legacyInstruction = legacy.length === 1 ? EXERCISE_INSTRUCTIONS[legacy[0].id] : undefined;
  const savedNotes = !movement && !legacyInstruction ? exercise.description.trim() : '';
  const steps = movement?.instructions.length ? movement.instructions
    : legacyInstruction ? legacyInstruction.split(/\n+/).filter(Boolean) : savedNotes ? [savedNotes] : [];
  const mistakes = movement?.commonMistakes ?? [];
  const title = movement?.name ?? exercise.name;
  const equipment = movement?.requiredEquipment.join(' · ') || exercise.equipment;
  const muscles = movement?.primaryMuscles.join(' · ') || exercise.muscle;
  const coaching = getExerciseFormCoaching(exercise, { context: 'guide' });

  const stopOwnSpeech = useCallback(() => {
    generation.current += 1; running.current = false;
    if (mounted.current) setListening(false);
    return stopWorkoutFormSpeech(speechOwner.current);
  }, []);
  useEffect(() => {
    mounted.current = true;
    const listener = AppState.addEventListener('change', value => {
      if (value !== 'active') { usable.current = false; void stopOwnSpeech(); }
      setAppState(value);
    });
    return () => { mounted.current = false; usable.current = false; listener.remove(); void stopOwnSpeech(); };
  }, [stopOwnSpeech]);
  useEffect(() => {
    if (!canPlay) void stopOwnSpeech();
  }, [canPlay, stopOwnSpeech]);
  useEffect(() => {
    setSpeechError('');
    return () => { void stopOwnSpeech(); };
  }, [identity, stopOwnSpeech]);

  const listen = async () => {
    if (running.current) { await stopOwnSpeech(); return; }
    if (!usable.current || !coaching.cues.length) return;
    const token = ++generation.current;
    running.current = true; setListening(true); setSpeechError('');
    const current = () => mounted.current && usable.current && generation.current === token;
    const finish = (message = '') => {
      if (!current()) return;
      running.current = false; setListening(false); setSpeechError(message);
    };
    await speakWorkoutFormSpeech(speechOwner.current, coaching.narration, {
      isCurrent: current, onDone: () => finish(), onStopped: () => finish(),
      onError: () => finish('The spoken guide could not play. You can still read the steps below.'),
    });
  };
  const close = () => { void stopOwnSpeech(); onClose(); };
  const canNarrate = canPlay && !!coaching.cues.length;

  return <Modal visible={active} animationType="slide" presentationStyle="fullScreen" onRequestClose={close}>
    <View accessibilityViewIsModal onAccessibilityEscape={close} style={[s.screen, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <Text accessibilityRole="header" style={s.headerTitle}>Exercise form</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close exercise form guide" onPress={close} style={s.close}>
          <Ionicons name="close" size={28} color={color(Colors.text)} />
        </TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 24 }]}>
        <Text accessibilityRole="header" style={s.title}>{title}</Text>
        {media ? <MoveKitDemoVideo key={media.slug} slug={media.slug} poster={media.poster} title={media.name}
          active={canPlay} height={Math.max(210, Math.min(320, height * 0.32))} backgroundColor={MOVEKIT_VIDEO_BACKGROUND} />
          : <WorkoutMuscleImage muscle={exercise.muscle || 'Full body'} exercise={exercise} width={280} height={210}
            decorative style={{ alignSelf: 'center' }} />}
        {!!equipment && <Text style={s.details}>Equipment: {equipment}</Text>}
        {!!muscles && <Text style={s.details}>Muscles: {muscles}</Text>}
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={listening ? 'Stop form guide narration' : 'Listen to quick exercise form cues'}
          accessibilityState={{ disabled: !canNarrate }} disabled={!canNarrate} onPress={() => { void listen(); }}
          style={[s.listen, !canNarrate && s.disabled]}>
          <Ionicons name={listening ? 'stop-circle-outline' : 'volume-high-outline'} size={24} color="#FFFFFF" />
          <Text style={s.listenText}>{listening ? 'Stop narration' : 'Hear quick form cues'}</Text>
        </TouchableOpacity>
        {!!speechError && <Text accessibilityRole="alert" style={s.error}>{speechError}</Text>}
        {!!coaching.cues.length && <View style={s.quickCues}>
          {coaching.cues.map((cue, index) => <Text key={`${index}:${cue}`} style={s.cue}>{cue}</Text>)}
        </View>}
        <Text accessibilityRole="header" style={s.sectionTitle}>{savedNotes ? 'Your saved notes' : 'How to perform'}</Text>
        {steps.length ? steps.map((step, index) => <View key={`${index}:${step}`} style={s.step}>
          <View style={s.number}><Text style={s.numberText}>{index + 1}</Text></View>
          <Text style={s.stepText}>{step}</Text>
        </View>) : <Text style={s.details}>No form instructions are saved for this exercise yet.</Text>}
        {!!mistakes.length && <>
          <Text accessibilityRole="header" style={s.sectionTitle}>Common mistakes</Text>
          {mistakes.map((mistake, index) => <View key={`${index}:${mistake}`} style={s.mistake}>
            <Ionicons name="information-circle-outline" size={21} color={color(Colors.primary)} />
            <Text style={s.stepText}>{mistake}</Text>
          </View>)}
        </>}
      </ScrollView>
      <View style={[s.footer, { paddingBottom: insets.bottom + 12 }]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close form guide and return to workout" onPress={close} style={s.listen}>
          <Text style={s.listenText}>Back to workout</Text>
          <Ionicons name="arrow-forward" size={21} color="#FFFFFF" />
        </TouchableOpacity>
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: 20, paddingRight: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Colors.border },
  headerTitle: { flex: 1, fontFamily: Typography.fontFamily, fontSize: 20, fontWeight: '700', color: Colors.text },
  close: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 16, gap: 12 },
  title: { fontFamily: Typography.fontFamily, fontSize: 24, lineHeight: 31, fontWeight: '700', color: Colors.text },
  details: { fontFamily: Typography.fontFamily, fontSize: 14, lineHeight: 21, color: Colors.textSecondary },
  quickCues: { padding: 14, borderRadius: 14, backgroundColor: Colors.surface, gap: 8 },
  cue: { fontFamily: Typography.fontFamily, fontSize: 16, lineHeight: 24, fontWeight: '600', color: Colors.text },
  footer: { paddingHorizontal: 16, paddingTop: 10, borderTopWidth: 1, borderTopColor: Colors.border, backgroundColor: Colors.background },
  listen: { minHeight: 52, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: Colors.primary },
  listenText: { fontFamily: Typography.fontFamily, fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
  sectionTitle: { fontFamily: Typography.fontFamily, fontSize: 19, fontWeight: '700', color: Colors.text, marginTop: 8 },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, borderRadius: 14, backgroundColor: Colors.surface },
  number: { minWidth: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.primary },
  numberText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  stepText: { flex: 1, fontFamily: Typography.fontFamily, fontSize: 15, lineHeight: 23, color: Colors.text },
  mistake: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 5 },
  error: { fontFamily: Typography.fontFamily, color: Colors.primaryLight, fontSize: 14, lineHeight: 21 },
  disabled: { opacity: 0.5 },
});
