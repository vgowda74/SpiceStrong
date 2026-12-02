// Process-local routing state only. No credentials or remembered account are
// persisted. A cold start safely returns to the offer instead of purchasing.
type Intent = {
  draftId: string;
  plan: 'yearly' | 'monthly';
  action: 'purchase' | 'restore';
  authenticatedOwner?: string;
};
let pending: Intent | null = null;
export function beginOnboardingSignIn(intent: Omit<Intent, 'authenticatedOwner'>) { pending = { ...intent }; }
export function confirmOnboardingSignIn(owner: string) {
  if (pending) pending = { ...pending, authenticatedOwner: owner };
}
export function getOnboardingSignInIntent(): Readonly<Intent> | null { return pending; }
export function clearOnboardingSignInIntent() { pending = null; }
