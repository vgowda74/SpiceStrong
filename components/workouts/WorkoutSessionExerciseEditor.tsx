import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { Colors } from '@/src/theme';
import { EQUIPMENT, emptyPlan, newExercise, newId, readNumber, validReference, validatePlan } from '@/src/workouts/domain';
import { exerciseTracksWeight } from '@/src/workouts/setRules';
import type { WorkoutExercise } from '@/src/workouts/types';
import { WorkoutButton, workoutStyles } from './WorkoutUi';
import { keepWorkoutExercisePhoto } from '@/services/workoutExercisePhotoFiles';

type SessionStage = 'warmup' | 'strength';

export function WorkoutSessionExerciseEditor({ stage, muscle, onClose, onSave }: {
  stage: SessionStage; muscle?: string; onClose: () => void; onSave: (exercise: WorkoutExercise) => Promise<void>;
}) {
  const insets = useSafeAreaInsets();
  const s = useThemedStyles(workoutStyles);
  const color = useAppThemeColor();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [equipment, setEquipment] = useState('Bodyweight');
  const [setsText, setSetsText] = useState('3');
  const [repsText, setRepsText] = useState('12');
  const [weightText, setWeightText] = useState('');
  const [minutesText, setMinutesText] = useState('5');
  const [videoUrl, setVideoUrl] = useState('');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const tracksWeight = exerciseTracksWeight({ stage: 'strength', name, equipment });
  const choosePhoto = async (camera: boolean) => {
    try {
      const permission = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) { setError(camera ? 'Allow camera access to take a machine photo.' : 'Allow photo access to choose a machine photo.'); return; }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: true, quality: 0.75 };
      const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (!result.canceled && result.assets[0]) { setPhotoUri(result.assets[0].uri); setError(''); }
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not open the photo picker.'); }
  };

  const save = async () => {
    if (busy) return;
    const trimmedName = name.trim();
    if (!trimmedName) { setError(stage === 'warmup' ? 'Name the warm-up activity.' : 'Name the exercise you’re doing.'); return; }
    const exercise = newExercise(stage);
    exercise.addedDuringSession = true;
    exercise.name = trimmedName;
    exercise.description = description.trim();
    exercise.muscle = stage === 'warmup' ? 'Full body' : muscle?.trim() || 'Full body';
    exercise.equipment = stage === 'warmup' ? 'Bodyweight' : equipment;
    if (videoUrl.trim()) {
      try { exercise.video = { source: 'external', url: validReference(videoUrl) }; }
      catch (failure) { setError(failure instanceof Error ? failure.message : 'Enter a valid HTTPS video link.'); return; }
    }
    if (stage === 'warmup') {
      const minutes = readNumber(minutesText);
      if (minutes === null || !Number.isFinite(minutes) || minutes <= 0 || minutes > 120) { setError('Enter a warm-up duration from 1 to 120 minutes.'); return; }
      exercise.sets = [{ id: newId(), reps: null, seconds: Math.round(minutes * 60), weight: null, unit: 'lb', basis: 'bodyweight' }];
    } else {
      const setCount = readNumber(setsText);
      const reps = readNumber(repsText);
      const weight = weightText.trim() ? readNumber(weightText) : null;
      if (setCount === null || !Number.isInteger(setCount) || setCount < 1 || setCount > 20) { setError('Choose 1 to 20 sets.'); return; }
      if (reps === null || !Number.isInteger(reps) || reps < 1 || reps > 1000) { setError('Choose 1 to 1,000 repetitions per set.'); return; }
      if (weight !== null && (!Number.isFinite(weight) || weight <= 0 || weight > 2000)) { setError('Enter a positive planned weight, or leave it blank.'); return; }
      exercise.sets = Array.from({ length: setCount }, () => ({
        id: newId(), reps, seconds: null, weight: tracksWeight ? weight : null,
        unit: 'lb' as const, basis: tracksWeight ? 'unspecified' as const : 'bodyweight' as const,
      }));
    }
    try {
      validatePlan({ ...emptyPlan(), name: 'Session exercise', exercises: [exercise] }, { requireWeights: false });
      if (photoUri) exercise.imageUri = keepWorkoutExercisePhoto(photoUri);
      setBusy(true); setError(''); await onSave(exercise);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not add this activity.');
    } finally { setBusy(false); }
  };

  const input = { ...s.input, minHeight: 50 };
  return <Modal animationType="slide" onRequestClose={onClose}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[s.screen, { paddingTop: insets.top }]}>
      <View style={s.header}><WorkoutButton title="Cancel" disabled={busy} onPress={onClose} /><Text style={s.title}>{stage === 'warmup' ? 'Add warm-up' : 'Add exercise'}</Text></View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 24 }]}>
        <Text style={s.muted}>{stage === 'warmup' ? 'Add what you’re doing and how long. You can record what you completed afterward.' : 'Set up this exercise now. Planned weight is optional; enter the actual load when you log your sets.'}</Text>
        <Text style={s.label}>{stage === 'warmup' ? 'Activity name' : 'Exercise name'}</Text>
        <TextInput accessibilityLabel={stage === 'warmup' ? 'Warm-up activity name' : 'Exercise name'} value={name} onChangeText={setName}
          placeholder={stage === 'warmup' ? 'For example, jumping jacks' : 'For example, shoulder press'} placeholderTextColor={color(Colors.textSecondary)} style={input} maxLength={120} />
        {stage === 'strength' && <>
          {!!muscle && <><Text style={s.label}>Muscle group</Text><Text style={s.text}>{muscle}</Text></>}
          <Text style={s.label}>Equipment</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {EQUIPMENT.map(option => <TouchableOpacity key={option} accessibilityRole="button" accessibilityState={{ selected: equipment === option }}
              onPress={() => setEquipment(option)} style={[s.button, { minHeight: 42, paddingHorizontal: 11 }, equipment === option && s.selected]}>
              <Text style={s.label}>{option}</Text>
            </TouchableOpacity>)}
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Text style={s.label}>Sets</Text><TextInput accessibilityLabel="Number of sets" keyboardType="number-pad" value={setsText} onChangeText={setSetsText} style={input} /></View>
            <View style={{ flex: 1 }}><Text style={s.label}>Reps per set</Text><TextInput accessibilityLabel="Repetitions per set" keyboardType="number-pad" value={repsText} onChangeText={setRepsText} style={input} /></View>
          </View>
          {tracksWeight && <><Text style={s.label}>Planned weight in lb (optional)</Text><TextInput accessibilityLabel="Planned weight in pounds" keyboardType="decimal-pad" value={weightText} onChangeText={setWeightText} placeholder="Leave blank if unsure" placeholderTextColor={color(Colors.textSecondary)} style={input} /></>}
        </>}
        {stage === 'warmup' && <><Text style={s.label}>Duration in minutes</Text><TextInput accessibilityLabel="Warm-up duration in minutes" keyboardType="decimal-pad" value={minutesText} onChangeText={setMinutesText} style={input} /></>}
        <Text style={s.label}>Instructions or notes (optional)</Text>
        <TextInput accessibilityLabel="Exercise instructions" value={description} onChangeText={setDescription} multiline maxLength={2000} style={[input, { minHeight: 88, textAlignVertical: 'top' }]} />
        {stage === 'strength' && <>
          <Text style={s.label}>Machine photo (optional)</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <WorkoutButton title="Take photo" disabled={busy} onPress={() => void choosePhoto(true)} />
            <WorkoutButton title="Choose photo" disabled={busy} onPress={() => void choosePhoto(false)} />
          </View>
          {photoUri && <View style={{ gap: 8 }}><Image source={{ uri: photoUri }} style={{ width: '100%', height: 180, borderRadius: 14 }} contentFit="cover" />
            <WorkoutButton title="Remove photo" disabled={busy} onPress={() => setPhotoUri(null)} /></View>}
        </>}
        <Text style={s.label}>Video link (optional)</Text>
        <TextInput accessibilityLabel="Video link" value={videoUrl} onChangeText={setVideoUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="https://…" placeholderTextColor={color(Colors.textSecondary)} style={input} />
        {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
        <WorkoutButton title={busy ? 'Saving…' : stage === 'warmup' ? 'Save warm-up and start' : 'Save exercise and start'} primary disabled={busy} onPress={() => void save()} />
      </ScrollView>
    </KeyboardAvoidingView>
  </Modal>;
}
