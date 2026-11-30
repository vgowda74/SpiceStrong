import { Image, type ImageRef } from 'expo-image';

/** Card-sized photo derivatives; originals are retained for future design work. */
export const ONBOARDING_ART = {
  male: require('@/assets/images/onboarding/visual/person-male.jpg'),
  female: require('@/assets/images/onboarding/visual/person-female.jpg'),
  sitting: require('@/assets/images/onboarding/visual/activity-sitting.jpg'),
  walking: require('@/assets/images/onboarding/visual/activity-walking.jpg'),
  moving: require('@/assets/images/onboarding/visual/activity-moving.jpg'),
  working: require('@/assets/images/onboarding/visual/activity-work.jpg'),
  maintenance: require('@/assets/images/onboarding/visual/goal-maintenance.jpg'),
  recomposition: require('@/assets/images/onboarding/visual/goal-recomposition.jpg'),
  strength: require('@/assets/images/onboarding/visual/goal-muscle-gain.jpg'),
  running: require('@/assets/images/onboarding/visual/goal-fat-loss.jpg'),
};
// Retain native decoded images, not only downloaded files. A newly mounted Image
// can display the same ImageRef directly without another asynchronous source load.
const decoded = new Map<number, ImageRef>();
const pending = new Map<number, Promise<void>>();
export function onboardingImageSource(source: number): number | ImageRef {
  return decoded.get(source) ?? source;
}
export async function prepareOnboardingArtwork(sources: readonly number[] = Object.values(ONBOARDING_ART)): Promise<void> {
  await Promise.all([...new Set(sources)].map(source => {
    if (decoded.has(source)) return Promise.resolve();
    const existing = pending.get(source);
    if (existing) return existing;
    const request = Image.loadAsync(source, { maxWidth: 640, maxHeight: 960 }).then(image => {
      decoded.set(source, image);
    }).catch(() => {
      throw new Error('Could not prepare the next screen’s images. Please try again.');
    }).finally(() => pending.delete(source));
    pending.set(source, request);
    return request;
  }));
}
/** Warm future screens in the background; navigation awaits readiness separately. */
export function prefetchOnboardingArtwork(sources?: readonly number[]): void {
  void prepareOnboardingArtwork(sources).catch(() => {});
}
