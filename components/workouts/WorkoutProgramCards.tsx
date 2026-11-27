import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Typography } from '@/src/theme/typography';
import { getMoveKitExercise } from '@/src/workouts/moveKitCatalog';
import { filterWorkoutPrograms, WORKOUT_PROGRAMS, type WorkoutProgram } from '@/src/workouts/programs';
import { WorkoutMuscleImage } from './WorkoutMuscleImage';

const PUSH_PULL_LEGS_COVER = require('@/assets/images/workout-programs/push-pull-legs-v1.png');

export type ProgramLevel = WorkoutProgram['level'];
export type ProgramColors = { card: string; ink: string; muted: string; accent: string; border: string };

export function WorkoutProgramCards({ query, location, levels, equipment, colors, onOpen, onAdd, onClear }: {
  query: string; location?: 'home' | 'gym'; levels: readonly ProgramLevel[]; equipment: readonly string[];
  colors: ProgramColors; onOpen: (id: string) => void; onAdd: (id: string) => void; onClear: () => void;
}) {
  const programs = filterWorkoutPrograms(WORKOUT_PROGRAMS, { query, location, levels, equipment });
  return <View style={styles.section}>
    {programs.map(program => {
      const first = getMoveKitExercise(program.routines[0]?.exercises[0]?.libraryId ?? '');
      const cover = program.id === 'beginner-push-pull-legs-gym' ? PUSH_PULL_LEGS_COVER : undefined;
      return <View key={program.id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`View ${program.name}, ${program.routines.length} routines`}
          onPress={() => onOpen(program.id)} style={styles.preview}>
        <View style={styles.art}>
          {cover ? <Image source={cover} contentFit="contain" accessible={false} style={styles.cover} />
            : first && <WorkoutMuscleImage decorative muscle={first.muscle} exercise={{ name: first.name, equipment: first.equipment, libraryId: first.id }} width={124} height={158} />}
        </View>
        <View style={styles.copy}>
          <Text style={[styles.title, { color: colors.ink }]}>{program.name}</Text>
          <Text style={[styles.meta, { color: colors.muted }]}>{program.level.charAt(0).toUpperCase() + program.level.slice(1)} · {program.location === 'gym' ? 'Gym' : 'Home'}</Text>
          <Text style={[styles.meta, { color: colors.muted }]}>{program.routines.length} training days · {program.routines.map(routine => routine.name).join(' / ')}</Text>
        </View>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Add ${program.name}`}
          accessibilityHint={`Choose ${program.routines.length} different training days`}
          onPress={() => onAdd(program.id)} style={[styles.add, { backgroundColor: colors.accent }]}>
          <Ionicons name="add" size={26} color="#FFFFFF" />
        </TouchableOpacity>
      </View>;
    })}
    {!programs.length && <View style={[styles.empty, { borderColor: colors.border, backgroundColor: colors.card }]}>
      <Text style={[styles.meta, { color: colors.muted }]}>{location === 'home' && !WORKOUT_PROGRAMS.some(program => program.location === 'home')
        ? 'Home programs will appear here as they are added.' : 'No programs match these filters.'}</Text>
      {(!!query.trim() || !!location || levels.length > 0 || equipment.length > 0) && <TouchableOpacity accessibilityRole="button" onPress={onClear} style={styles.clear}>
        <Text style={[styles.meta, { color: colors.accent, fontWeight: '700' }]}>Clear search and filters</Text>
      </TouchableOpacity>}
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: 12, marginBottom: 22 },
  heading: { fontFamily: Typography.fontFamily, fontSize: Typography.sectionTitle, fontWeight: '700' },
  card: { borderWidth: 1, borderRadius: 20, minHeight: 180, padding: 10, flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  preview: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
  art: { width: 124, height: 158, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  cover: { width: 124, height: 158, borderRadius: 18 },
  add: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  copy: { flex: 1, minWidth: 0, gap: 8 },
  title: { fontFamily: Typography.fontFamily, fontSize: 17, lineHeight: 23, fontWeight: '700' },
  meta: { fontFamily: Typography.fontFamily, fontSize: 13, lineHeight: 19 },
  empty: { padding: 18, borderRadius: 16, borderWidth: 1 },
  clear: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
});
