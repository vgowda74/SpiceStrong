import { newId, validateValues } from './domain';
import type { PlannedSet, WeightBasis, WeightUnit } from './types';

/** A patch to one planned row. Null preserves values, except the other effort mode when switching reps/seconds. */
export interface PlannedSetVoiceDraft {
  setNumber: number;
  reps: number | null;
  weight: number | null;
  seconds: number | null;
  unit: WeightUnit | null;
  basis: WeightBasis | null;
  restSeconds: number | null;
}

const fields = ['setNumber', 'reps', 'weight', 'seconds', 'unit', 'basis', 'restSeconds'];

/** Validate model output again in source; a tool schema alone is not validation. */
export function validatePlannedVoiceDrafts(raw: unknown): PlannedSetVoiceDraft[] {
  if (!Array.isArray(raw) || raw.length > 20) throw new Error('Could not interpret this note. Your text is still here to edit.');
  if (!raw.length) throw new Error('Describe the sets for this exercise, including repetitions, weight or rest.');
  const seen = new Set<number>();
  const bounded = (value: unknown, min: number, max: number, integer = false) => value === null
    || (typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max && (!integer || Number.isInteger(value)));
  return raw.map(value => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Some set details were unclear. Edit your note and try again.');
    const row = value as Record<string, unknown>;
    if (Object.keys(row).some(key => !fields.includes(key)) || fields.some(key => !Object.prototype.hasOwnProperty.call(row, key))
      || typeof row.setNumber !== 'number' || !Number.isInteger(row.setNumber) || row.setNumber < 1 || row.setNumber > 20 || seen.has(row.setNumber)
      || !bounded(row.reps, 1, 1000, true) || !bounded(row.weight, 0, 2000) || !bounded(row.seconds, 1, 7200, true)
      || !bounded(row.restSeconds, 0, 3600, true)
      || ![null, 'lb', 'kg'].includes(row.unit as WeightUnit | null)
      || ![null, 'per_hand', 'total', 'bodyweight', 'unspecified'].includes(row.basis as WeightBasis | null)
      || fields.filter(key => key !== 'setNumber').every(key => row[key] === null)) {
      throw new Error('Some set details were unclear. Check the set numbers and values, or edit your note and try again.');
    }
    seen.add(row.setNumber);
    return {
      setNumber: row.setNumber, reps: row.reps as number | null, weight: row.weight as number | null,
      seconds: row.seconds as number | null, unit: row.unit as WeightUnit | null,
      basis: row.basis as WeightBasis | null, restSeconds: row.restSeconds as number | null,
    };
  }).sort((a, b) => a.setNumber - b.setNumber);
}

function convertedWeight(value: number, from: WeightUnit, to: WeightUnit): number {
  if (from === to) return value;
  const poundsPerKilogram = 2.2046226218487757;
  return Math.round((to === 'lb' ? value * poundsPerKilogram : value / poundsPerKilogram) * 1e6) / 1e6;
}

/**
 * Apply reviewed patches to an editor draft, never to completed-session records.
 * Existing identities, untouched values and later rows survive. New rows must be
 * explicitly addressed, contiguous, and contain a repetition or duration target.
 */
export function applyPlannedVoiceDrafts(sets: PlannedSet[], raw: PlannedSetVoiceDraft[]): PlannedSet[] {
  const rows = validatePlannedVoiceDrafts(raw);
  if (sets.length > 20) throw new Error('Use up to 20 sets per exercise.');
  const next = sets.map(set => ({ ...set }));
  for (const row of rows) {
    if (row.setNumber > next.length + 1) throw new Error(`Describe set ${next.length + 1} before adding set ${row.setNumber}.`);
    if (row.weight !== null && row.weight > 0 && row.unit === null) throw new Error(`Choose lb or kg for the weight in set ${row.setNumber}.`);
    const current = next[row.setNumber - 1];
    const updated: PlannedSet = current ? { ...current } : {
      id: newId(), reps: null, weight: null, seconds: null, unit: row.unit ?? 'lb', basis: 'unspecified',
    };
    // Changing only the unit preserves the physical load, rather than relabelling
    // an existing number. An explicitly spoken weight replaces both together.
    if (row.unit !== null) {
      if (row.weight === null && updated.weight !== null) updated.weight = convertedWeight(updated.weight, updated.unit, row.unit);
      updated.unit = row.unit;
    }
    // Match manual entry when changing between repetition and timed targets.
    // Do not leave a hidden duration behind after the user dictates reps, or
    // hidden repetitions behind after they dictate a hold duration.
    if (row.reps !== null) {
      updated.reps = row.reps;
      if (row.seconds === null) updated.seconds = null;
    }
    if (row.seconds !== null) {
      updated.seconds = row.seconds;
      if (row.reps === null) updated.reps = null;
    }
    if (row.weight !== null) updated.weight = row.weight;
    if (row.basis !== null) updated.basis = row.basis;
    // Bodyweight explicitly means no added load. Do not keep an old dumbbell
    // weight when the note intentionally switches this set to bodyweight.
    if (row.basis === 'bodyweight' && row.weight === null) updated.weight = 0;
    if (updated.weight !== null && updated.weight > 0 && updated.basis === 'bodyweight') {
      if (row.basis === 'bodyweight') throw new Error(`Set ${row.setNumber} specifies both bodyweight and added weight. Review that set.`);
      updated.basis = 'unspecified';
    }
    if (row.restSeconds !== null) updated.restSeconds = row.restSeconds;
    validateValues(updated);
    next[row.setNumber - 1] = updated;
  }
  return next;
}
