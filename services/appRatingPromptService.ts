/** Native review requests after repeat use, with a cooldown and rolling yearly cap. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as StoreReview from 'expo-store-review';
import { AppState, Linking, Platform } from 'react-native';
import type { AnalyticsEventName, AnalyticsEventOptions } from './analyticsService';

const STATE_KEY = 'spicestrong_app_rating_prompt_state';
const DAY = 24 * 60 * 60 * 1000;
const COOLDOWN = 21 * DAY;
const YEAR = 365 * DAY;
const POSITIVE_EVENTS = new Set<AnalyticsEventName>([
  'cooking_completed', 'meal_saved', 'auto_meal_plan_generated', 'ai_recipe_generated', 'body_scan_completed',
]);
interface RatingPromptState {
  sessions: number;
  positiveEvents: number;
  sessionsAtLastPrompt: number;
  eventsAtLastPrompt: number;
  lastPromptAt?: number;
  requestDates: number[];
  reviewPageOpenedAt?: number;
}
let recordedSession = false;
let promptedThisSession = false;
let queue: Promise<void> = Promise.resolve();
function serialize(work: () => Promise<void>): Promise<void> {
  const result = queue.then(work);
  queue = result.catch(() => {});
  return result;
}
const nonNegative = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;
async function loadState(): Promise<RatingPromptState> {
  const stored = await AsyncStorage.getItem(STATE_KEY);
  let raw: Record<string, unknown> = {};
  try { const value = stored ? JSON.parse(stored) : {}; if (value && typeof value === 'object') raw = value; } catch {}
  return {
    sessions: nonNegative(raw.sessions), positiveEvents: nonNegative(raw.positiveEvents),
    sessionsAtLastPrompt: nonNegative(raw.sessionsAtLastPrompt), eventsAtLastPrompt: nonNegative(raw.eventsAtLastPrompt),
    lastPromptAt: nonNegative(raw.lastPromptAt) || undefined,
    // The legacy nativeReviewRequested flag recorded an attempt, not a submitted rating.
    // Do not use it to permanently suppress future requests.
    requestDates: Array.isArray(raw.requestDates) ? raw.requestDates.filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0) : [],
    reviewPageOpenedAt: nonNegative(raw.reviewPageOpenedAt) || undefined,
  };
}
const saveState = (state: RatingPromptState) => AsyncStorage.setItem(STATE_KEY, JSON.stringify(state));

export function recordRatingAppSession(): Promise<void> {
  return serialize(async () => {
    if (recordedSession) return;
    const state = await loadState();
    state.sessions += 1;
    await saveState(state);
    recordedSession = true;
  });
}
export function handleRatingPromptEvent(event: AnalyticsEventName): Promise<void> {
  return serialize(async () => {
    if (!POSITIVE_EVENTS.has(event)) return;
    const state = await loadState();
    state.positiveEvents += 1;
    await saveState(state);
  });
}

export function maybeShowRatingPrompt(
  _router: unknown,
  options: { force?: boolean; eventName?: AnalyticsEventName; eventOptions?: AnalyticsEventOptions } = {},
): Promise<void> {
  return serialize(async () => {
    const state = await loadState();
    if (options.eventName && POSITIVE_EVENTS.has(options.eventName)) {
      state.positiveEvents += 1;
      await saveState(state);
    }
    // An explicit Rate App action opens the store; it never screens by sentiment.
    if (options.force) {
      const url = Platform.OS === 'ios'
        ? 'https://apps.apple.com/app/id6760333811?action=write-review'
        : Platform.OS === 'android' ? 'https://play.google.com/store/apps/details?id=com.spicestrong.app&showAllReviews=true' : null;
      if (!url) return;
      await Linking.openURL(url);
      state.reviewPageOpenedAt = Date.now();
      await saveState(state);
      promptedThisSession = true;
      return;
    }
    const now = Date.now();
    const recentRequests = state.requestDates.filter(date => now - date < YEAR);
    const repeatUsage = state.sessions - state.sessionsAtLastPrompt >= 5
      || state.positiveEvents - state.eventsAtLastPrompt >= 3;
    if (promptedThisSession || state.reviewPageOpenedAt || !repeatUsage || recentRequests.length >= 3
      || (state.lastPromptAt && now - state.lastPromptAt < COOLDOWN) || AppState.currentState !== 'active') return;
    // TestFlight and devices with review requests disabled may report unavailable.
    if (!await StoreReview.isAvailableAsync() || !await StoreReview.hasAction()) return;
    await StoreReview.requestReview();
    promptedThisSession = true;
    state.requestDates = [...recentRequests, now];
    state.lastPromptAt = now;
    state.sessionsAtLastPrompt = state.sessions;
    state.eventsAtLastPrompt = state.positiveEvents;
    await saveState(state);
    // StoreKit intentionally provides no indication that a rating was submitted.
  });
}
export function resetRatingPromptState(): Promise<void> {
  return serialize(async () => {
    await AsyncStorage.removeItem(STATE_KEY);
    recordedSession = false;
    promptedThisSession = false;
  });
}
