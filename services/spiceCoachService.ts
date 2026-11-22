import { assertAccount, listRecords, saveRecords } from './accountData';
import { calculateMacroTargets, getFitnessProfile, getBodyStatsHistory } from './fitnessProfileService';
import { getMealsForRange, trackerDateKey } from './mealPlanService';
import { getWorkoutHistory } from './workoutPlannerService';
import { localDay } from '@/src/workouts/domain';
import { getTrackerSupplementLog, getTrackerSupplements } from './trackerSupplementService';
import { invokeAnthropicMessages } from './anthropicService';
import type { MealPlanEntry } from './mealPlanService';
import type { WorkoutSession } from '@/src/workouts/types';

export type SpiceCoachMessage = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: number;
};

export type SpiceCoachConversation = {
  id: string;
  title: string;
  updatedAt: number;
  messages: SpiceCoachMessage[];
};

export type SpiceCoachSnapshot = {
  asOf: string;
  profile: Record<string, unknown> | null;
  bodyMeasurements: Record<string, unknown>[];
  meals: Record<string, unknown>[];
  dailyNutrition: {
    targetCalories: number | null;
    targetProteinG: number | null;
    consumedCalories: number;
    consumedProteinG: number;
    remainingCalories: number | null;
    remainingProteinG: number | null;
  };
  workouts: Record<string, unknown>[];
  supplements: { name: string; dose?: string; takenToday: boolean }[];
};

function dateOffset(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return trackerDateKey(date);
}

function dateMonthsAgo(months: number) {
  const date = new Date();
  date.setMonth(date.getMonth() - months);
  return trackerDateKey(date);
}

function mealNutrition(entry: MealPlanEntry) {
  if (!entry.nutritionSnapshot) return null;
  try {
    const nutrition = JSON.parse(entry.nutritionSnapshot);
    return Object.fromEntries(['calories', 'proteinG', 'carbsG', 'fatG', 'fiberG', 'sugarG', 'sodiumMg']
      .filter(key => Number.isFinite(Number(nutrition[key])))
      .map(key => [key, Number(nutrition[key])]));
  } catch { return null; }
}

function summarizeWorkout(session: WorkoutSession) {
  return {
    date: localDay(session.finishedAt ?? session.startedAt),
    name: session.plan.name,
    status: session.status,
    exercises: session.plan.exercises.map(exercise => ({
      name: exercise.name,
      sets: session.results.filter(set => set.exerciseId === exercise.id).map(set => ({
        setNumber: exercise.sets.findIndex(planned => planned.id === set.setId) + 1,
        reps: set.reps,
        weight: set.weight,
        unit: set.weight === null ? null : set.unit,
        seconds: set.seconds,
      })),
    })),
  };
}

export async function getSpiceCoachSnapshot(owner: string): Promise<SpiceCoachSnapshot> {
  await assertAccount(owner);
  const today = trackerDateKey(new Date());
  const [profile, measurements, meals, workoutHistory, supplementList, supplementLog] = await Promise.all([
    getFitnessProfile(),
    getBodyStatsHistory(owner),
    getMealsForRange(dateOffset(-29), today, { includePhotos: false }),
    getWorkoutHistory(owner, { from: dateMonthsAgo(6), through: today }),
    getTrackerSupplements(owner),
    getTrackerSupplementLog(today, owner),
  ]);
  await assertAccount(owner);

  const latestMeasurements = [...measurements].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20);
  const cleanMeals = meals.map(entry => ({
    date: entry.date,
    meal: entry.recipeName,
    slot: entry.slot,
    status: entry.consumptionStatus ?? 'planned',
    loggedServings: entry.loggedServings ?? entry.servingCount ?? null,
    nutrition: mealNutrition(entry),
  }));
  const cleanProfile = profile ? {
    goal: profile.goal,
    age: profile.age,
    heightCm: profile.heightCm,
    weightKg: profile.weightKg,
    targetWeightKg: profile.targetWeightKg ?? null,
    bodyFatPercent: profile.bodyFatPercent ?? null,
    updatedAt: profile.updatedAt,
  } : null;
  const dailyTargets = profile ? calculateMacroTargets(profile) : null;
  const consumedToday = meals.filter(entry => entry.date === today && (entry.consumptionStatus ?? 'planned') === 'consumed');
  const consumedTotals = consumedToday.reduce((totals, entry) => {
    const nutrition = mealNutrition(entry);
    return {
      calories: totals.calories + (nutrition?.calories ?? 0),
      proteinG: totals.proteinG + (nutrition?.proteinG ?? 0),
    };
  }, { calories: 0, proteinG: 0 });

  return {
    asOf: today,
    profile: cleanProfile,
    bodyMeasurements: latestMeasurements.map(entry => ({
      date: entry.date,
      weightKg: entry.weightKg,
      bodyFatPercent: entry.bodyFatPercent ?? null,
      waistCm: entry.waistCm ?? null,
      chestCm: entry.chestCm ?? null,
      hipCm: entry.hipCm ?? null,
      upperArmCm: entry.upperArmCm ?? null,
      forearmCm: entry.forearmCm ?? null,
      thighCm: entry.thighCm ?? null,
      calfCm: entry.calfCm ?? null,
    })),
    meals: cleanMeals,
    dailyNutrition: {
      targetCalories: dailyTargets?.calories ?? null,
      targetProteinG: dailyTargets?.proteinG ?? null,
      consumedCalories: Math.round(consumedTotals.calories),
      consumedProteinG: Math.round(consumedTotals.proteinG),
      remainingCalories: dailyTargets ? Math.round(dailyTargets.calories - consumedTotals.calories) : null,
      remainingProteinG: dailyTargets ? Math.round(dailyTargets.proteinG - consumedTotals.proteinG) : null,
    },
    workouts: workoutHistory.map(summarizeWorkout),
    supplements: supplementList.map(item => ({
      name: item.name,
      dose: item.dose,
      takenToday: supplementLog.checkedIds.includes(item.id),
    })),
  };
}

const conversationWrites = new Map<string, Promise<void>>();

export async function getSpiceCoachConversations(owner: string): Promise<SpiceCoachConversation[]> {
  // A reopened screen must not read an older chat while its reply is still saving.
  const pending = [...conversationWrites.entries()]
    .filter(([key]) => key.startsWith(`${owner}:`))
    .map(([, write]) => write);
  await Promise.allSettled(pending);
  await assertAccount(owner);
  const rows = await listRecords<SpiceCoachConversation>(owner, 'spice_coach_conversation');
  return rows.map(row => row.value).filter(item => item && Array.isArray(item.messages))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveSpiceCoachConversation(owner: string, conversation: SpiceCoachConversation) {
  const key = `${owner}:${conversation.id}`;
  // Preserve write order if a screen is reopened while its previous save finishes.
  const previous = conversationWrites.get(key) ?? Promise.resolve();
  const write = previous.catch(() => {}).then(async () => {
    await saveRecords(owner, [{ kind: 'spice_coach_conversation', id: conversation.id, value: conversation }]);
    await assertAccount(owner);
  });
  conversationWrites.set(key, write);
  try { await write; }
  finally { if (conversationWrites.get(key) === write) conversationWrites.delete(key); }
}

export async function replyFromSpiceCoach(snapshot: SpiceCoachSnapshot, messages: SpiceCoachMessage[]) {
  const response = await invokeAnthropicMessages<{
    content?: { type: string; text?: string }[];
    stop_reason?: string | null;
  }>({
    model: 'claude-haiku-5-5',
    max_tokens: 1200,
    system: `You are SpiceStrong's personal fitness and nutrition coach. Answer questions about this person's own SpiceStrong records using only the data snapshot below. If a value is absent, say it is not recorded or unavailable; never fill in a guess. For questions about today's remaining calories or protein, use dailyNutrition.remainingCalories and dailyNutrition.remainingProteinG; these values are computed from the saved daily targets and consumed meal logs. If either target is null, say the target is not available and suggest reviewing Fitness Profile. If a remaining value is negative, explain that the target has already been exceeded by that amount. When suggesting food to fill remaining calories or protein, tailor suggestions to those remaining amounts and clearly label nutrition values as estimates unless they are logged facts. State the date when reporting a measurement or log. Distinguish logged facts from estimates and planned meals from consumed meals. Give concise, supportive explanations. You may discuss general fitness and nutrition habits, but do not diagnose conditions, prescribe or change medication, or present estimates as medical advice. Do not claim you can see data outside SpiceStrong. If a question requires older information than the snapshot contains, say the available history does not cover it yet.

Current personal data snapshot (JSON):
${JSON.stringify(snapshot)}`,
    messages: messages.slice(-12).map(message => ({ role: message.role, content: message.text })),
  });
  const answer = (Array.isArray(response?.content) ? response.content : [])
    .filter(block => block.type === 'text')
    .map(block => block.text ?? '')
    .join('\n')
    .trim();
  if (!answer) {
    throw new Error(response?.stop_reason === 'refusal'
      ? 'The coach could not answer that request. Try asking in a different way.'
      : 'The AI service returned an empty reply. Please try again.');
  }
  return answer;
}
