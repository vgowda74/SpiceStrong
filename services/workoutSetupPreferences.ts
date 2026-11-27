import { assertAccount, readRecord, saveRecords } from './accountData';
import { WORKOUT_EQUIPMENT, normalizeWorkoutEquipment } from '@/src/workouts/equipmentCatalog';
import { getWorkoutPlans } from './workoutPlannerService';

const EQUIPMENT_KEY = 'workout_home_equipment';
const normalize = (raw: unknown): string[] => normalizeWorkoutEquipment(raw).filter(value => WORKOUT_EQUIPMENT.includes(value));

export async function getSavedWorkoutEquipment(owner: string): Promise<string[] | null> {
  await assertAccount(owner);
  const stored = await readRecord<unknown>(owner, 'preference', EQUIPMENT_KEY);
  if (typeof stored === 'string') {
    try { const equipment = normalize(JSON.parse(stored)); if (equipment.length) return equipment; }
    catch { /* Fall back to the latest saved plan for older accounts. */ }
  }
  const plans = await getWorkoutPlans(owner);
  const latest = plans.find(plan => plan.location !== 'gym' && normalize(plan.availableEquipment).length);
  return latest ? normalize(latest.availableEquipment) : null;
}

export async function saveWorkoutEquipment(owner: string, values: readonly string[]): Promise<void> {
  const equipment = normalize(values);
  if (!equipment.length) throw new Error('Select at least one equipment option.');
  await saveRecords(owner, [{ kind: 'preference', id: EQUIPMENT_KEY, value: JSON.stringify(equipment) }]);
}
