import AsyncStorage from '@react-native-async-storage/async-storage';
import { assertAccount } from './accountData';
import type { WorkoutVoiceDraft } from '@/src/workouts/types';

export interface PendingWorkoutVoiceDraft { version: 1; note: string; rows: WorkoutVoiceDraft[] | null }
const writes = new Map<string, Promise<void>>();
const keyFor = (owner: string, sessionId: string, exerciseId: string) =>
  `spicestrong_workout_voice:${encodeURIComponent(owner)}:${encodeURIComponent(sessionId)}:${encodeURIComponent(exerciseId)}`;

function enqueue(key: string, action: () => Promise<void>): Promise<void> {
  const next = (writes.get(key) ?? Promise.resolve()).catch(() => {}).then(action);
  writes.set(key, next);
  const release = () => { if (writes.get(key) === next) writes.delete(key); };
  void next.then(release, release);
  return next;
}

export async function readWorkoutVoiceDraft(owner: string, sessionId: string, exerciseId: string): Promise<PendingWorkoutVoiceDraft | null> {
  await assertAccount(owner);
  const key = keyFor(owner, sessionId, exerciseId);
  await writes.get(key)?.catch(() => {});
  const raw = await AsyncStorage.getItem(key);
  await assertAccount(owner);
  if (!raw) return null;
  const value = JSON.parse(raw);
  if (value?.version !== 1 || typeof value.note !== 'string' || value.note.length > 4000
    || value.rows !== null && (!Array.isArray(value.rows) || value.rows.length > 20)) {
    throw new Error('The saved workout note could not be restored. You can keep editing a new note.');
  }
  const number = (input: unknown) => input === '__invalid_number__' ? NaN : input;
  const rows = value.rows?.map((row: WorkoutVoiceDraft) => {
    if (!row || ![null, 'lb', 'kg'].includes(row.unit)
      || !['per_hand', 'total', 'bodyweight', 'unspecified'].includes(row.basis)) throw new Error('The saved set draft could not be restored.');
    const restored = { ...row, setNumber: number(row.setNumber), reps: number(row.reps), seconds: number(row.seconds), weight: number(row.weight) };
    if (typeof restored.setNumber !== 'number' || [restored.reps, restored.seconds, restored.weight].some(item => item !== null && typeof item !== 'number')) {
      throw new Error('The saved set draft could not be restored.');
    }
    return restored as WorkoutVoiceDraft;
  }) ?? null;
  return { version: 1, note: value.note, rows };
}

export function saveWorkoutVoiceDraft(owner: string, sessionId: string, exerciseId: string, draft: PendingWorkoutVoiceDraft): Promise<void> {
  // Preserve an unfinished invalid numeric field across JSON serialization, rather than silently turning it into a valid empty value.
  const raw = JSON.stringify(draft, (_key, value) => typeof value === 'number' && !Number.isFinite(value) ? '__invalid_number__' : value);
  return enqueue(keyFor(owner, sessionId, exerciseId), async () => {
    await assertAccount(owner);
    await AsyncStorage.setItem(keyFor(owner, sessionId, exerciseId), raw);
  });
}

export function clearWorkoutVoiceDraft(owner: string, sessionId: string, exerciseId: string): Promise<void> {
  return enqueue(keyFor(owner, sessionId, exerciseId), async () => {
    await assertAccount(owner);
    await AsyncStorage.removeItem(keyFor(owner, sessionId, exerciseId));
  });
}
