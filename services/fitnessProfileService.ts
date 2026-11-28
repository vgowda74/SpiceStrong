/**
 * fitnessProfileService.ts — SpiceStrong
 * Stores user fitness profile and calculates daily calorie/macro targets.
 * Uses Mifflin-St Jeor equation for BMR + activity multiplier for TDEE.
 */

import { accountId, assertAccount, listRecords, readRecord, saveRecords } from './accountData';
import { supabase } from './supabase';


// ═══════════════════════════════════════
// TYPES
// ═══════════════════════════════════════

export type FitnessGoal = 'fat_loss' | 'maintenance' | 'muscle_gain' | 'recomposition';
export type Gender = 'male' | 'female' | 'other';
export type ActivityLevel = 'sedentary' | 'lightly_active' | 'moderately_active' | 'very_active' | 'extremely_active';

/** A subjective picture reference, never a measured body-fat reading or calculation input. */
export interface BodyAppearanceSelection {
  reference: 'male' | 'female';
  shape: 'slender' | 'fit' | 'medium' | 'fuller';
  // Optional so older shape-only choices never become estimates automatically.
  bodyFatEstimate?: {
    minPercent: number;
    maxPercent: number | null;
    source: 'self_reported_reference';
    selectedAt: number;
  };
}

export interface FitnessProfile {
  goal: FitnessGoal;
  gender: Gender;
  age: number;              // years
  heightCm: number;         // always stored in cm
  weightKg: number;         // always stored in kg
  targetWeightKg?: number;  // optional
  bodyFatPercent?: number;  // optional
  bodyAppearance?: BodyAppearanceSelection;
  waistCm?: number;         // optional tape measurement
  neckCm?: number;          // optional tape measurement
  shouldersCm?: number;
  hipCm?: number;           // optional tape measurement
  abdomenCm?: number;
  activityLevel: ActivityLevel;
  customMacroTargets?: Pick<MacroTargets, 'calories' | 'proteinG' | 'carbsG' | 'fatG'>;
  updatedAt: number;        // timestamp
}

export interface MacroTargets {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  tdee: number;
  bmr: number;
}

export interface RecordedBodyFatReading { percent: number; timestamp: number }
export type ProfileBodyFatDisplay =
  | { source: 'recorded'; label: 'Recorded'; text: string; percent: number }
  | { source: 'self_reported_reference'; label: 'Self-reported reference'; text: string };
const validRecordedBodyFat = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 2 && value <= 75;

/** A reference range stays a range; it never becomes a scalar measurement. */
export function getProfileBodyFatDisplay(
  profile: Pick<FitnessProfile, 'bodyFatPercent' | 'bodyAppearance' | 'updatedAt'> | null,
  latest?: RecordedBodyFatReading | null,
): ProfileBodyFatDisplay | null {
  if (!profile) return null;
  const scalar = latest && validRecordedBodyFat(latest.percent)
    && (!validRecordedBodyFat(profile.bodyFatPercent) || latest.timestamp > profile.updatedAt)
    ? latest.percent : profile.bodyFatPercent;
  const format = (value: number) => Number(value.toFixed(1)).toLocaleString(undefined, { maximumFractionDigits: 1 });
  if (validRecordedBodyFat(scalar)) return { source: 'recorded', label: 'Recorded', text: `${format(scalar)}%`, percent: scalar };
  const range = profile.bodyAppearance?.bodyFatEstimate;
  if (!range || range.source !== 'self_reported_reference' || !validRecordedBodyFat(range.minPercent)
    || (range.maxPercent !== null && (!validRecordedBodyFat(range.maxPercent) || range.maxPercent < range.minPercent))) return null;
  return { source: 'self_reported_reference', label: 'Self-reported reference',
    text: range.maxPercent === null ? `${format(range.minPercent)}%+` : `${format(range.minPercent)}–${format(range.maxPercent)}%` };
}

// ═══════════════════════════════════════
// CONSTANTS
// ═══════════════════════════════════════

const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  lightly_active: 1.375,
  moderately_active: 1.55,
  very_active: 1.725,
  extremely_active: 1.9,
};

export const ACTIVITY_LABELS: Record<ActivityLevel, { label: string; desc: string }> = {
  sedentary: { label: 'Sedentary', desc: 'Desk job, little to no exercise' },
  lightly_active: { label: 'Lightly Active', desc: '1-3 workouts per week' },
  moderately_active: { label: 'Moderately Active', desc: '3-5 workouts per week' },
  very_active: { label: 'Very Active', desc: '6-7 workouts per week' },
  extremely_active: { label: 'Extremely Active', desc: 'Athlete / physical job + daily training' },
};

export const GOAL_LABELS: Record<FitnessGoal, { label: string; desc: string }> = {
  fat_loss: { label: 'Fat Loss', desc: 'Lose body fat while preserving muscle' },
  maintenance: { label: 'Maintenance', desc: 'Maintain current weight and composition' },
  muscle_gain: { label: 'Muscle Gain', desc: 'Build lean muscle mass' },
  recomposition: { label: 'Body Recomposition', desc: 'Lose fat and gain muscle simultaneously' },
};

// ═══════════════════════════════════════
// CALCULATIONS
// ═══════════════════════════════════════

/**
 * Mifflin-St Jeor BMR equation.
 * Male:   10 × weight(kg) + 6.25 × height(cm) - 5 × age - 5 + 161 (wait, let me get this right)
 * Male:   10 × weight(kg) + 6.25 × height(cm) - 5 × age + 5
 * Female: 10 × weight(kg) + 6.25 × height(cm) - 5 × age - 161
 */
function calculateBMR(profile: FitnessProfile): number {
  const base = 10 * profile.weightKg + 6.25 * profile.heightCm - 5 * profile.age;
  if (profile.gender === 'male') return base + 5;
  if (profile.gender === 'female') return base - 161;
  return base - 78; // average for 'other'
}

/**
 * Calculate daily calorie and macro targets based on fitness profile.
 */
export function calculateMacroTargets(profile: FitnessProfile): MacroTargets {
  const bmr = calculateBMR(profile);
  const tdee = Math.round(bmr * ACTIVITY_MULTIPLIERS[profile.activityLevel]);

  // Calorie adjustment based on goal
  // Use ~20% deficit for fat loss (scales with body size) instead of flat 500
  let calories: number;
  switch (profile.goal) {
    case 'fat_loss':
      calories = Math.round(tdee * 0.80); // 20% deficit — scales with body size
      break;
    case 'muscle_gain':
      calories = Math.round(tdee * 1.12); // 12% surplus
      break;
    case 'recomposition':
      calories = Math.round(tdee * 0.90); // 10% deficit
      break;
    case 'maintenance':
    default:
      calories = tdee;
  }

  // ── Weight-based protein calculation ──
  // Protein is set by body weight (g/kg), not a flat % of calories.
  // This prevents overshooting for lighter people and undershooting for heavier.
  const weightKg = profile.weightKg;
  let proteinPerKg: number;
  switch (profile.goal) {
    case 'fat_loss':
      proteinPerKg = 2.0;  // preserve muscle during deficit
      break;
    case 'muscle_gain':
      proteinPerKg = 2.2;  // support muscle synthesis
      break;
    case 'recomposition':
      proteinPerKg = 2.0;  // high protein, moderate deficit
      break;
    case 'maintenance':
    default:
      proteinPerKg = 1.6;  // active adult maintenance
  }
  const proteinG = Math.round(weightKg * proteinPerKg);
  const proteinCal = proteinG * 4;

  // ── Fat: minimum healthy amount based on body weight ──
  // ~0.8-1.0 g/kg for hormonal health, especially important for 40+ adults
  const fatPerKg = profile.goal === 'fat_loss' ? 0.8 : 1.0;
  const fatG = Math.round(weightKg * fatPerKg);
  const fatCal = fatG * 9;

  // ── Carbs: fill remaining calories ──
  const carbCal = Math.max(0, calories - proteinCal - fatCal);
  const carbsG = Math.round(carbCal / 4);

  const custom = profile.customMacroTargets;
  if (custom && Number.isFinite(custom.calories) && custom.calories > 0 &&
      [custom.proteinG, custom.carbsG, custom.fatG].every(value => Number.isFinite(value) && value >= 0)) {
    return { ...custom, tdee, bmr };
  }
  return { calories, proteinG, carbsG, fatG, tdee, bmr };
}

// ═══════════════════════════════════════
// STORAGE
// ═══════════════════════════════════════

export async function getFitnessProfile(suppliedOwner?: string): Promise<FitnessProfile | null> {
  return readRecord<FitnessProfile>(suppliedOwner ?? await accountId(), 'profile', 'fitness');
}

/** Bounded history lookup for the profile UI, not part of every profile read. */
export async function getLatestRecordedBodyFat(owner: string): Promise<RecordedBodyFatReading | null> {
  await assertAccount(owner);
  const { data, error } = await supabase.from('account_records').select('value')
    .eq('user_id', owner).eq('kind', 'measurements')
    .not('value->>bodyFatPercent', 'is', null)
    .order('day', { ascending: false }).order('value->timestamp', { ascending: false }).limit(8);
  if (error) throw new Error(error.message);
  await assertAccount(owner);
  for (const row of data ?? []) {
    const entry = row.value as Partial<BodyStatsEntry>;
    if (validRecordedBodyFat(entry.bodyFatPercent)) return {
      percent: entry.bodyFatPercent,
      timestamp: typeof entry.timestamp === 'number' && Number.isFinite(entry.timestamp) ? entry.timestamp : 0,
    };
  }
  return null;
}

export interface BodyStatsEntry {
  date: string;
  weekOf?: string;
  weightKg: number;
  bodyFatPercent?: number;
  waistCm?: number;
  neckCm?: number;
  shouldersCm?: number;
  abdomenCm?: number;
  hipCm?: number;
  chestCm?: number;
  upperArmCm?: number;
  forearmCm?: number;
  thighCm?: number;
  calfCm?: number;
  timestamp: number;
}

export type TapeMeasurementField = 'shouldersCm' | 'chestCm' | 'upperArmCm' | 'abdomenCm' | 'waistCm' | 'hipCm' | 'thighCm' | 'calfCm';

/** Save one tape reading without overwriting the user's other measurements for that day. */
export async function saveTapeMeasurement(field: TapeMeasurementField, valueCm: number, suppliedOwner?: string): Promise<BodyStatsEntry> {
  if (!Number.isFinite(valueCm) || valueCm <= 0 || valueCm > 300) throw new Error('Enter a valid measurement before saving.');
  const owner = suppliedOwner ?? await accountId();
  await assertAccount(owner);
  const now = new Date();
  const date = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  const [profile, history] = await Promise.all([getFitnessProfile(owner), getBodyStatsHistory(owner)]);
  const previous = history.filter(entry => entry.date === date).sort((a, b) => b.timestamp - a.timestamp)[0];
  const entry: BodyStatsEntry = {
    date,
    weightKg: previous?.weightKg || profile?.weightKg || 0,
    [field]: Math.round(valueCm * 10) / 10,
    timestamp: now.getTime(),
  };
  await saveRecords(owner, [{ kind: 'measurements', id: `${date}-tape-${field}`, day: date, value: entry }]);
  return entry;
}

export type BodyCompositionField = 'weightKg' | 'bodyFatPercent';

/** Save a weight or body-fat reading while retaining other measurements entered that day. */
export async function saveBodyCompositionMeasurement(field: BodyCompositionField, value: number, suppliedOwner?: string): Promise<BodyStatsEntry> {
  const valid = field === 'weightKg' ? Number.isFinite(value) && value > 0 && value <= 500 : Number.isFinite(value) && value >= 2 && value <= 75;
  if (!valid) throw new Error(field === 'weightKg' ? 'Enter a valid body weight.' : 'Enter a body-fat percentage from 2% to 75%.');
  const owner = suppliedOwner ?? await accountId();
  await assertAccount(owner);
  const now = new Date();
  const date = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  const [profile, history] = await Promise.all([readRecord<FitnessProfile>(owner, 'profile', 'fitness'), getBodyStatsHistory(owner)]);
  const previous = history.filter(entry => entry.date === date).sort((a, b) => b.timestamp - a.timestamp)[0];
  const weightKg = field === 'weightKg' ? Math.round(value * 10) / 10 : previous?.weightKg || profile?.weightKg || 0;
  const entry: BodyStatsEntry = {
    ...(previous ?? {}), date, weightKg,
    ...(field === 'bodyFatPercent' ? { bodyFatPercent: Math.round(value * 10) / 10 } : {}),
    timestamp: now.getTime(),
  };
  await saveRecords(owner, [
    { kind: 'measurements', id: `${date}-composition-${field}`, day: date, value: entry },
    ...(field === 'bodyFatPercent' && profile ? [{ kind: 'profile', id: 'fitness',
      value: { ...profile, bodyFatPercent: entry.bodyFatPercent, updatedAt: now.getTime() } }] : []),
  ]);
  return entry;
}

export async function saveFitnessProfile(profile: FitnessProfile, suppliedOwner?: string): Promise<void> {
  const owner = suppliedOwner ?? await accountId();
  await assertAccount(owner);
  const now = new Date();
  const day = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  const { weightKg, bodyFatPercent, waistCm, neckCm, hipCm } = profile;
  const measurements: BodyStatsEntry = { date: day, weightKg, bodyFatPercent, waistCm, neckCm, hipCm, timestamp: now.getTime() };
  await saveRecords(owner, [
    { kind: 'profile', id: 'fitness', value: { ...profile, updatedAt: now.getTime() } },
    { kind: 'measurements', id: day, day, value: measurements },
  ]);
  import('./nutritionWidgetService').then(m => m.scheduleNutritionWidgetRefresh()).catch(() => {});
}

export async function getBodyStatsHistory(owner?: string): Promise<BodyStatsEntry[]> {
  return (await listRecords<BodyStatsEntry>(owner ?? await accountId(), 'measurements')).map(row => row.value);
}

export async function saveWeeklyBodyCheckIn(entry: BodyStatsEntry, owner?: string): Promise<void> {
  const account = owner ?? await accountId();
  const stamped = { ...entry, timestamp: Date.now() };
  await saveRecords(account, [{ kind: 'measurements', id: `${entry.date}-${entry.weekOf ?? entry.date}`, day: entry.date, value: stamped }]);
}

/**
 * Get cached macro targets from saved profile.
 * Returns null if no profile is saved.
 */
export async function getSavedMacroTargets(): Promise<MacroTargets | null> {
  const profile = await getFitnessProfile();
  if (!profile) return null;
  return calculateMacroTargets(profile);
}

// ═══════════════════════════════════════
// UNIT CONVERSION HELPERS
// ═══════════════════════════════════════

export function lbsToKg(lbs: number): number { return Math.round(lbs * 0.453592 * 10) / 10; }
export function kgToLbs(kg: number): number { return Math.round(kg * 2.20462 * 10) / 10; }
export function ftInToCm(ft: number, inches: number): number { return Math.round((ft * 30.48 + inches * 2.54) * 10) / 10; }
export function cmToFtIn(cm: number): { ft: number; inches: number } {
  const totalInches = cm / 2.54;
  const ft = Math.floor(totalInches / 12);
  const inches = Math.round(totalInches % 12);
  return { ft, inches };
}
