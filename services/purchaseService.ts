/**
 * purchaseService.ts — SpiceStrong
 *
 * RevenueCat integration for IAP subscription management.
 * Handles: initialization, purchase flow, restore, subscription status.
 *
 * Prices and introductory offers are read from the active store products.
 *
 * Setup required:
 * 1. App Store Connect: create subscription product
 * 2. RevenueCat: create project, add Apple platform
 * 3. Set EXPO_PUBLIC_REVENUECAT_KEY in .env
 */

import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { supabase } from './supabase';
import type {
  CustomerInfo,
  PurchasesPackage,
} from 'react-native-purchases';

const revenueCatKeyName = Platform.OS === 'android'
  ? 'EXPO_PUBLIC_REVENUECAT_ANDROID_KEY'
  : 'EXPO_PUBLIC_REVENUECAT_IOS_KEY';
const RC_API_KEY =
  Platform.OS === 'android'
    ? (process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY ?? process.env.EXPO_PUBLIC_REVENUECAT_KEY ?? '')
    : (process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY ?? process.env.EXPO_PUBLIC_REVENUECAT_KEY ?? '');
const ENTITLEMENT_ID = 'premium'; // Must match RevenueCat entitlement identifier
let initialized = false;
let unavailableReason: string | null = null;
let initPromise: Promise<void> | null = null;

function isRunningInExpoGo(): boolean {
  return Constants.appOwnership === 'expo';
}

function getPurchasesModule() {
  const mod = require('react-native-purchases');
  return {
    Purchases: mod.default ?? mod,
    LOG_LEVEL: mod.LOG_LEVEL,
  };
}

/** Associate verified subscription lifecycle events with this Analytics installation.
 * RevenueCat's Firebase integration sends trial/payment events server-side; never
 * infer a paid conversion merely from an active entitlement (which may be a trial).
 * Missing Analytics or disabled collection must not prevent a store purchase.
 */
async function syncFirebasePurchaseAttribution(): Promise<void> {
  if (!initialized || isRunningInExpoGo()) return;
  try {
    const analytics = require('@react-native-firebase/analytics').default;
    const instanceId: string | null = await analytics().getAppInstanceId();
    if (!instanceId) return;
    const { Purchases } = getPurchasesModule();
    await Purchases.setFirebaseAppInstanceID(instanceId);
  } catch {
    if (__DEV__) console.warn('[SpiceStrong] Subscription analytics attribution unavailable');
  }
}

/**
 * Initialize RevenueCat. Call once on app startup.
 */
export async function initPurchases(): Promise<void> {
  if (initPromise) return initPromise;

  initPromise = initPurchasesInternal().finally(() => {
    initPromise = null;
  });

  return initPromise;
}

async function initPurchasesInternal(): Promise<void> {
  if (isRunningInExpoGo()) {
    unavailableReason = 'RevenueCat native purchases are disabled in Expo Go. Use a development build for IAP testing.';
    if (__DEV__) console.log(`[SpiceStrong] ${unavailableReason}`);
    return;
  }

  if (initialized || !RC_API_KEY) {
    if (!RC_API_KEY) unavailableReason = `${revenueCatKeyName} not set - IAP disabled`;
    if (!RC_API_KEY) console.warn(`[SpiceStrong] ${unavailableReason}`);
    return;
  }
  try {
    const { Purchases, LOG_LEVEL } = getPurchasesModule();
    if (__DEV__) Purchases.setLogLevel(LOG_LEVEL.DEBUG);
    const { data } = await supabase.auth.getSession();
    Purchases.configure({ apiKey: RC_API_KEY, ...(data.session?.user.id ? { appUserID: data.session.user.id } : {}) });
    initialized = true;
    void syncFirebasePurchaseAttribution();
    console.log('[SpiceStrong] RevenueCat initialized');
  } catch (e) {
    unavailableReason = e instanceof Error ? e.message : 'RevenueCat init failed';
    console.error('[SpiceStrong] RevenueCat init failed:', e);
  }
}

export interface ProSubscription {
  managementURL: string | null;
  productIdentifier?: string;
  store?: string;
  periodType?: string;
  expirationDate?: string | null;
  willRenew?: boolean;
}

/** null means verified free; undefined means the store status is unavailable. */
export async function getProSubscription(): Promise<ProSubscription | null | undefined> {
  if (isRunningInExpoGo()) return undefined;
  if (!initialized) await initPurchases();
  if (!initialized) return undefined;
  try {
    const { Purchases } = getPurchasesModule();
    const info: CustomerInfo = await Purchases.getCustomerInfo();
    const entitlement = info.entitlements.active[ENTITLEMENT_ID];
    if (!entitlement) return null;

    let managementURL = info.managementURL;
    if (!managementURL) {
      if (entitlement.store === 'APP_STORE' || entitlement.store === 'MAC_APP_STORE') {
        managementURL = 'https://apps.apple.com/account/subscriptions';
      } else if (entitlement.store === 'PLAY_STORE') {
        managementURL = 'https://play.google.com/store/account/subscriptions';
      }
    }
    return { managementURL, productIdentifier: entitlement.productIdentifier,
      store: entitlement.store, periodType: entitlement.periodType,
      expirationDate: entitlement.expirationDate, willRenew: entitlement.willRenew };
  } catch (e) {
    console.error('[SpiceStrong] Subscription check failed:', e);
    return undefined;
  }
}

export async function checkSubscription(): Promise<boolean> {
  return Boolean(await getProSubscription());
}

/** Native Apple management sheet; billing decisions stay with the customer. */
export async function presentAppleSubscriptionManagement(): Promise<void> {
  if (Platform.OS !== 'ios' || isRunningInExpoGo()) throw new Error('Apple subscription management requires the installed iOS app.');
  await identifySignedInPurchaser();
  const { Purchases } = getPurchasesModule();
  await Purchases.showManageSubscriptions();
}

/**
 * Get available packages (offerings) for display in the paywall.
 */
export async function getOfferings(): Promise<PurchasesPackage | null> {
  if (isRunningInExpoGo()) return null;
  if (!initialized) await initPurchases();
  if (!initialized) return null;
  try {
    const { Purchases } = getPurchasesModule();
    const offerings = await Purchases.getOfferings();
    const current = offerings.current;
    if (!current || !current.availablePackages.length) {
      console.warn('[SpiceStrong] No offerings available');
      return null;
    }
    const annual = current.annual ?? current.availablePackages[0];
    return annual;
  } catch (e) {
    console.error('[SpiceStrong] Get offerings failed:', e);
    return null;
  }
}

/**
 * Get all available packages (annual + monthly).
 */
export async function getAllOfferings(): Promise<{ annual: PurchasesPackage | null; monthly: PurchasesPackage | null }> {
  if (isRunningInExpoGo()) return { annual: null, monthly: null };
  if (!initialized) await initPurchases();
  if (!initialized) return { annual: null, monthly: null };
  try {
    const { Purchases } = getPurchasesModule();
    const offerings = await Purchases.getOfferings();
    const current = offerings.current;
    if (!current) return { annual: null, monthly: null };
    return {
      annual: current.annual ?? null,
      monthly: current.monthly ?? null,
    };
  } catch (e) {
    console.error('[SpiceStrong] Get all offerings failed:', e);
    return { annual: null, monthly: null };
  }
}

export type PaywallPricing = {
  annual: PurchasesPackage | null;
  monthly: PurchasesPackage | null;
  annualTrialDays: number;
};

/** Only advertise the annual trial when the store confirms the offer and eligibility. */
export async function getPaywallPricing(): Promise<PaywallPricing> {
  const offerings = await getAllOfferings();
  const annual = offerings.annual?.product;
  let annualTrialDays = 0;
  if (annual && Platform.OS === 'ios' && annual.introPrice?.price === 0) {
    const { Purchases } = getPurchasesModule();
    const eligibility = await Purchases.checkTrialOrIntroductoryPriceEligibility([annual.identifier]);
    const intro = annual.introPrice;
    const days = intro.periodUnit === 'DAY' ? intro.periodNumberOfUnits
      : intro.periodUnit === 'WEEK' ? intro.periodNumberOfUnits * 7 : 0;
    if (eligibility[annual.identifier]?.status === Purchases.INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_ELIGIBLE
      && intro.cycles === 1 && days === 7) annualTrialDays = days;
  } else if (annual && Platform.OS === 'android') {
    const phase = annual.defaultOption?.freePhase;
    if (phase && phase.billingCycleCount === 1 && ['P7D', 'P1W'].includes(phase.billingPeriod.iso8601)) annualTrialDays = 7;
  }
  return { ...offerings, annualTrialDays };
}

/**
 * Purchase the premium subscription.
 * @param plan - 'yearly' or 'monthly'
 * Returns true if purchase succeeded.
 */
export async function purchasePremium(plan: 'yearly' | 'monthly' = 'yearly'): Promise<{ success: boolean; error?: string }> {
  if (isRunningInExpoGo()) return { success: false, error: unavailableReason ?? 'Store not available in Expo Go' };
  if (!initialized) await initPurchases();
  if (!initialized) return { success: false, error: unavailableReason ?? `Store not available on ${Platform.OS}` };
  try {
    const { annual, monthly } = await getAllOfferings();
    const pkg = plan === 'monthly' ? monthly : annual;
    if (!pkg) return { success: false, error: 'No subscription package available' };

    const { Purchases } = getPurchasesModule();
    // The webhook uses this stable ID to attach the claim and later renewals.
    const { data, error } = await supabase.auth.getSession();
    if (error) return { success: false, error: 'Unable to verify your account. Please try again.' };
    const userId = data.session?.user.id;
    if (userId) {
      if (await Purchases.getAppUserID() !== userId) await Purchases.logIn(userId);
    } else if (!await Purchases.isAnonymous()) {
      await Purchases.logOut();
    }
    // Apply the identifier after switching to the purchasing account.
    await syncFirebasePurchaseAttribution();
    // An existing member should activate their plan, not buy a second one.
    // Plan changes use the subscription-management flow instead.
    const existing: CustomerInfo = await Purchases.getCustomerInfo();
    if (existing.entitlements.active[ENTITLEMENT_ID]) return { success: true };
    let selectedOffer: string | null = null;
    if (Platform.OS === 'android' && plan === 'monthly' && userId) {
      const promotion = await supabase.functions.invoke('partner-portal', { body: { action: 'checkout_offer' } });
      if (promotion.error) return { success: false, error: 'Could not verify your saved promotion. Please try again before purchasing.' };
      selectedOffer = promotion.data?.offer_id ?? null;
    }
    const option = selectedOffer ? pkg.product.subscriptionOptions?.find(item => item.id === `monthly:${selectedOffer}` && item.productId === 'premium_monthly' && item.storeProductId === 'premium_monthly:monthly' && !item.isBasePlan) : null;
    if (selectedOffer && !option) return { success: false, error: 'Your promotion is not available in this store session. Please reopen the app and try again. No purchase was made.' };
    const { customerInfo } = option ? await Purchases.purchaseSubscriptionOption(option) : await Purchases.purchasePackage(pkg);
    const isPremium = customerInfo.entitlements.active[ENTITLEMENT_ID] !== undefined;

    if (isPremium) {
      console.log('[SpiceStrong] Purchase successful — premium activated');
      return { success: true };
    }
    return { success: false, error: 'Purchase completed but entitlement not found' };
  } catch (e: any) {
    if (e.userCancelled) {
      return { success: false, error: 'cancelled' };
    }
    console.error('[SpiceStrong] Purchase failed:', e);
    return { success: false, error: e.message || 'Purchase failed' };
  }
}

/** Discounts remain store-controlled, separately from referral attribution. */
export async function identifySignedInPurchaser(): Promise<void> {
  if (isRunningInExpoGo()) throw new Error('Referral offers require the installed SpiceStrong app.');
  if (!initialized) await initPurchases();
  if (!initialized) throw new Error('The subscription store is unavailable. Please try again.');
  const { Purchases } = getPurchasesModule();
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) throw new Error('Sign in before applying or redeeming an offer.');
  if (await Purchases.getAppUserID() !== data.session.user.id) await Purchases.logIn(data.session.user.id);
  await syncFirebasePurchaseAttribution();
}

export async function redeemStoreOffer(): Promise<void> {
  if (Platform.OS !== 'ios' || isRunningInExpoGo()) throw new Error('Offer redemption requires the iOS app.');
  await identifySignedInPurchaser();
  const { Purchases } = getPurchasesModule();
  await Purchases.presentCodeRedemptionSheet();
}

/**
 * Restore previous purchases (e.g., after reinstall or new device).
 */
export async function restorePurchases(): Promise<{ success: boolean; isPremium: boolean }> {
  if (isRunningInExpoGo()) return { success: false, isPremium: false };
  if (!initialized) await initPurchases();
  if (!initialized) return { success: false, isPremium: false };
  try {
    await identifySignedInPurchaser();
    const { Purchases } = getPurchasesModule();
    const info: CustomerInfo = await Purchases.restorePurchases();
    const isPremium = info.entitlements.active[ENTITLEMENT_ID] !== undefined;
    console.log(`[SpiceStrong] Restore: ${isPremium ? 'PREMIUM found' : 'no premium'}`);
    return { success: true, isPremium };
  } catch (e) {
    console.error('[SpiceStrong] Restore failed:', e);
    return { success: false, isPremium: false };
  }
}

