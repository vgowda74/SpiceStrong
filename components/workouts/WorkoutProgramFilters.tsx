import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Typography } from '@/src/theme/typography';
import { WorkoutEquipmentSelector } from './WorkoutEquipmentSelector';
import type { ProgramColors, ProgramLevel } from './WorkoutProgramCards';

const LEVELS: readonly { id: ProgramLevel; label: string }[] = [
  { id: 'beginner', label: 'Beginner' }, { id: 'intermediate', label: 'Intermediate' }, { id: 'advanced', label: 'Advanced' },
];

export function WorkoutProgramFilters({ location, onLocationChange, levels, onLevelsChange, equipment, onEquipmentChange, colors }: {
  location?: 'home' | 'gym'; onLocationChange: (location: 'home' | 'gym' | undefined) => void;
  levels: readonly ProgramLevel[]; onLevelsChange: (levels: ProgramLevel[]) => void;
  equipment: readonly string[]; onEquipmentChange: (equipment: string[]) => void; colors: ProgramColors;
}) {
  const [equipmentOpen, setEquipmentOpen] = useState(false);
  const [draftLevels, setDraftLevels] = useState<ProgramLevel[]>([]);
  const count = levels.length + equipment.length + (location ? 1 : 0);
  const levelChoices = <View style={styles.levelSection}>
    <Text style={[styles.label, { color: colors.ink }]}>Level</Text>
    <View accessibilityLabel="Program levels" style={styles.row}>
      {LEVELS.map(level => {
        const selected = draftLevels.includes(level.id);
        return <TouchableOpacity key={level.id} accessibilityRole="checkbox" accessibilityState={{ checked: selected }}
          onPress={() => setDraftLevels(previous => selected ? previous.filter(item => item !== level.id) : [...previous, level.id])}
          style={[styles.level, { backgroundColor: selected ? colors.accent : colors.card, borderColor: selected ? colors.accent : colors.border }]}>
          <Text style={[styles.label, { color: selected ? '#FFFFFF' : colors.ink }]}>{level.label}</Text>
        </TouchableOpacity>;
      })}
    </View>
  </View>;
  return <View>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Open package filters, ${count} selected`}
      onPress={() => { setDraftLevels([...levels]); setEquipmentOpen(true); }}
      style={[styles.button, { backgroundColor: colors.card, borderColor: count ? colors.accent : colors.border }]}>
      <Ionicons name="filter-outline" size={22} color={colors.accent} />
      {count > 0 && <View style={[styles.badge, { backgroundColor: colors.accent }]}><Text style={styles.badgeText}>{count}</Text></View>}
    </TouchableOpacity>
    {equipmentOpen && <WorkoutEquipmentSelector selected={equipment} onClose={() => setEquipmentOpen(false)}
      locationTabsOnly initialLocation={location} filterHeader={levelChoices} onClearFilters={() => setDraftLevels([])}
      onApply={(values, selectedLocation) => { onEquipmentChange(values); onLevelsChange([...draftLevels]); onLocationChange(selectedLocation); }} />}
  </View>;
}

const styles = StyleSheet.create({
  levelSection: { gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  button: { width: 46, height: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 14 },
  label: { fontFamily: Typography.fontFamily, fontSize: 13, fontWeight: '600' },
  level: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 14, borderWidth: 1 },
  badge: { position: 'absolute', top: -5, right: -5, minWidth: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  badgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700', fontFamily: Typography.fontFamily },
});
