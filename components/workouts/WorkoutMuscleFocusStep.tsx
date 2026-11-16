import React from 'react';
import { Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HomeButton } from '@/components/HomeButton';
import { MuscleFocusIcon } from './MuscleFocusIcon';
import { useAppTheme } from '@/src/theme/AppTheme';
import { MUSCLE_FOCUS_OPTIONS, WORKOUT_FOCUS_PRESETS, type MuscleFocusId } from '@/src/workouts/muscleFocus';
import type { WorkoutArea } from '@/src/workouts/types';

export function WorkoutMuscleFocusStep({ area, selectedMuscles, onAreaChange, onToggleMuscle, onBack, onContinue }: {
  area: WorkoutArea;
  selectedMuscles: readonly MuscleFocusId[];
  onAreaChange: (area: WorkoutArea) => void;
  onToggleMuscle: (muscle: MuscleFocusId) => void;
  onBack: () => void;
  onContinue: () => void;
}) {
  const { theme } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const light = theme === 'performance';
  const colors = light
    ? { background: '#FFFFFF', text: '#172334', muted: '#65758A', surface: '#F0F4FA', border: '#D7E0EC', accent: '#1664D9' }
    : { background: '#0F0F0F', text: '#F8F1E8', muted: '#C5B5A5', surface: '#231D18', border: '#49382D', accent: '#A94724' };
  const columns = fontScale > 1.75 ? 1 : width < 350 || fontScale > 1.25 ? 2 : 3;
  const tileWidth = (Math.min(width, 720) - 40 - 12 * (columns - 1)) / columns;
  const preset = WORKOUT_FOCUS_PRESETS.find(option => option.area === area) ?? WORKOUT_FOCUS_PRESETS[0];
  const muscles = MUSCLE_FOCUS_OPTIONS.filter(option => preset.muscleIds.some(id => id === option.id));
  const canContinue = selectedMuscles.length > 0;

  return <View style={[s.screen, { backgroundColor: colors.background, paddingTop: insets.top }]}>
    <View style={s.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to workout setup" onPress={onBack} style={s.back}>
        <Ionicons name="arrow-back" size={25} color={colors.text} />
      </TouchableOpacity>
      <Text style={[s.headerTitle, { color: colors.text }]}>Create Your Workout</Text>
      <HomeButton />
    </View>
    <ScrollView contentContainerStyle={s.content}>
      <Text style={[s.title, { color: colors.text }]}>Muscle Focus</Text>
      <Text style={[s.subtitle, { color: colors.muted }]}>Choose an area, then select the muscles you want to focus on.</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="Workout body area" style={s.grid}>
        {WORKOUT_FOCUS_PRESETS.map(option => <TouchableOpacity key={option.area} accessibilityRole="radio"
          accessibilityState={{ checked: area === option.area }} onPress={() => onAreaChange(option.area)} activeOpacity={0.8}
          style={[s.preset, { width: tileWidth, backgroundColor: area === option.area ? colors.accent : colors.surface,
            borderColor: area === option.area ? colors.accent : colors.border }]}>
          <Text style={[s.presetText, { color: area === option.area ? '#FFFFFF' : colors.text }]}>{option.label}</Text>
        </TouchableOpacity>)}
      </View>

      <View style={[s.grid, s.muscleGrid]}>
        {muscles.map(option => {
          const selected = selectedMuscles.includes(option.id);
          return <TouchableOpacity key={option.id} accessibilityRole="checkbox" accessibilityLabel={option.label}
            accessibilityState={{ checked: selected }} onPress={() => onToggleMuscle(option.id)} activeOpacity={0.8}
            style={[s.muscle, { width: tileWidth }]}>
            <View style={[s.illustration, { backgroundColor: colors.surface, borderColor: selected ? colors.accent : colors.border }]}>
              <MuscleFocusIcon muscle={option.id} selected={selected} accent={colors.accent} size={86} />
              {selected && <View pointerEvents="none" style={[s.check, { backgroundColor: colors.accent }]}>
                <Ionicons name="checkmark" size={13} color="#FFFFFF" />
              </View>}
            </View>
            <Text style={[s.muscleName, { color: colors.text }]}>{option.label}</Text>
            <Text style={[s.selection, { color: selected ? colors.accent : colors.muted }]}>{selected ? 'Selected' : 'Tap to select'}</Text>
          </TouchableOpacity>;
        })}
      </View>
    </ScrollView>
    <View style={[s.footer, { backgroundColor: colors.background, paddingBottom: insets.bottom + 14 }]}>
      <Text accessibilityLiveRegion="polite" style={[s.summary, { color: colors.muted }]}>
        {canContinue ? `${selectedMuscles.length} muscle group${selectedMuscles.length === 1 ? '' : 's'} selected` : 'Select at least one muscle group.'}
      </Text>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Continue to choose exercises"
        accessibilityState={{ disabled: !canContinue }} disabled={!canContinue} onPress={onContinue} activeOpacity={0.85}
        style={[s.continue, { backgroundColor: colors.accent, opacity: canContinue ? 1 : 0.45 }]}>
        <Text style={s.continueText}>Choose Exercises</Text>
        <Ionicons name="arrow-forward" size={20} color="#FFFFFF" />
      </TouchableOpacity>
    </View>
  </View>;
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  header: { padding: 16, gap: 10, flexDirection: 'row', alignItems: 'center' },
  back: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { flex: 1, fontSize: 19, fontWeight: '800' },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 18, paddingBottom: 24 },
  title: { fontSize: 29, fontWeight: '800', fontFamily: Platform.select({ ios: 'PlayfairDisplay_700Bold', android: 'serif', default: 'serif' }) },
  subtitle: { fontSize: 15, lineHeight: 22, marginTop: 10, marginBottom: 22 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  preset: { minHeight: 64, paddingHorizontal: 8, paddingVertical: 14, borderWidth: 1, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  presetText: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  muscleGrid: { marginTop: 26 },
  muscle: { paddingVertical: 7, gap: 6, alignItems: 'center' },
  illustration: { borderWidth: 2, borderRadius: 22, minWidth: 88, minHeight: 88, alignItems: 'center', justifyContent: 'center' },
  check: { position: 'absolute', top: -3, right: -3, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  muscleName: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
  selection: { fontSize: 12, textAlign: 'center' },
  footer: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 12, gap: 10 },
  summary: { fontSize: 13, lineHeight: 18, textAlign: 'center' },
  continue: { minHeight: 58, padding: 16, borderRadius: 19, flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center' },
  continueText: { color: '#FFFFFF', fontSize: 17, fontWeight: '800', flexShrink: 1, textAlign: 'center' },
});
