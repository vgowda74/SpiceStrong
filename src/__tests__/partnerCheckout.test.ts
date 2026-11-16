jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('expo-constants', () => ({ __esModule: true, default: { appOwnership: 'standalone' } }));
jest.mock('../../services/supabase', () => ({ supabase: { auth: { getSession: jest.fn() }, functions: { invoke: jest.fn() } } }));
jest.mock('react-native-purchases', () => ({ __esModule: true, default: {
  configure: jest.fn(), getOfferings: jest.fn(), getAppUserID: jest.fn(), logIn: jest.fn(), logOut: jest.fn(), isAnonymous: jest.fn(),
  purchasePackage: jest.fn(), purchaseSubscriptionOption: jest.fn(), presentCodeRedemptionSheet: jest.fn(),
} }));

const info = { entitlements: { active: { premium: {} } } };
const free = { id: 'monthly:partner-first-month-free', productId: 'premium_monthly', storeProductId: 'premium_monthly:monthly', isBasePlan: false };
const half = { ...free, id: 'monthly:partner-first-month-half' };
const monthly = { identifier: '$rc_monthly', product: { subscriptionOptions: [free, half] } };
const annual = { identifier: '$rc_annual', product: { subscriptionOptions: [] } };
let purchases: any, supabase: any;
beforeEach(() => {
  jest.resetModules();
  (globalThis as any).__DEV__ = false;
  process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY = 'goog_test_public';
  process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY = 'appl_test_public';
  purchases = require('react-native-purchases').default;
  supabase = require('../../services/supabase').supabase;
  supabase.auth.getSession.mockResolvedValue({ data: { session: { user: { id: 'customer' } } }, error: null });
  supabase.functions.invoke.mockResolvedValue({ data: { offer_id: null }, error: null });
  purchases.getOfferings.mockResolvedValue({ current: { monthly, annual } });
  purchases.getAppUserID.mockResolvedValue('customer');
  purchases.isAnonymous.mockResolvedValue(false);
  purchases.purchasePackage.mockResolvedValue({ customerInfo: info });
  purchases.purchaseSubscriptionOption.mockResolvedValue({ customerInfo: info });
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

test.each(['partner-first-month-free', 'partner-first-month-half'])('purchases the exact saved Google offer %s instead of regular pricing', async offer => {
  supabase.functions.invoke.mockResolvedValue({ data: { offer_id: offer }, error: null });
  const { purchasePremium } = require('../../services/purchaseService');
  expect(await purchasePremium('monthly')).toEqual({ success: true });
  expect(purchases.purchaseSubscriptionOption).toHaveBeenCalledWith(offer.endsWith('free') ? free : half);
  expect(purchases.purchasePackage).not.toHaveBeenCalled();
  expect(supabase.functions.invoke).toHaveBeenCalledWith('partner-portal', { body: { action: 'checkout_offer' } });
});
test('an unavailable saved offer never charges the regular subscription price', async () => {
  supabase.functions.invoke.mockResolvedValue({ data: { offer_id: 'missing-offer' }, error: null });
  expect((await require('../../services/purchaseService').purchasePremium('monthly')).success).toBe(false);
  expect(purchases.purchasePackage).not.toHaveBeenCalled();
  expect(purchases.purchaseSubscriptionOption).not.toHaveBeenCalled();
});
test('a matching offer on the wrong product is rejected', async () => {
  purchases.getOfferings.mockResolvedValue({ current: { monthly: { product: { subscriptionOptions: [{ ...free, productId: 'premium_yearly' }] } }, annual } });
  supabase.functions.invoke.mockResolvedValue({ data: { offer_id: 'partner-first-month-free' }, error: null });
  expect((await require('../../services/purchaseService').purchasePremium('monthly')).success).toBe(false);
  expect(purchases.purchaseSubscriptionOption).not.toHaveBeenCalled();
  expect(purchases.purchasePackage).not.toHaveBeenCalled();
});
test('promotion verification failure blocks checkout rather than charging full price', async () => {
  supabase.functions.invoke.mockResolvedValue({ data: null, error: new Error('Unavailable') });
  expect((await require('../../services/purchaseService').purchasePremium('monthly')).success).toBe(false);
  expect(purchases.purchasePackage).not.toHaveBeenCalled();
});
test('missing monthly package does not fall back to an annual subscription', async () => {
  purchases.getOfferings.mockResolvedValue({ current: { monthly: null, annual } });
  expect((await require('../../services/purchaseService').purchasePremium('monthly')).success).toBe(false);
  expect(purchases.purchasePackage).not.toHaveBeenCalled();
});
test('annual checkout ignores monthly partner promotions', async () => {
  expect(await require('../../services/purchaseService').purchasePremium('yearly')).toEqual({ success: true });
  expect(supabase.functions.invoke).not.toHaveBeenCalled();
  expect(purchases.purchasePackage).toHaveBeenCalledWith(annual);
});
test('ordinary monthly checkout remains available without a saved promotion', async () => {
  expect(await require('../../services/purchaseService').purchasePremium('monthly')).toEqual({ success: true });
  expect(purchases.purchasePackage).toHaveBeenCalledWith(monthly);
  expect(purchases.purchaseSubscriptionOption).not.toHaveBeenCalled();
  expect(purchases.configure).toHaveBeenCalledWith({ apiKey: 'goog_test_public', appUserID: 'customer' });
});
test('identifies the current account before charging a subscription', async () => {
  purchases.getAppUserID.mockResolvedValue('another-account');
  await require('../../services/purchaseService').purchasePremium('monthly');
  expect(purchases.logIn).toHaveBeenCalledWith('customer');
  expect(purchases.logIn.mock.invocationCallOrder[0]).toBeLessThan(purchases.purchasePackage.mock.invocationCallOrder[0]);
});
test.each(['SS50ABCDEF12', 'SS-FREE-0123456789ABCDEF', 'SS-0123456789ABCDEF'])('accepts the supported partner code %s', async code => {
  supabase.functions.invoke.mockResolvedValue({ data: { message: 'Saved' }, error: null });
  expect(await require('../../services/partnerService').claimPartnerReferral(code.toLowerCase())).toEqual({ message: 'Saved' });
  expect(supabase.functions.invoke).toHaveBeenCalledWith('partner-portal', { body: { action: 'claim', code, store: 'PLAY_STORE' } });
});
test('rejects malformed codes before any store or backend request', async () => {
  await expect(require('../../services/partnerService').claimPartnerReferral('NOT-A-PARTNER-CODE')).rejects.toThrow();
  expect(purchases.configure).not.toHaveBeenCalled();
  expect(supabase.functions.invoke).not.toHaveBeenCalled();
});
