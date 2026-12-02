import React, { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Linking, Modal, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { getPaywallPricing, getProSubscription, identifySignedInPurchaser, presentAppleSubscriptionManagement, type PaywallPricing, type ProSubscription } from '@/services/purchaseService';
import { useAppTheme } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';

export default function SubscriptionDetailsModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const ink = light ? '#172334' : '#F8F1E8';
  const background = light ? '#FFFFFF' : '#0F0F0F';
  const accent = light ? '#1664D9' : '#E85D26';
  const [subscription, setSubscription] = useState<ProSubscription | null>();
  const [pricing, setPricing] = useState<PaywallPricing | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!visible) return;
    let active = true;
    setLoading(true); setSubscription(undefined); setPricing(null); setError('');
    void (async () => {
      await identifySignedInPurchaser();
      const value = await getProSubscription();
      if (value === undefined) throw new Error('Could not verify your subscription. Please retry.');
      if (active) setSubscription(value);
      // The current device's store prices must not be presented as the price
      // of an existing subscription billed through another store.
      const offers = await getPaywallPricing().catch(() => null);
      if (active) setPricing(offers);
    })().catch(failure => { if (active) setError(failure instanceof Error ? failure.message : 'Could not load subscription.'); })
      .finally(() => { if (active) setLoading(false); });
    const listener = AppState.addEventListener('change', state => { if (state === 'active') setRetry(value => value + 1); });
    return () => { active = false; listener.remove(); };
  }, [visible, retry]);
  const apple = subscription?.store === 'APP_STORE' || subscription?.store === 'MAC_APP_STORE';
  const google = subscription?.store === 'PLAY_STORE';
  const storeLabel = apple ? 'Apple' : google ? 'Google Play' : 'your billing provider';
  const sameStore = (apple && Platform.OS === 'ios') || (google && Platform.OS === 'android');
  const trial = subscription?.periodType === 'TRIAL';
  const product = subscription?.productIdentifier?.toLowerCase() ?? '';
  const planLabel = /year|annual/.test(product) ? 'Annual' : /month/.test(product) ? 'Monthly' : 'Premium';
  const alternative = planLabel === 'Annual' ? 'Monthly' : planLabel === 'Monthly' ? 'Annual' : null;
  const alternativePrice = alternative === 'Monthly' ? pricing?.monthly?.product.priceString : alternative === 'Annual' ? pricing?.annual?.product.priceString : null;
  const [managing, setManaging] = useState(false);
  const expiry = subscription?.expirationDate ? new Date(subscription.expirationDate) : null;
  const date = expiry && !Number.isNaN(expiry.getTime()) ? expiry.toLocaleDateString() : null;
  const manage = async () => {
    if (!subscription?.managementURL || managing) return;
    setManaging(true); setError('');
    try {
      if (apple && Platform.OS === 'ios') {
        await presentAppleSubscriptionManagement();
        setRetry(value => value + 1);
      } else await Linking.openURL(subscription.managementURL);
    }
    catch { setError(`Could not open ${storeLabel}. Manage your plan from the account used for the original purchase.`); }
    finally { setManaging(false); }
  };
  return <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
    <ScrollView contentContainerStyle={[s.content, { backgroundColor: background }]} style={{ backgroundColor: background }}>
      <Text accessibilityRole="header" style={[s.title, { color: ink }]}>Your subscription</Text>
      {loading ? <ActivityIndicator accessibilityLabel="Loading subscription" color={accent} /> : null}
      {!loading && subscription && <>
        <Text style={[s.heading, { color: ink }]}>{planLabel} · {trial ? 'Free trial' : 'Active membership'}</Text>
        <Text style={[s.body, { color: ink }]}>Billed through {storeLabel}. Your sign-in method does not change your billing provider.</Text>
        {date && <Text style={[s.body, { color: ink }]}>{trial ? 'Trial ends' : subscription.willRenew ? 'Renews' : 'Access ends'}: {date}</Text>}
        <Text style={[s.body, { color: ink }]}>{trial
          ? subscription.willRenew ? `Your ${planLabel.toLowerCase()} trial renews into a paid subscription at the price agreed in your store. Cancel before the trial ends to avoid a charge.` : 'Renewal is off. Your trial remains available until its end date.'
          : subscription.willRenew ? 'Automatic renewal is on.' : 'Automatic renewal is off.'}</Text>
        <View style={[s.panel, { borderColor: accent }]}>
          <Text style={[s.heading, { color: ink }]}>{alternative ? `Switch to ${alternative.toLowerCase()}` : 'Change your plan'}</Text>
          <Text style={[s.body, { color: ink }]}>You are already on the {planLabel.toLowerCase()} plan. {storeLabel} confirms available alternatives, when a change takes effect, and any charge.</Text>
          {planLabel === 'Annual' && !trial && <Text style={[s.body, { color: ink }]}>Your paid annual access continues through its end date. A monthly change is normally scheduled for renewal; check the effective date in the store confirmation.</Text>}
          {trial && <Text style={[s.body, { color: ink }]}>Review the effective date and charge before switching during your trial. A plan change may affect the remaining trial.</Text>}
          {sameStore && alternativePrice && <Text style={[s.body, { color: ink }]}>{alternative}: {alternativePrice}/{alternative === 'Monthly' ? 'month' : 'year'}</Text>}
          <Text style={[s.body, { color: ink }]}>{sameStore
            ? 'These are current offers, not a quote for changing your existing subscription. Your billing store confirms the applicable price.'
            : `You subscribed through ${storeLabel}. Use that store to change plans; do not purchase a second subscription on this device.`}</Text>
        </View>
        {subscription.managementURL ? <>
          <Text style={[s.body, { color: ink }]}>These actions open {storeLabel}'s confirmation screen. Choose the new plan or cancel there to complete the change.</Text>
          <TouchableOpacity accessibilityRole="button" disabled={managing} onPress={() => void manage()} style={[s.button, { backgroundColor: accent }]}>
            <Text style={s.buttonText}>{managing ? 'Opening subscription options…' : alternative ? `Switch to ${alternative.toLowerCase()}` : 'Manage plan'}</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" disabled={managing} onPress={() => void manage()} style={s.button}>
            <Text style={[s.body, { color: ink }]}>{subscription.willRenew ? 'Cancel renewal' : 'Manage renewal'}</Text>
          </TouchableOpacity>
        </> : <Text style={[s.body, { color: ink }]}>Your provider has not supplied a management link. Use the account where you originally subscribed.</Text>}
      </>}
      {!loading && subscription === null && <Text style={[s.body, { color: ink }]}>No active subscription was found for this SpiceStrong account.</Text>}
      {!!error && <Text accessibilityRole="alert" style={[s.body, { color: ink }]}>{error}</Text>}
      <TouchableOpacity accessibilityRole="button" disabled={loading} onPress={() => setRetry(value => value + 1)} style={s.button}><Text style={[s.body, { color: accent }]}>Refresh subscription</Text></TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" onPress={onClose} style={s.button}><Text style={[s.body, { color: ink }]}>Close</Text></TouchableOpacity>
    </ScrollView>
  </Modal>;
}
const s = StyleSheet.create({
  content: { flexGrow: 1, paddingTop: 64, paddingBottom: 40, paddingHorizontal: 24, gap: 20 },
  title: { fontFamily: Typography.fontFamily, fontSize: 28, fontWeight: '700' },
  heading: { fontFamily: Typography.fontFamily, fontSize: 20, fontWeight: '700' },
  body: { fontFamily: Typography.fontFamily, fontSize: 16, lineHeight: 24 },
  panel: { padding: 16, borderWidth: 1, gap: 12 },
  button: { minHeight: 48, padding: 14, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 16, fontWeight: '700', textAlign: 'center' },
});
