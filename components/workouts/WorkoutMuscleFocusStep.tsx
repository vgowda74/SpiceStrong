import React, { useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HomeButton } from '@/components/HomeButton';
import { MuscleFocusIcon } from './MuscleFocusIcon';
import { useAppTheme } from '@/src/theme/AppTheme';
import { MUSCLE_FOCUS_OPTIONS, WORKOUT_FOCUS_PRESETS, type MuscleFocusId } from '@/src/workouts/muscleFocus';
import { HOME_WORKOUT_EQUIPMENT, WORKOUT_INTENSITIES, type WorkoutIntensity } from '@/src/workouts/setup';
import { CARDIO_TRAINING_OPTIONS, HEALTH_RESTRICTION_OPTIONS, type CardioPreferenceId, type HealthRestrictionId } from '@/src/workouts/preferences';
import { WorkoutPreferenceSelector } from './WorkoutPreferenceSelector';
import type { WorkoutArea } from '@/src/workouts/types';

export function WorkoutMuscleFocusStep({ area, selectedMuscles, intensity, equipment, cardioPreferences, healthRestrictions,
  onIntensityChange, onEquipmentChange, onCardioChange, onRestrictionsChange, onAreaChange, onToggleMuscle, onBack, onContinue }: {
  area: WorkoutArea;
  selectedMuscles: readonly MuscleFocusId[];
  intensity: WorkoutIntensity;
  equipment: readonly string[];
  cardioPreferences: readonly CardioPreferenceId[];
  healthRestrictions: readonly HealthRestrictionId[];
  onIntensityChange: (value: WorkoutIntensity) => void;
  onEquipmentChange: (values: string[]) => void;
  onCardioChange: (values: CardioPreferenceId[]) => void;
  onRestrictionsChange: (values: HealthRestrictionId[]) => void;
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
    ? { background: '#FFFFFF', text: '#172334', muted: '#65758A', surface: '#F0F4FA', border: '#D7E0EC', accent: '#1664D9', accentText: '#1664D9' }
    : { background: '#0F0F0F', text: '#F8F1E8', muted: '#C5B5A5', surface: '#231D18', border: '#49382D', accent: '#A94724', accentText: '#E8A87C' };
  const columns = fontScale > 1.75 ? 1 : width < 350 || fontScale > 1.25 ? 2 : 3;
  const tileWidth = (Math.min(width, 720) - 40 - 12 * (columns - 1)) / columns;
  const preset = WORKOUT_FOCUS_PRESETS.find(option => option.area === area) ?? WORKOUT_FOCUS_PRESETS[0];
  const muscles = MUSCLE_FOCUS_OPTIONS.filter(option => preset.muscleIds.some(id => id === option.id));
  const canContinue = selectedMuscles.length > 0;
  const [selector, setSelector] = useState<'cardio' | 'equipment' | 'restrictions' | null>(null);
  const equipmentOptions = HOME_WORKOUT_EQUIPMENT.map(value => ({ id: value, label: value,
    description: value === 'Bodyweight' ? 'Include movements without weights, including optional cardio.'
      : value === 'Bench' ? 'Also select Dumbbells for dumbbell bench press.'
      : value === 'Exercise mat' ? 'Optional accessory. Select Bodyweight or another type of equipment for exercise suggestions.'
      : value === 'Chair' ? 'Use a stable chair without wheels.' : undefined,
  }));
  const cardioCount = CARDIO_TRAINING_OPTIONS.filter(option => cardioPreferences.includes(option.id)).length;
  const equipmentCount = HOME_WORKOUT_EQUIPMENT.filter(value => equipment.includes(value)).length;
  const restrictionCount = HEALTH_RESTRICTION_OPTIONS.filter(option => healthRestrictions.includes(option.id)).length;
  const preferenceRow = (key: 'cardio' | 'equipment' | 'restrictions', label: string, count: string) =>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${label}, ${count} selected`}
      accessibilityHint={`Choose ${label.toLowerCase()}`} onPress={() => setSelector(key)}
      style={[s.preferenceRow, { borderBottomColor: colors.border }]}>
      <Text style={[s.preferenceLabel, { color: colors.text }]}>{label}</Text>
      <Text style={[s.preferenceCount, { color: colors.muted }]}>{count}</Text>
      <Ionicons accessible={false} name="chevron-forward" size={20} color={colors.text} />
    </TouchableOpacity>;

  return <View style={[s.screen, { backgroundColor: colors.background, paddingTop: insets.top }]}>
    <View style={s.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to workout setup" onPress={onBack} style={s.back}>
        <Ionicons name="arrow-back" size={25} color={colors.text} />
      </TouchableOpacity>
      <Text style={[s.headerTitle, { color: colors.text }]}>Create My Workout</Text>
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
            <Text style={[s.selection, { color: selected ? colors.accentText : colors.muted }]}>{selected ? 'Selected' : 'Tap to select'}</Text>
          </TouchableOpacity>;
        })}
      </View>

      <View style={s.intensitySection}>
        <Text style={[s.sectionTitle, { color: colors.text }]}>Intensity</Text>
        <View accessibilityRole="radiogroup" accessibilityLabel="Workout intensity" style={s.grid}>
          {WORKOUT_INTENSITIES.map((option, index) => {
            const selected = intensity === option.value;
            return <TouchableOpacity key={option.value} accessibilityRole="radio" accessibilityState={{ checked: selected }}
              onPress={() => onIntensityChange(option.value)} activeOpacity={0.8}
              style={[s.intensityChoice, { width: tileWidth, backgroundColor: selected ? colors.accent : colors.surface,
                borderColor: selected ? colors.accent : colors.border }]}>
              <MaterialCommunityIcons accessible={false} name={index === 0 ? 'signal-cellular-1' : index === 1 ? 'signal-cellular-2' : 'signal-cellular-3'}
                size={34} color={selected ? '#FFFFFF' : colors.text} />
              <Text style={[s.intensityLabel, { color: selected ? '#FFFFFF' : colors.text }]}>{option.label}</Text>
            </TouchableOpacity>;
          })}
        </View>
        <Text style={[s.intensityHelp, { color: colors.muted }]}>Suggested reps and hold times change with intensity. Sets adapt to your time; choose your own weight.</Text>
      </View>
      <View style={s.preferences}>
        {preferenceRow('cardio', 'Cardio Training', `${cardioCount} of ${CARDIO_TRAINING_OPTIONS.length}`)}
        {preferenceRow('equipment', 'Equipment', `${equipmentCount} of ${HOME_WORKOUT_EQUIPMENT.length}`)}
        {preferenceRow('restrictions', 'Health Restrictions', restrictionCount ? String(restrictionCount) : 'None')}
      </View>
    </ScrollView>
    <View style={[s.footer, { backgroundColor: colors.background, paddingBottom: insets.bottom + 14 }]}>
      <Text accessibilityLiveRegion="polite" style={[s.summary, { color: colors.muted }]}>
        {canContinue ? `${selectedMuscles.length} muscle group${selectedMuscles.length === 1 ? '' : 's'} selected` : 'Select at least one muscle group.'}
      </Text>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Create My Workout" accessibilityHint="Generate an editable workout to review."
        accessibilityState={{ disabled: !canContinue }} disabled={!canContinue} onPress={onContinue} activeOpacity={0.85}
        style={[s.continue, { backgroundColor: colors.accent, opacity: canContinue ? 1 : 0.45 }]}>
        <Text style={s.continueText}>Create My Workout</Text>
        <Ionicons name="arrow-forward" size={20} color="#FFFFFF" />
      </TouchableOpacity>
    </View>
    {selector === 'cardio' && <WorkoutPreferenceSelector title="Cardio Training" options={CARDIO_TRAINING_OPTIONS}
      selected={cardioPreferences} description="Choose optional cardio movements. They share your target workout time and may be left out if they conflict with your restrictions or do not fit."
      onClose={() => setSelector(null)} onApply={values => {
        onCardioChange(CARDIO_TRAINING_OPTIONS.filter(option => values.includes(option.id)).map(option => option.id)); setSelector(null);
      }} />}
    {selector === 'equipment' && <WorkoutPreferenceSelector title="Equipment" options={equipmentOptions}
      selected={equipment} minimumSelected={1} description="Choose the equipment available to you. We only suggest catalog exercises whose equipment requirements are met."
      onClose={() => setSelector(null)} onApply={values => {
        onEquipmentChange(HOME_WORKOUT_EQUIPMENT.filter(value => values.includes(value))); setSelector(null);
      }} />}
    {selector === 'restrictions' && <WorkoutPreferenceSelector title="Health Restrictions" options={HEALTH_RESTRICTION_OPTIONS}
      selected={healthRestrictions} description="Choose movements you need to avoid. These filters do not assess medical fitness. Follow any guidance from your clinician."
      onClose={() => setSelector(null)} onApply={values => {
        onRestrictionsChange(HEALTH_RESTRICTION_OPTIONS.filter(option => values.includes(option.id)).map(option => option.id)); setSelector(null);
      }} />}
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
  intensitySection: { marginTop: 34, gap: 14 },
  sectionTitle: { fontSize: 26, fontWeight: '800' },
  intensityChoice: { minHeight: 106, padding: 12, borderWidth: 1, borderRadius: 20, alignItems: 'center', justifyContent: 'center', gap: 6 },
  intensityLabel: { fontSize: 17, fontWeight: '700', textAlign: 'center' },
  intensityHelp: { fontSize: 12, lineHeight: 18 },
  preferences: { marginTop: 24 },
  preferenceRow: { minHeight: 64, paddingVertical: 18, borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  preferenceLabel: { flex: 1, fontSize: 17, fontWeight: '700' },
  preferenceCount: { fontSize: 16 },
  footer: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 12, gap: 10 },
  summary: { fontSize: 13, lineHeight: 18, textAlign: 'center' },
  continue: { minHeight: 58, padding: 16, borderRadius: 19, flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center' },
  continueText: { color: '#FFFFFF', fontSize: 17, fontWeight: '800', flexShrink: 1, textAlign: 'center' },
});
