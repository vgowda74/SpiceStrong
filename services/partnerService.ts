import { supabase } from './supabase';
import { Platform } from 'react-native';
import { identifySignedInPurchaser } from './purchaseService';

export interface PartnerClaim { message: string; redemption_code?: string; redemption_url?: string; offer_id?: string; discount_kind?: 'half_price' | 'free_month' }

/** Save attribution on the authenticated account before opening store checkout. */
export async function claimPartnerReferral(code: string): Promise<PartnerClaim> {
  const normalized = code.trim().toUpperCase();
  if (!/^(?:SS-(?:FREE-)?[A-Z0-9]{16}|SS50[A-Z0-9]{8})$/.test(normalized)) throw new Error('Enter a valid SpiceStrong partner code.');
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) throw new Error('Sign in to SpiceStrong before applying a referral code.');
  // Bind identity before issuing a code that can be redeemed outside app checkout.
  await identifySignedInPurchaser();
  const response = await supabase.functions.invoke('partner-portal', { body: { action: 'claim', code: normalized,
    store: Platform.OS === 'ios' ? 'APP_STORE' : Platform.OS === 'android' ? 'PLAY_STORE' : '' } });
  if (response.error) {
    const context = response.error.context;
    if (context && typeof context.json === 'function') {
      const failure = await context.json().catch(() => null);
      if (typeof failure?.error === 'string') throw new Error(failure.error);
    }
    throw new Error('The referral code could not be saved. Please try again.');
  }
  return response.data;
}
