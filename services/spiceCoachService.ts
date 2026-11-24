import { assertAccount, listRecords, saveRecords } from './accountData';
import { calculateMacroTargets, getFitnessProfile, getBodyStatsHistory } from './fitnessProfileService';
import { getMealsForRange, trackerDateKey } from './mealPlanService';
import { getWorkoutHistory } from './workoutPlannerService';
import { localDay } from '@/src/workouts/domain';
import { getTrackerSupplementLog, getTrackerSupplements } from './trackerSupplementService';
import { invokeAnthropicMessages } from './anthropicService';
import type { MealPlanEntry } from './mealPlanService';
import type { WorkoutSession } from '@/src/workouts/types';
import { getDailyActivityAllowance, type DailyActivityAllowance } from './activityCalorieAllowanceService';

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

const COACH_MACROS = ['calories', 'proteinG', 'carbsG', 'fatG'] as const;
type CoachMacroTotals = Record<typeof COACH_MACROS[number], number>;
type CoachNutritionDay = {
  date: string;
  consumedMeals: number;
  loggedTotals: CoachMacroTotals;
  missingMacroMeals: CoachMacroTotals;
};

export type SpiceCoachSnapshot = {
  asOf: string;
  profile: Record<string, unknown> | null;
  bodyMeasurements: Record<string, unknown>[];
  meals: Record<string, unknown>[];
  dailyNutrition: {
    baseTargetCalories: number | null;
    activityAllowanceCalories: number;
    activityAllowanceStatus: DailyActivityAllowance['status'];
    targetCalories: number | null;
    targetProteinG: number | null;
    targetCarbsG: number | null;
    targetFatG: number | null;
    consumedCalories: number;
    consumedProteinG: number;
    consumedCarbsG: number;
    consumedFatG: number;
    consumedMeals: number;
    missingMacroMeals: CoachMacroTotals;
    remainingCalories: number | null;
    remainingProteinG: number | null;
    remainingCarbsG: number | null;
    remainingFatG: number | null;
  };
  dailyNutritionHistory: CoachNutritionDay[];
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
    if (!nutrition || typeof nutrition !== 'object' || Array.isArray(nutrition)) return null;
    return Object.fromEntries(['calories', 'proteinG', 'carbsG', 'fatG', 'fiberG', 'sugarG', 'sodiumMg']
      .filter(key => {
        const value = nutrition[key];
        return (typeof value === 'number' || (typeof value === 'string' && value.trim() !== ''))
          && Number.isFinite(Number(value)) && Number(value) >= 0;
      })
      .map(key => [key, Number(nutrition[key])]));
  } catch { return null; }
}

function nutritionHistory(meals: { date: string; status: string; nutrition: Record<string, number> | null }[], today: string): CoachNutritionDay[] {
  // Top-level snapshot macros already reflect logged portions. Do not multiply
  // them by servingCount, which can describe the amount prepared instead.
  return Array.from({ length: 30 }, (_, index) => {
    const date = new Date(`${today}T12:00:00`);
    date.setDate(date.getDate() - 29 + index);
    const day = trackerDateKey(date);
    const consumed = meals.filter(meal => meal.date === day && meal.status === 'consumed');
    const loggedTotals: CoachMacroTotals = { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 };
    const missingMacroMeals: CoachMacroTotals = { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 };
    for (const meal of consumed) {
      for (const key of COACH_MACROS) {
        const value = meal.nutrition?.[key];
        if (value === undefined) missingMacroMeals[key] += 1;
        else loggedTotals[key] += value;
      }
    }
    for (const key of COACH_MACROS) loggedTotals[key] = Math.round(loggedTotals[key] * 10) / 10;
    return { date: day, consumedMeals: consumed.length, loggedTotals, missingMacroMeals };
  });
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
  const [profile, measurements, meals, workoutHistory, supplementList, supplementLog, activityAllowance] = await Promise.all([
    getFitnessProfile(),
    getBodyStatsHistory(owner),
    getMealsForRange(dateOffset(-29), today, { includePhotos: false }),
    getWorkoutHistory(owner, { from: dateMonthsAgo(6), through: today }),
    getTrackerSupplements(owner),
    getTrackerSupplementLog(today, owner),
    getDailyActivityAllowance(today, owner).catch(() => null),
  ]);
  await assertAccount(owner);
  if (today !== trackerDateKey(new Date())) return getSpiceCoachSnapshot(owner);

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
  const baseDailyTargets = profile ? calculateMacroTargets(profile) : null;
  const activityAllowanceCalories = baseDailyTargets && activityAllowance?.day === today && activityAllowance.enabled && activityAllowance.status === 'ready'
    && Number.isFinite(activityAllowance.extraCalories) ? Math.max(0, activityAllowance.extraCalories) : 0;
  const dailyTargets = baseDailyTargets ? { ...baseDailyTargets, calories: baseDailyTargets.calories + activityAllowanceCalories } : null;
  const dailyNutritionHistory = nutritionHistory(cleanMeals, today);
  const consumedToday = dailyNutritionHistory[dailyNutritionHistory.length - 1];
  const consumedTotals = consumedToday.loggedTotals;
  const remaining = (key: typeof COACH_MACROS[number]) => dailyTargets && !consumedToday.missingMacroMeals[key]
    ? Math.round((dailyTargets[key] - consumedTotals[key]) * 10) / 10 : null;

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
      baseTargetCalories: baseDailyTargets?.calories ?? null,
      activityAllowanceCalories,
      activityAllowanceStatus: activityAllowance?.status ?? 'unavailable',
      targetCalories: dailyTargets?.calories ?? null,
      targetProteinG: dailyTargets?.proteinG ?? null,
      targetCarbsG: dailyTargets?.carbsG ?? null,
      targetFatG: dailyTargets?.fatG ?? null,
      consumedCalories: Math.round(consumedTotals.calories),
      consumedProteinG: Math.round(consumedTotals.proteinG),
      consumedCarbsG: consumedTotals.carbsG,
      consumedFatG: consumedTotals.fatG,
      consumedMeals: consumedToday.consumedMeals,
      missingMacroMeals: consumedToday.missingMacroMeals,
      remainingCalories: remaining('calories'),
      remainingProteinG: remaining('proteinG'),
      remainingCarbsG: remaining('carbsG'),
      remainingFatG: remaining('fatG'),
    },
    dailyNutritionHistory,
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

export async function replyFromSpiceCoach(
  snapshot: SpiceCoachSnapshot,
  messages: SpiceCoachMessage[],
  context: { owner: string; isCurrent: () => boolean },
) {
  const request = {
    model: 'claude-haiku-5-5',
    thinking: { type: 'adaptive' as const },
    output_config: { effort: 'low' as const },
    system: `You are SpiceStrong's personal fitness and nutrition coach. Answer questions about this person's own SpiceStrong records using only the data snapshot below. If a value is absent, say it is not recorded or unavailable; never fill in a guess. For today's remaining calories, protein, carbs or fat, use the corresponding dailyNutrition.remaining value, computed from the saved current targets and consumed meal logs. A null target means it is unavailable; suggest reviewing Fitness Profile. A null remaining value with a recorded target means some consumed meals lack that macro; explain that a complete remaining amount is unavailable. Negative remaining values mean the target has been exceeded by that amount. When suggesting food to fill remaining calories or protein, tailor suggestions to those remaining amounts and clearly label nutrition values as estimates unless they are logged facts.

The current day's targetCalories already includes activityAllowanceCalories when the user has enabled an activity allowance and usable daily active-calorie data supports it. baseTargetCalories is the profile's calorie goal before that allowance. Never add the allowance again, and never change protein, carbohydrate or fat targets because of it. A disabled or unavailable allowance is not evidence that the person had zero activity. Do not infer additional calorie credits from individual workouts or from step counts.

For daily or multi-day macro questions, use dailyNutritionHistory's precomputed loggedTotals and consumedMeals. These include consumed meals only and already account for logged portions; never multiply them by servings again. missingMacroMeals counts consumed meals with an unavailable value for that macro; their totals are partial. A day with consumedMeals of zero is an unlogged day, not evidence of zero food intake. State the date range, number of logged days and any missing values when summarizing a period. Base averages on logged days with that macro fully recorded, explain the denominator, and do not treat missing days as zero. Today's logs may still be incomplete. Compare historical fat/protein/carbs with the CURRENT dailyNutrition target and label it as current; historical target changes are not recorded. For historical calorie-goal comparisons use the current baseTargetCalories, labelled as the current profile goal, and never apply today's activity allowance to past days. State the date when reporting a measurement or log. Distinguish logged facts from estimates and planned meals from consumed meals. Give a direct answer with concise, supportive explanations; keep it under 400 words unless the user asks for detail. You may discuss general fitness and nutrition habits, but do not diagnose conditions, prescribe or change medication, or present estimates as medical advice. Do not claim you can see data outside SpiceStrong. If a question requires older information than the snapshot contains, say the available history does not cover it yet.

Current personal data snapshot (JSON):
${JSON.stringify(snapshot)}`,
    messages: messages.slice(-12).map(message => ({ role: message.role, content: message.text })),
  };
  // Haiku 5.5 thinks by default, and thinking shares max_tokens with the answer.
  // Retry an empty/truncated generation once with more room, not a new chat turn.
  let needsAnswerPrompt = false;
  for (const max_tokens of [4096, 8192]) {
    await assertAccount(context.owner);
    if (!context.isCurrent()) throw new Error('This question is no longer active.');
    const response = await invokeAnthropicMessages<{
      content?: { type: string; text?: string }[];
      stop_reason?: string | null;
    }>({
      ...request,
      max_tokens,
      messages: needsAnswerPrompt ? [...request.messages, {
        role: 'user',
        content: 'Please provide the answer to my latest question using the supplied records. If information is missing, explain what is unavailable.',
      }] : request.messages,
    });
    const answer = (Array.isArray(response?.content) ? response.content : [])
      .filter(block => block?.type === 'text' && typeof block.text === 'string')
      .map(block => block.text)
      .join('\n')
      .trim();
    if (response?.stop_reason === 'refusal') {
      if (answer) return answer;
      throw new Error('The coach could not answer that request. Try asking in a different way.');
    }
    if (response?.stop_reason === 'model_context_window_exceeded') {
      throw new Error('This conversation is too long for the coach. Start a new conversation and try again.');
    }
    if (answer && response?.stop_reason !== 'max_tokens') return answer;
    needsAnswerPrompt = !answer && response?.stop_reason !== 'max_tokens';
  }
  throw new Error('The coach could not finish an answer. Tap Retry to try your question again.');
}
