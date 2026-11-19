import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { WorkoutVideoSuggestions } from '@/components/workouts/WorkoutVideoSuggestions';
import { WorkoutImageSearch } from '@/components/workouts/WorkoutImageSearch';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { Colors } from '@/src/theme';
import { emptyPlan, newExercise, newId, readNumber, validReference, validatePlan } from '@/src/workouts/domain';
import { exerciseTracksWeight } from '@/src/workouts/setRules';
import type { WorkoutExercise } from '@/src/workouts/types';
import { WorkoutButton, workoutStyles } from './WorkoutUi';
import { keepWorkoutExercisePhoto } from '@/services/workoutExercisePhotoFiles';
import { getWorkoutPlans } from '@/services/workoutPlannerService';

type SessionStage = 'warmup' | 'strength';

export function WorkoutSessionExerciseEditor({ owner, stage, muscle, onClose, onSave }: {
  owner: string; stage: SessionStage; muscle?: string; onClose: () => void; onSave: (exercise: WorkoutExercise) => Promise<void>;
}) {
  const insets = useSafeAreaInsets();
  const s = useThemedStyles(workoutStyles);
  const color = useAppThemeColor();
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [equipment, setEquipment] = useState('');
  const [setsText, setSetsText] = useState('3');
  const [repsText, setRepsText] = useState('12');
  const [weightText, setWeightText] = useState('');
  const [minutesText, setMinutesText] = useState('5');
  const [videoUrl, setVideoUrl] = useState('');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [savedExercises, setSavedExercises] = useState<WorkoutExercise[]>([]);
  const [showSavedExercises, setShowSavedExercises] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraCapturing, setCameraCapturing] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [cameraKey, setCameraKey] = useState(0);
  const [cameraError, setCameraError] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [videoExerciseBase] = useState(() => newExercise(stage));
  const tracksWeight = exerciseTracksWeight({ stage: 'strength', name, equipment });
  useEffect(() => {
    let active = true;
    void getWorkoutPlans(owner).then(plans => {
      if (!active) return;
      const seen = new Set<string>();
      const matches = plans.flatMap(plan => plan.exercises).filter(exercise => {
        if (exercise.stage !== stage || exercise.libraryId || (muscle && exercise.muscle !== muscle)) return false;
        const key = `${exercise.name.trim().toLowerCase()}:${exercise.equipment.trim().toLowerCase()}`;
        if (!exercise.name.trim() || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      setSavedExercises(matches);
    }).catch(() => { if (active) setSavedExercises([]); });
    return () => { active = false; };
  }, [owner, stage, muscle]);
  const openCamera = async () => {
    try {
      const permission = cameraPermission?.granted ? cameraPermission : await requestCameraPermission();
      if (!permission.granted) { setError('Allow camera access to take a machine photo.'); return; }
      setCameraReady(false); setCameraError(''); setCameraOpen(true);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not open the camera.'); }
  };
  const pickFromGallery = async () => {
    if (galleryOpen || cameraCapturing) return;
    setGalleryOpen(true); setCameraReady(false);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, quality: 0.75 });
      if (!result.canceled && result.assets[0]) {
        setPhotoUri(result.assets[0].uri); setCameraOpen(false); setError('');
      } else setCameraKey(value => value + 1);
    } catch (failure) {
      setCameraError(failure instanceof Error ? failure.message : 'Could not open photos.');
      setCameraKey(value => value + 1);
    } finally { setGalleryOpen(false); }
  };
  const capturePhoto = async () => {
    if (!cameraReady || cameraCapturing || galleryOpen) return;
    setCameraCapturing(true);
    try {
      const result = await cameraRef.current?.takePictureAsync({ quality: 0.75 });
      if (result?.uri) { setPhotoUri(result.uri); setCameraOpen(false); setError(''); }
    } catch (failure) { setCameraError(failure instanceof Error ? failure.message : 'Could not take this photo. Try again or choose Photos.'); }
    finally { setCameraCapturing(false); }
  };

  const save = async () => {
    if (busy) return;
    const trimmedName = name.trim();
    if (!trimmedName) { setError(stage === 'warmup' ? 'Name the warm-up activity.' : 'Name the exercise you’re doing.'); return; }
    if (stage === 'strength' && !equipment.trim()) { setError('Enter the equipment, or type Bodyweight.'); return; }
    const exercise = newExercise(stage);
    exercise.addedDuringSession = true;
    exercise.name = trimmedName;
    exercise.description = description.trim();
    exercise.muscle = stage === 'warmup' ? 'Full body' : muscle?.trim() || 'Full body';
    exercise.equipment = stage === 'warmup' ? 'Bodyweight' : equipment.trim();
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
  const selectSavedExercise = (saved: WorkoutExercise) => {
    setName(saved.name);
    setDescription(saved.description);
    setEquipment(saved.equipment);
    setSetsText(String(saved.sets.length));
    setRepsText(String(saved.sets[0]?.reps ?? 12));
    setWeightText(saved.sets[0]?.weight == null ? '' : String(saved.sets[0].weight));
    setMinutesText(String(Math.max(1, Math.round((saved.sets[0]?.seconds ?? 300) / 60))));
    setVideoUrl(saved.video?.url ?? '');
    setPhotoUri(saved.imageUri ?? null);
    setShowSavedExercises(false);
    setError('');
  };
  return <Modal animationType="slide" onRequestClose={onClose}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[s.screen, { paddingTop: insets.top }]}>
      <View style={s.header}><WorkoutButton title="Cancel" disabled={busy} onPress={onClose} /><Text style={s.title}>{stage === 'warmup' ? 'Add warm-up' : 'Add exercise'}</Text></View>
      {cameraOpen ? <View style={{ flex: 1, backgroundColor: '#080808' }}>
        {cameraPermission?.granted && !galleryOpen && !cameraError && <CameraView key={cameraKey} ref={cameraRef} style={StyleSheet.absoluteFillObject}
          facing="back" onCameraReady={() => setCameraReady(true)} onMountError={() => { setCameraReady(false); setCameraError('Camera couldn’t start. Try again or choose Photos.'); }} />}
        <View style={{ ...StyleSheet.absoluteFillObject, justifyContent: 'space-between', paddingTop: insets.top + 10, paddingBottom: Math.max(insets.bottom, 16) + 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 }}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close camera" onPress={() => { setCameraOpen(false); setCameraReady(false); }}
              style={{ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: '#101010BB' }}>
              <Ionicons name="close" size={25} color="#FFFFFF" />
            </TouchableOpacity>
            <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '700' }}>Machine photo</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Choose a photo from the gallery" disabled={galleryOpen || cameraCapturing}
              onPress={() => void pickFromGallery()} style={{ minHeight: 46, paddingHorizontal: 12, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#101010BB' }}>
              <Ionicons name="images-outline" size={20} color="#FFFFFF" /><Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Photos</Text>
            </TouchableOpacity>
          </View>
          {!!cameraError && <Text accessibilityRole="alert" style={[s.error, { alignSelf: 'center', backgroundColor: '#101010CC', padding: 12 }]}>{cameraError}</Text>}
          <View style={{ alignItems: 'center', gap: 12 }}>
            <Text style={{ color: '#FFFFFF', fontSize: 14 }}>Take a clear photo of the machine or equipment</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Take machine photo" disabled={!cameraReady || cameraCapturing || galleryOpen}
              onPress={() => void capturePhoto()} style={{ width: 76, height: 76, borderRadius: 38, borderWidth: 5, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', opacity: cameraReady && !cameraCapturing ? 1 : 0.55 }}>
              <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: '#FFFFFF' }} />
            </TouchableOpacity>
          </View>
        </View>
      </View> : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 24 }]}>
        <Text style={s.muted}>{stage === 'warmup' ? 'Add what you’re doing and how long. You can record what you completed afterward.' : 'Set up this exercise now. Planned weight is optional; enter the actual load when you log your sets.'}</Text>
        {!!savedExercises.length && <>
          <WorkoutButton title={showSavedExercises ? 'Hide saved exercises' : 'Use a saved exercise'} onPress={() => setShowSavedExercises(value => !value)} />
          {showSavedExercises && <View style={s.card}>
            {savedExercises.map(saved => <WorkoutButton key={`${saved.id}:${saved.name}`} title={`${saved.name} · ${saved.equipment}`} onPress={() => selectSavedExercise(saved)} />)}
          </View>}
        </>}
        {stage === 'strength' && !!muscle && <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
          <Text style={s.label}>Muscle group:</Text><Text style={s.heading}>{muscle}</Text>
        </View>}
        <Text style={s.label}>{stage === 'warmup' ? 'Activity name' : 'Exercise name'}</Text>
        <TextInput accessibilityLabel={stage === 'warmup' ? 'Warm-up activity name' : 'Exercise name'} value={name} onChangeText={setName}
          placeholder={stage === 'warmup' ? 'For example, jumping jacks' : 'For example, shoulder press'} placeholderTextColor={color(Colors.textSecondary)} style={input} maxLength={120} />
        {stage === 'strength' && <>
          <Text style={s.label}>Equipment</Text>
          <TextInput accessibilityLabel="Equipment" value={equipment} onChangeText={setEquipment}
            placeholder="Type equipment or Bodyweight" placeholderTextColor={color(Colors.textSecondary)} style={input} maxLength={120} />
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
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Take a photo" onPress={() => void openCamera()} disabled={busy}
              style={[s.card, { flex: 1, minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderColor: color(Colors.primary), borderWidth: 1 }]}>
              <Ionicons name="camera-outline" size={25} color={color(Colors.primary)} /><Text style={s.label}>Take a photo</Text>
            </TouchableOpacity>
            <WorkoutImageSearch exercise={{ name, equipment, muscle }} onSaveImage={setPhotoUri} />
          </View>
          {photoUri && <View style={{ gap: 8 }}><Image source={{ uri: photoUri }} style={{ width: '100%', height: 180, borderRadius: 14 }} contentFit="cover" />
            <WorkoutButton title="Remove photo" disabled={busy} onPress={() => setPhotoUri(null)} /></View>}
        </>}
        <WorkoutVideoSuggestions exercise={{ ...videoExerciseBase, name, muscle: muscle ?? '', equipment }} onSaveVideoUrl={setVideoUrl} />
        <Text style={s.label}>Or paste a video link (optional)</Text>
        <TextInput accessibilityLabel="Video link" value={videoUrl} onChangeText={setVideoUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="https://…" placeholderTextColor={color(Colors.textSecondary)} style={input} />
        {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
        <WorkoutButton title={busy ? 'Saving…' : stage === 'warmup' ? 'Save warm-up and start' : 'Save exercise and start'} primary disabled={busy} onPress={() => void save()} />
      </ScrollView>}
    </KeyboardAvoidingView>
  </Modal>;
}
