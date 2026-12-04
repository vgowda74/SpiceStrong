import { BackButton } from '@/components/BackButton';
import React, { useState } from 'react';
import { FlatList, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/src/theme';
import { Typography } from '@/src/theme/typography';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { getMoveKitMedia, MOVEKIT_VIDEO_BACKGROUND } from '@/src/workouts/moveKitMedia';
import type { MoveKitExercise } from '@/src/workouts/moveKitCatalog';
import { workoutStyles } from './WorkoutUi';
import { WorkoutEquipmentField } from './WorkoutEquipmentField';
import { MUSCLE_FOCUS_OPTIONS } from '@/src/workouts/muscleFocus';
import { MuscleFocusIcon } from './MuscleFocusIcon';

type Props = {
  /** The parent supplies only the confirmed muscle/equipment/restriction matches. */
  options: readonly MoveKitExercise[];
  muscles: readonly string[];
  equipment: readonly string[];
  onSelect: (exercise: MoveKitExercise) => void;
  onEquipment: () => void;
  onMuscles?: (muscles: string[]) => void;
  equipmentReady?: boolean;
  onClose: () => void;
};

/** A virtualized visual library inside the editor's existing native modal. */
export function WorkoutExerciseLibraryPicker({ options, muscles, equipment, onSelect, onEquipment, onMuscles, equipmentReady = true, onClose }: Props) {
  const s = useThemedStyles(styles); const w = useThemedStyles(workoutStyles);
  const color = useAppThemeColor(); const insets = useSafeAreaInsets();
  const [search, setSearch] = useState('');
  const query = search.trim().toLocaleLowerCase();
  const choices = options.filter(item => !query
    || `${item.name} ${item.aliases.join(' ')} ${item.requiredEquipment.join(' ')}`.toLocaleLowerCase().includes(query));
  return <View accessibilityViewIsModal onAccessibilityEscape={onClose} style={s.screen}>
    <View style={w.header}><BackButton onPress={onClose} /><Text accessibilityRole="header" style={w.title}>Choose exercise</Text></View>
    <FlatList data={choices} keyExtractor={item => item.id} numColumns={2}
      initialNumToRender={10} maxToRenderPerBatch={10} windowSize={5}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      showsVerticalScrollIndicator={false} columnWrapperStyle={s.row}
      contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 24 }]}
      ListHeaderComponent={<View style={s.summary}>
        <WorkoutEquipmentField selected={equipment} onPress={onEquipment} />
        {equipmentReady && <Text style={w.heading}>Muscle groups</Text>}
        {equipmentReady && (onMuscles ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {MUSCLE_FOCUS_OPTIONS.map(group => {
            const checked = group.muscles.some(muscle => muscles.includes(muscle));
            return <TouchableOpacity key={group.id} accessibilityRole="checkbox" accessibilityLabel={group.label}
              accessibilityState={{ checked, disabled: !equipmentReady }} disabled={!equipmentReady}
              onPress={() => onMuscles(checked ? muscles.filter(muscle => !(group.muscles as readonly string[]).includes(muscle)) : [...new Set([...muscles, ...group.muscles])])}
              style={[w.button, { width: '30%', flexGrow: 1, minHeight: 112, paddingHorizontal: 5 }, checked && { borderColor: color(Colors.primary), backgroundColor: color(Colors.surface) }]}>
              <MuscleFocusIcon muscle={group.id} selected focused accent="#355CFF" size={68} />
              <Text style={w.text}>{checked ? '✓ ' : ''}{group.label}</Text>
            </TouchableOpacity>;
          })}
        </View> : <Text style={w.muted}>{muscles.join(' · ')}</Text>)}
        {equipmentReady && muscles.length > 0 && <><Text style={w.heading}>Exercise library</Text>
        <TextInput accessibilityLabel="Search exercise library" value={search} onChangeText={setSearch}
          placeholder="Search exercises or equipment" placeholderTextColor={color(Colors.textSecondary)}
          style={w.input} maxLength={120} autoCorrect={false} />
        <Text accessibilityLiveRegion="polite" style={w.muted}>{choices.length} matching {choices.length === 1 ? 'exercise' : 'exercises'}</Text></>}
      </View>}
      ListEmptyComponent={<Text style={w.text}>{!equipmentReady ? 'Select your equipment first.' : !muscles.length ? 'Select a muscle group to see matching exercises.' : options.length ? 'No exercises match your search.'
        : 'No library exercise matches this muscle group, equipment and movement preferences. Change equipment or go back to enter your own exercise.'}</Text>}
      renderItem={({ item }) => {
        const media = getMoveKitMedia({ libraryId: item.id, name: item.name, equipment: item.equipment });
        return <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Choose ${item.name}. ${item.requiredEquipment.join(', ')}. Review planned sets next.`}
          activeOpacity={0.78} onPress={() => onSelect(item)} style={s.tile}>
          <View style={s.poster}>{media?.poster && <Image source={media.poster} contentFit="contain" style={StyleSheet.absoluteFill} accessible={false} />}</View>
          <View style={s.copy}><Text numberOfLines={3} style={s.name}>{item.name}</Text><Text numberOfLines={2} style={s.equipment}>{item.requiredEquipment.join(' + ')}</Text></View>
        </TouchableOpacity>;
      }} />
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: 12, gap: 12 },
  summary: { gap: 10, paddingBottom: 4 },
  row: { justifyContent: 'space-between' },
  tile: { width: '48%', borderWidth: 1, borderColor: Colors.border, borderRadius: 6, overflow: 'hidden', backgroundColor: Colors.surface },
  poster: { width: '100%', aspectRatio: 16 / 9, backgroundColor: MOVEKIT_VIDEO_BACKGROUND },
  copy: { padding: 10, gap: 5 },
  name: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 14, lineHeight: 19, fontWeight: '700' },
  equipment: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 12, lineHeight: 17 },
});
