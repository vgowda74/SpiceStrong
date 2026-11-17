import { Typography } from '@/src/theme/typography';
import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { MuscleFocusIcon } from './MuscleFocusIcon';
import { useAppTheme } from '@/src/theme/AppTheme';
import { MUSCLE_FOCUS_OPTIONS, WORKOUT_FOCUS_PRESETS, type MuscleFocusId } from '@/src/workouts/muscleFocus';
import { HOME_WORKOUT_EQUIPMENT, WORKOUT_INTENSITIES, type WorkoutIntensity } from '@/src/workouts/setup';
import { CARDIO_TRAINING_OPTIONS, HEALTH_RESTRICTION_OPTIONS, type CardioPreferenceId, type HealthRestrictionId } from '@/src/workouts/preferences';
import { WorkoutPreferenceSelector } from './WorkoutPreferenceSelector';
import type { WorkoutArea } from '@/src/workouts/types';

/** Embeddable fields; the parent owns the only page header, scroll and action. */
export function WorkoutMuscleFocusFields({ area, selectedMuscles, intensity, equipment, cardioPreferences, healthRestrictions,
  onIntensityChange, onEquipmentChange, onCardioChange, onRestrictionsChange, onAreaChange, onToggleMuscle }: {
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
}) {
  const { theme } = useAppTheme();
  const { width } = useWindowDimensions();
  const light = theme === 'performance';
  const colors = light
    ? { background: '#FFFFFF', text: '#172334', muted: '#65758A', surface: '#F0F4FA', border: '#D7E0EC', accent: '#1664D9', accentText: '#1664D9' }
    : { background: '#0F0F0F', text: '#F8F1E8', muted: '#C5B5A5', surface: '#231D18', border: '#49382D', accent: '#A94724', accentText: '#E8A87C' };
  const imageSize = Math.max(48, Math.min(96, Math.floor((Math.min(width, 720) - 24 - 16) / 3) - 4));
  const preset = WORKOUT_FOCUS_PRESETS.find(option => option.area === area) ?? WORKOUT_FOCUS_PRESETS[0];
  const muscles = MUSCLE_FOCUS_OPTIONS.filter(option => preset.muscleIds.some(id => id === option.id));
  const [selector, setSelector] = useState<'cardio' | 'equipment' | 'restrictions' | null>(null);
  const equipmentOptions = HOME_WORKOUT_EQUIPMENT.map(value => ({ id: value, label: value,
    description: value === 'Bodyweight' ? 'Include movements without weights, including optional cardio.'
      : value === 'Bench' ? 'Flat-bench presses, supported rows, seated presses and incline push-ups. Select weights separately.'
      : value === 'Adjustable bench' ? 'Select for incline presses and chest-supported incline rows. Select Dumbbells too.'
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
      <Ionicons accessible={false} name="chevron-forward" size={18} color={colors.text} />
    </TouchableOpacity>;

  return <View style={s.fields}>
      <Text accessibilityRole="header" style={[s.sectionTitle, { color: colors.text }]}>Muscle Focus</Text>
      <Text style={[s.subtitle, { color: colors.muted }]}>Choose an area, then select the muscles you want to focus on.</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="Workout body area" style={s.choiceRows}>
        {[WORKOUT_FOCUS_PRESETS.slice(0, 3), WORKOUT_FOCUS_PRESETS.slice(3)].map((row, index) => <View key={index} style={s.choiceRow}>
          {[0, 1, 2].map(column => {
            const option = row[column];
            return option ? <TouchableOpacity key={option.area} accessibilityRole="radio"
              accessibilityState={{ checked: area === option.area }} onPress={() => onAreaChange(option.area)} activeOpacity={0.8}
              style={[s.preset, s.choiceCell, { backgroundColor: area === option.area ? colors.accent : colors.surface,
                borderColor: area === option.area ? colors.accent : colors.border }]}>
              <Text style={[s.presetText, { color: area === option.area ? '#FFFFFF' : colors.text }]}>{option.label}</Text>
            </TouchableOpacity> : <View key={`empty-${column}`} style={s.choiceCell} />;
          })}
        </View>)}
      </View>
      <View style={[s.choiceRows, s.muscleGrid]}>
        {Array.from({ length: Math.ceil(muscles.length / 3) }, (_, index) => muscles.slice(index * 3, index * 3 + 3)).map((row, index) =>
          <View key={index} style={s.choiceRow}>
            {[0, 1, 2].map(column => {
              const option = row[column];
              if (!option) return <View key={`empty-${column}`} style={s.choiceCell} />;
              const selected = selectedMuscles.includes(option.id);
              return <TouchableOpacity key={option.id} accessibilityRole="checkbox" accessibilityLabel={option.label}
                accessibilityState={{ checked: selected }} onPress={() => onToggleMuscle(option.id)} activeOpacity={0.8}
                style={[s.muscle, s.choiceCell]}>
                <View style={[s.illustration, { backgroundColor: colors.surface, borderColor: selected ? colors.accent : colors.border }]}>
                  <MuscleFocusIcon muscle={option.id} selected accent="#355CFF" size={imageSize} />
                  {selected && <View pointerEvents="none" style={[s.check, { backgroundColor: colors.accent }]}>
                    <Ionicons accessible={false} name="checkmark" size={11} color="#FFFFFF" />
                  </View>}
                </View>
                <Text style={[s.muscleName, { color: colors.text }]}>{option.label}</Text>
                <Text style={[s.selection, { color: selected ? colors.accentText : colors.muted }]}>{selected ? 'Selected' : 'Tap to select'}</Text>
              </TouchableOpacity>;
            })}
          </View>)}
      </View>

      <View style={s.intensitySection}>
        <Text accessibilityRole="header" style={[s.sectionTitle, { color: colors.text }]}>Intensity</Text>
        <View accessibilityRole="radiogroup" accessibilityLabel="Workout intensity" style={s.choiceRow}>
          {WORKOUT_INTENSITIES.map((option, index) => {
            const selected = intensity === option.value;
            return <TouchableOpacity key={option.value} accessibilityRole="radio" accessibilityState={{ checked: selected }}
              onPress={() => onIntensityChange(option.value)} activeOpacity={0.8}
              style={[s.intensityChoice, s.choiceCell, { backgroundColor: selected ? colors.accent : colors.surface,
                borderColor: selected ? colors.accent : colors.border }]}>
              <MaterialCommunityIcons accessible={false} name={index === 0 ? 'signal-cellular-1' : index === 1 ? 'signal-cellular-2' : 'signal-cellular-3'}
                size={27} color={selected ? '#FFFFFF' : colors.text} />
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
  fields: { width: '100%' },
  subtitle: { fontFamily: Typography.fontFamily, fontSize: 13, lineHeight: 19, marginTop: 6, marginBottom: 14 },
  choiceRows: { gap: 10 },
  choiceRow: { flexDirection: 'row', gap: 8 },
  choiceCell: { flex: 1, flexBasis: 0, minWidth: 0 },
  preset: { minHeight: 52, paddingHorizontal: 8, paddingVertical: 10, borderWidth: 1, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  presetText: { fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '700', textAlign: 'center' },
  muscleGrid: { marginTop: 18 },
  muscle: { paddingVertical: 4, gap: 4, alignItems: 'center' },
  illustration: { borderWidth: 2, borderRadius: 17, minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  check: { position: 'absolute', top: -3, right: -3, width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  muscleName: { fontFamily: Typography.fontFamily, fontSize: Typography.label, lineHeight: 19, fontWeight: '700', textAlign: 'center' },
  selection: { fontFamily: Typography.fontFamily, fontSize: 11, lineHeight: 16, textAlign: 'center' },
  intensitySection: { marginTop: 24, gap: 10 },
  sectionTitle: { fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, lineHeight: 24, fontWeight: '700' },
  intensityChoice: { minHeight: 80, padding: 9, borderWidth: 1, borderRadius: 15, alignItems: 'center', justifyContent: 'center', gap: 4 },
  intensityLabel: { fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '600', textAlign: 'center' },
  intensityHelp: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, lineHeight: 18 },
  preferences: { marginTop: 18 },
  preferenceRow: { minHeight: 54, paddingVertical: 13, borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  preferenceLabel: { fontFamily: Typography.fontFamily, flex: 1, minWidth: 0, fontSize: 15, lineHeight: 21, fontWeight: '600' },
  preferenceCount: { fontFamily: Typography.fontFamily, fontSize: Typography.label },
});
