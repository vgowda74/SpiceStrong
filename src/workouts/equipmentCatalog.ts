import { MOVEKIT_EQUIPMENT, MOVEKIT_EXERCISES, canonicalMoveKitEquipment } from './moveKitCatalog';
export type EquipmentOption = { id: string; label: string; icon: string; supported: boolean; exerciseCount?: number };
export type EquipmentGroup = { title: string; items: readonly EquipmentOption[] };

/** Canonical equipment union uses every primary and supporting vendor implement. */
export const WORKOUT_EQUIPMENT = MOVEKIT_EQUIPMENT;
const GYM_FIXED = new Set(['Cable', 'Machine', 'Squat Rack', 'Landmine', 'Sled', 'Battle Ropes']);
const GROUPS: readonly { title: string; items: readonly string[]; icon: string }[] = [
  { title: 'FREE WEIGHTS', items: ['Dumbbells', 'Barbell', 'Kettlebell', 'Weight Plate'], icon: 'dumbbell' },
  { title: 'BENCHES AND SUPPORTS', items: ['Bench', 'Chair', 'Box', 'Pull-up Bar', 'Dip Bars', 'Squat Rack', 'Wall', 'Pole'], icon: 'seat' },
  { title: 'CABLES AND MACHINES', items: ['Cable', 'Machine', 'Landmine', 'Wrist Roller'], icon: 'weight-lifter' },
  { title: 'CARDIO AND CONDITIONING', items: ['Bicycle', 'Battle Ropes', 'Sled'], icon: 'run' },
  { title: 'BODYWEIGHT AND ACCESSORIES', items: [], icon: 'human' },
];
const named = new Set(GROUPS.flatMap(group => [...group.items]));
function equipmentGroups(location: 'home' | 'gym'): readonly EquipmentGroup[] {
  return GROUPS.map(group => ({ title: group.title, items: WORKOUT_EQUIPMENT
    .filter(id => (group.items.length ? group.items.includes(id) : !named.has(id)) && (location === 'gym' || !GYM_FIXED.has(id)))
    .map(id => ({ id, label: id, icon: group.icon, supported: true,
      exerciseCount: MOVEKIT_EXERCISES.filter(exercise => exercise.requiredEquipment.includes(id)).length })) }))
    .filter(group => group.items.length > 0);
}
export const HOME_EQUIPMENT_GROUPS = equipmentGroups('home');
export const GYM_EQUIPMENT_GROUPS = equipmentGroups('gym');
export const HOME_EQUIPMENT_OPTIONS = HOME_EQUIPMENT_GROUPS.flatMap(group => [...group.items]);
export const GYM_EQUIPMENT_OPTIONS = GYM_EQUIPMENT_GROUPS.flatMap(group => [...group.items]);
export const HOME_EQUIPMENT_COUNT = HOME_EQUIPMENT_OPTIONS.length;
export const GYM_EQUIPMENT_COUNT = GYM_EQUIPMENT_OPTIONS.length;
export function getWorkoutEquipmentOptions(location: 'home' | 'gym'): readonly EquipmentOption[] {
  return location === 'gym' ? GYM_EQUIPMENT_OPTIONS : HOME_EQUIPMENT_OPTIONS;
}
/** Keep recognized legacy custom/support values readable without showing them as new catalog choices. */
export const RECOGNIZED_WORKOUT_EQUIPMENT: readonly string[] = [...WORKOUT_EQUIPMENT, 'Adjustable bench', 'Exercise mat', 'Other'];
export function normalizeWorkoutEquipment(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((value): value is string => typeof value === 'string')
    .map(value => value === 'Adjustable bench' ? 'Bench' : canonicalMoveKitEquipment(value))
    .filter(value => RECOGNIZED_WORKOUT_EQUIPMENT.includes(value)))];
}
