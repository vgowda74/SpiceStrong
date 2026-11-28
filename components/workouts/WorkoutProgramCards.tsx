import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Typography } from '@/src/theme/typography';
import { getMoveKitExercise } from '@/src/workouts/moveKitCatalog';
import { filterWorkoutPrograms, getWorkoutProgramTrainingDayCount, WORKOUT_PROGRAMS, type WorkoutProgram } from '@/src/workouts/programs';
import { WorkoutMuscleImage } from './WorkoutMuscleImage';

const PROGRAM_COVERS: Readonly<Record<string, { source: number; background: string }>> = {
  'beginner-push-pull-legs-gym': { source: require('@/assets/images/workout-programs/push-pull-legs-v1.png'), background: '#382013' },
  'intermediate-full-body-gym': { source: require('@/assets/images/workout-programs/intermediate-full-body-blue-v2.png'), background: '#061431' },
  'intermediate-push-pull-legs-gym': { source: require('@/assets/images/workout-programs/intermediate-push-pull-legs-violet-v1.png'), background: '#26072F' },
  'beginner-full-body-home': { source: require('@/assets/images/workout-programs/beginner-full-body-home-green-v1.png'), background: '#073C1B' },
  'beginner-full-body-dumbbells-home': { source: require('@/assets/images/workout-programs/beginner-full-body-dumbbells-ivory-v1.png'), background: '#F5E9D9' },
  'beginner-upper-lower-dumbbells-home': { source: require('@/assets/images/workout-programs/beginner-upper-lower-dumbbells-gold-v1.png'), background: '#F6B900' },
  'beginner-push-pull-legs-dumbbells-home': { source: require('@/assets/images/workout-programs/beginner-push-pull-legs-dumbbells-aqua-v1.png'), background: '#00DEE5' },
  'beginner-full-body-gym': { source: require('@/assets/images/workout-programs/beginner-full-body-gym-rose-v1.png'), background: '#F655AF' },
  'beginner-upper-lower-gym': { source: require('@/assets/images/workout-programs/beginner-upper-lower-gym-graphite-v1.png'), background: '#242A2F' },
  'intermediate-full-body-dumbbells-home': { source: require('@/assets/images/workout-programs/intermediate-full-body-dumbbells-pearl-v1.png'), background: '#EAF1FC' },
  'intermediate-push-pull-legs-home': { source: require('@/assets/images/workout-programs/intermediate-push-pull-legs-home-mint-v1.png'), background: '#B8E9D8' },
  'intermediate-full-body-home': { source: require('@/assets/images/workout-programs/intermediate-full-body-home-terracotta-v1.png'), background: '#D1815F' },
  'intermediate-push-pull-legs-dumbbells-home': { source: require('@/assets/images/workout-programs/intermediate-push-pull-legs-dumbbells-petrol-v1.png'), background: '#003A45' },
  'intermediate-upper-lower-gym': { source: require('@/assets/images/workout-programs/intermediate-upper-lower-gym-ice-v1.png'), background: '#A2EFF5' },
  'four-day-phul-gym': { source: require('@/assets/images/workout-programs/four-day-phul-gym-orange-v1.png'), background: '#FF7E12' },
};

const LEVEL_LABEL_COLORS = {
  beginner: { background: '#DCFCE7', text: '#166534' },
  intermediate: { background: '#FEF3C7', text: '#92400E' },
  advanced: { background: '#F3E8FF', text: '#6B21A8' },
} as const;
const LOCATION_LABEL_COLORS = {
  gym: { background: '#DBEAFE', text: '#1E40AF' },
  home: { background: '#FFEDD5', text: '#9A3412' },
} as const;

function ProgramArtwork({ program, onOpen }: { program: WorkoutProgram; onOpen: (id: string) => void }) {
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const first = getMoveKitExercise(program.routines[0]?.exercises[0]?.libraryId ?? '');
  const cover = PROGRAM_COVERS[program.id];
  return <TouchableOpacity accessibilityRole="button" accessibilityLabel={`View ${program.name} cover and routines`}
    onPress={() => onOpen(program.id)} style={[styles.art, cover && { backgroundColor: cover.background }]} onLayout={event => {
      const { width, height } = event.nativeEvent.layout;
      setBounds(previous => previous.width === width && previous.height === height ? previous : { width, height });
    }}>
    {bounds.width > 0 && bounds.height > 0 && (cover
      ? <Image source={cover.source} contentFit="contain" accessible={false} style={{ position: 'absolute', top: 0, left: 0, width: bounds.width, height: bounds.height }} />
      : first && <WorkoutMuscleImage decorative muscle={first.muscle} exercise={{ name: first.name, equipment: first.equipment, libraryId: first.id }}
        width={bounds.width} height={bounds.height} style={{ position: 'absolute', top: 0, left: 0, borderRadius: 0, borderWidth: 0 }} />)}
  </TouchableOpacity>;
}

export type ProgramLevel = WorkoutProgram['level'];
export type ProgramColors = { card: string; ink: string; muted: string; accent: string; border: string };

export function WorkoutProgramCards({ query, location, levels, equipment, colors, onOpen, onAdd, onClear }: {
  query: string; location?: 'home' | 'gym'; levels: readonly ProgramLevel[]; equipment: readonly string[];
  colors: ProgramColors; onOpen: (id: string) => void; onAdd: (id: string) => void; onClear: () => void;
}) {
  const programs = filterWorkoutPrograms(WORKOUT_PROGRAMS, { query, location, levels, equipment });
  return <View style={styles.section}>
    {programs.map(program => <View key={program.id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <ProgramArtwork program={program} onOpen={onOpen} />
      <View style={styles.body}>
        <View style={styles.cardHeader}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`View ${program.name}, ${program.routines.length} routines`}
          onPress={() => onOpen(program.id)} style={styles.titleLink}>
          <Text numberOfLines={3} adjustsFontSizeToFit minimumFontScale={0.85} style={[styles.title, { color: colors.ink }]}>{program.name}</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Add ${program.name}`}
          accessibilityHint={`Choose ${getWorkoutProgramTrainingDayCount(program)} different training days`}
          onPress={() => onAdd(program.id)} style={[styles.add, { backgroundColor: colors.accent }]}>
          <Ionicons name="add" size={26} color="#FFFFFF" />
        </TouchableOpacity>
        </View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`View ${program.name}, ${program.level} level, ${program.location === 'gym' ? 'Gym' : 'Home'}, ${getWorkoutProgramTrainingDayCount(program)} training days`}
          onPress={() => onOpen(program.id)} style={styles.details}>
          <View style={styles.metadataRow}>
            <View style={[styles.metadataPill, { backgroundColor: LEVEL_LABEL_COLORS[program.level].background }]}>
              <Text style={[styles.metadataText, { color: LEVEL_LABEL_COLORS[program.level].text }]}>{program.level.charAt(0).toUpperCase() + program.level.slice(1)}</Text>
            </View>
            <View style={[styles.metadataPill, { backgroundColor: LOCATION_LABEL_COLORS[program.location].background }]}>
              <Text style={[styles.metadataText, { color: LOCATION_LABEL_COLORS[program.location].text }]}>{program.location === 'gym' ? 'Gym' : 'Home'}</Text>
            </View>
            <View style={[styles.metadataPill, { backgroundColor: '#E0E7FF' }]}>
              <Text style={[styles.metadataText, { color: '#3730A3' }]}>{getWorkoutProgramTrainingDayCount(program)} training days</Text>
            </View>
          </View>
        </TouchableOpacity>
      </View>
    </View>)}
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
  card: { borderWidth: 1, borderRadius: 20, overflow: 'hidden', minHeight: 174, flexDirection: 'row' },
  art: { width: '40%', height: 174, flexShrink: 0, backgroundColor: '#382013', overflow: 'hidden' },
  body: { width: '60%', minWidth: 0, flexShrink: 0 },
  cardHeader: { padding: 12, flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  titleLink: { flex: 1, minWidth: 0 },
  details: { minWidth: 0, paddingHorizontal: 12, paddingBottom: 12, gap: 6 },
  metadataRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  metadataPill: { minHeight: 22, maxWidth: '100%', borderRadius: 7, paddingHorizontal: 7, paddingVertical: 3, justifyContent: 'center' },
  metadataText: { fontFamily: Typography.fontFamily, fontSize: 12, lineHeight: 16, fontWeight: '700' },
  add: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  title: { fontFamily: Typography.fontFamily, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  meta: { fontFamily: Typography.fontFamily, fontSize: 13, lineHeight: 19 },
  empty: { padding: 18, borderRadius: 16, borderWidth: 1 },
  clear: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
});
