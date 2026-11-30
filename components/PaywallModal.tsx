import { Typography } from '@/src/theme/typography';

import { BrandLockup, BrandName } from '@/components/BrandName';

import { useThemedStyles, useAppThemeColor } from '@/src/theme/AppTheme';

/**

 * PaywallModal.tsx — SpiceStrong

 * Premium upgrade screen with Free vs Pro comparison and plan toggle.

 */


import React, { useEffect, useState } from 'react';

import {

  ActivityIndicator,

  Alert,

  Linking,

  Modal,

  Platform,

  ScrollView,

  StyleSheet,

  Text,

  TouchableOpacity,

  View,

} from 'react-native';

import type { LimitCheck } from '../services/subscriptionService';

import { FREE_GUIDED_WORKOUT_LIMIT } from '../services/workoutAllowanceService';

import { trackEvent } from '../services/analyticsService';

import PartnerReferral from './PartnerReferral';

import { getPaywallPricing, type PaywallPricing } from '@/services/purchaseService';


const ORANGE = '#8F3A1F';

const GREEN = '#22C55E';

const BG = '#1A1A1A';

const SURFACE = '#252525';

const BORDER = 'rgba(255,255,255,0.08)';


const BASE_FEATURES = [

  { label: 'Curated recipe access', free: 'Unlimited', pro: 'Unlimited', freeCheck: true, proCheck: true },

  { label: 'AI recipe builder', free: '5 total', pro: 'Unlimited', freeCheck: true, proCheck: true },

  { label: 'AI body scan', free: '1 total', pro: 'Unlimited', freeCheck: true, proCheck: true },

  { label: 'Calorie tracker', free: '5 days', pro: 'Unlimited', freeCheck: true, proCheck: true },

  { label: 'Nutrition scans', free: '10 total', pro: 'Unlimited', freeCheck: true, proCheck: true },

  { label: 'Eat Out Smart', free: 'Shares 10 scans', pro: 'Unlimited', freeCheck: true, proCheck: true },

  { label: 'Meal plans', free: '2 total', pro: 'Unlimited', freeCheck: true, proCheck: true },

  { label: 'Guided workouts', free: `${FREE_GUIDED_WORKOUT_LIMIT} completed total`, pro: 'Unlimited', freeCheck: true, proCheck: true },

  { label: 'Imported video workouts', free: 'Unlimited', pro: 'Unlimited', freeCheck: true, proCheck: true },

  { label: 'Nutrition IQ', free: '5 total', pro: 'Unlimited', freeCheck: true, proCheck: true },

  { label: 'Protein tier ratings', free: 'Not included', pro: 'Unlimited', freeCheck: false, proCheck: true },

  { label: 'Clean ingredient scan', free: 'Not included', pro: 'Unlimited', freeCheck: false, proCheck: true },

];


interface Props {

  visible: boolean;

  onClose: () => void;

  limitCheck: LimitCheck | null;

  contextMessage?: string;

  onUpgrade: () => void;

}


export default function PaywallModal({ visible, onClose, limitCheck, contextMessage, onUpgrade }: Props) {

  const themeColor = useAppThemeColor();

  const styles = useThemedStyles(baseStyles);

  const [purchasing, setPurchasing] = useState(false);

  const [restoring, setRestoring] = useState(false);

  const [applyingReferral, setApplyingReferral] = useState(false);

  const [selectedPlan, setSelectedPlan] = useState<'yearly' | 'monthly'>('yearly');

  const features = BASE_FEATURES;

  const [pricing, setPricing] = useState<PaywallPricing | null>(null);

  const [pricingLoading, setPricingLoading] = useState(false);

  const [pricingRetry, setPricingRetry] = useState(0);

  const selectedPackage = selectedPlan === 'yearly' ? pricing?.annual : pricing?.monthly;

  const trialDays = selectedPlan === 'yearly' ? pricing?.annualTrialDays ?? 0 : 0;

  const annualPrice = pricing?.annual?.product.priceString;

  const monthlyPrice = pricing?.monthly?.product.priceString;

  const selectedPrice = selectedPackage?.product.priceString;

  const annualSavings = pricing?.annual && pricing?.monthly

    ? Math.round((1 - pricing.annual.product.price / (pricing.monthly.product.price * 12)) * 100) : 0;

  useEffect(() => {

    if (!visible) return;

    let active = true;

    setPricing(null); setPricingLoading(true);

    void getPaywallPricing().then(value => { if (active) setPricing(value); })

      .catch(() => { if (active) setPricing(null); })

      .finally(() => { if (active) setPricingLoading(false); });

    return () => { active = false; };

  }, [visible, pricingRetry]);


  useEffect(() => {

    if (visible) {

      trackEvent('paywall_viewed', {

        screen: 'PaywallModal',

        metadata: { featureLabel: limitCheck?.featureLabel },

      });


    }

  }, [visible, limitCheck?.featureLabel]);


  const handlePurchase = async () => {

    if (!selectedPackage || pricingLoading) return;

    setPurchasing(true);

    try {

      const { purchasePremium } = require('../services/purchaseService');

      const result = await purchasePremium(selectedPlan);

      if (result.success) {

        Alert.alert('Welcome to Premium!', 'All features are now unlocked. Enjoy SpiceStrong Premium!');

        onUpgrade();

      } else if (result.error === 'cancelled') {

        // User cancelled

      } else {

        Alert.alert('Purchase Failed', result.error || 'Something went wrong. Please try again.');

      }

    } catch (e: any) {

      Alert.alert('Error', e?.message || 'Could not complete purchase.');

    } finally {

      setPurchasing(false);

    }

  };


  const handleRestore = async () => {

    setRestoring(true);

    try {

      const { restorePurchases } = require('../services/purchaseService');

      const result = await restorePurchases();

      if (result.isPremium) {

        Alert.alert('Restored!', 'Your Premium subscription has been restored.');

        onUpgrade();

      } else {

        Alert.alert('No Subscription Found', 'No active Premium subscription was found for this Apple ID.');

      }

    } catch {

      Alert.alert('Error', 'Could not restore purchases. Please try again.');

    } finally {

      setRestoring(false);

    }

  };


  return (

    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>

      <View style={styles.overlay}>

        <View style={styles.card}>

          <ScrollView showsVerticalScrollIndicator={false}>

            {/* Header */}

            <BrandLockup fontSize={26} style={{ alignSelf: 'center' }} />

            <Text style={styles.title}>Premium</Text>

            <Text style={styles.subtitle}>Unlock your full fitness cooking potential</Text>

            {contextMessage ? <Text accessibilityRole="alert" style={styles.subtitle}>{contextMessage}</Text> : null}


            {/* Plan toggle */}

            <View style={styles.planToggle}>

              <TouchableOpacity

                style={[styles.planTab, selectedPlan === 'monthly' && styles.planTabActive]}

                disabled={purchasing || restoring || applyingReferral}

                onPress={() => setSelectedPlan('monthly')}

                activeOpacity={0.8}

              >

                <Text style={[styles.planTabText, selectedPlan === 'monthly' && styles.planTabTextActive]}>Monthly</Text>

                <Text style={[styles.planTabPrice, selectedPlan === 'monthly' && styles.planTabPriceActive]}>{monthlyPrice ? `${monthlyPrice}/month` : pricingLoading ? 'Loading…' : 'Unavailable'}</Text>

              </TouchableOpacity>

              <TouchableOpacity

                style={[styles.planTab, selectedPlan === 'yearly' && styles.planTabActive]}

                disabled={purchasing || restoring || applyingReferral}

                onPress={() => setSelectedPlan('yearly')}

                activeOpacity={0.8}

              >

                <Text style={[styles.planTabText, selectedPlan === 'yearly' && styles.planTabTextActive]}>Yearly</Text>

                <Text style={[styles.planTabPrice, selectedPlan === 'yearly' && styles.planTabPriceActive]}>{annualPrice ? `${annualPrice}/year` : pricingLoading ? 'Loading…' : 'Unavailable'}</Text>

                {annualSavings > 0 && annualSavings < 100 && <View style={styles.saveBadge}><Text style={styles.saveBadgeText}>SAVE {annualSavings}%</Text></View>}

                {!!pricing?.annualTrialDays && <Text style={styles.planTabText}>7 days free for eligible subscribers</Text>}

              </TouchableOpacity>

            </View>


            {/* Comparison table */}

            <View style={styles.compTable}>

              {/* Table header */}

              <View style={styles.compHeaderRow}>

                <Text style={styles.compFeatureHeader}>Feature</Text>

                <Text style={styles.compFreeHeader}>Free</Text>

                <Text style={styles.compProHeader}>Pro</Text>

              </View>


              {/* Feature rows */}

              {features.map((f, i) => (

                <View key={i} style={[styles.compRow, i % 2 === 0 && styles.compRowAlt]}>

                  <Text style={styles.compFeature}>{f.label}</Text>

                  <Text style={[styles.compFreeVal, !f.freeCheck && styles.compValDim]}>{f.free}</Text>

                  <Text style={[styles.compProVal, f.proCheck && styles.compValGreen]}>{f.pro}</Text>

                </View>

              ))}

            </View>


            <Text style={styles.workoutLimitsNote}>

              Guided workouts include strength and run/walk sessions. Free includes {FREE_GUIDED_WORKOUT_LIMIT} completed guided workouts total per account, with no monthly reset. Pro allows unlimited guided workouts. Imported video workouts are unlimited on both plans.

            </Text>


            {selectedPlan === 'monthly' && <PartnerReferral disabled={purchasing || restoring} onBusyChange={setApplyingReferral} />}


            {/* CTA */}

            <TouchableOpacity

              style={[styles.upgradeBtn, purchasing && { opacity: 0.6 }]}

              onPress={handlePurchase}

              disabled={purchasing || restoring || applyingReferral || pricingLoading || !selectedPackage}

              activeOpacity={0.85}

            >

              {purchasing ? (

                <ActivityIndicator color={themeColor("#FFF")} />

              ) : (

                <Text style={styles.upgradeBtnText}>

                  {pricingLoading ? 'Loading prices…' : !selectedPackage ? 'Plan unavailable' : trialDays ? 'Start 7-day free trial' : `Start Premium — ${selectedPrice}/${selectedPlan === 'yearly' ? 'year' : 'month'}`}

                </Text>

              )}

            </TouchableOpacity>


            {!pricingLoading && (!pricing?.annual || !pricing?.monthly) && <TouchableOpacity accessibilityRole="button" onPress={() => setPricingRetry(value => value + 1)} style={styles.restoreBtn}>

              <Text style={styles.restoreBtnText}>Refresh store prices</Text>

            </TouchableOpacity>}


            {/* Restore */}

            <TouchableOpacity

              style={styles.restoreBtn}

              onPress={handleRestore}

              disabled={purchasing || restoring || applyingReferral}

              activeOpacity={0.75}

            >

              {restoring ? (

                <ActivityIndicator color={themeColor("rgba(255,255,255,0.40)")} size="small" />

              ) : (

                <Text style={styles.restoreBtnText}>Restore Purchase</Text>

              )}

            </TouchableOpacity>


            {/* Dismiss */}

            <TouchableOpacity style={styles.dismissBtn} onPress={onClose} activeOpacity={0.75}>

              <Text style={styles.dismissBtnText}>Not now</Text>

            </TouchableOpacity>


            {/* Fine print */}

            {/* Required by Apple: subscription info + links */}

            <Text style={styles.finePrint}>

              <BrandName /> Premium auto-renewable subscription. {selectedPrice ? trialDays

                ? `7 days free, then ${selectedPrice}/year. Cancel before the trial ends to avoid a charge.`

                : `${selectedPrice}/${selectedPlan === 'yearly' ? 'year' : 'month'}. Payment is charged at confirmation of purchase.`

                : 'Price and availability are confirmed by your app store.'} Subscription automatically renews unless cancelled. {Platform.OS === 'ios' ? 'Manage or cancel in Settings > Apple Account > Subscriptions.' : 'Manage or cancel in Google Play > Payments & subscriptions > Subscriptions.'}

            </Text>

            <View style={styles.legalLinks}>

              <TouchableOpacity onPress={() => Linking.openURL('https://www.apple.com/legal/internet-services/itunes/dev/stdeula/')}>

                <Text style={styles.legalLinkText}>Terms of Use</Text>

              </TouchableOpacity>

              <Text style={styles.legalDot}> · </Text>

              <TouchableOpacity onPress={() => Linking.openURL('https://www.spicestrong.app/privacy.html')}>

                <Text style={styles.legalLinkText}>Privacy Policy</Text>

              </TouchableOpacity>

            </View>

          </ScrollView>

        </View>

      </View>

    </Modal>

  );

}


const styles = StyleSheet.create({

  overlay: {

    flex: 1,

    backgroundColor: 'rgba(0,0,0,0.85)',

    justifyContent: 'flex-end',

  },

  card: {

    backgroundColor: BG,

    borderTopLeftRadius: 28,

    borderTopRightRadius: 28,

    paddingHorizontal: 20,

    paddingTop: 24,

    paddingBottom: 34,

    maxHeight: '92%',

  },

  title: {

    fontSize: Typography.pageTitle,

    fontWeight: '700',

    color: '#FFFFFF',

    textAlign: 'center',

    fontFamily: Typography.fontFamily,

    marginBottom: 4,

  },

  subtitle: { fontFamily: Typography.fontFamily,

    fontSize: 13,

    color: 'rgba(255,255,255,0.50)',

    textAlign: 'center',

    marginBottom: 20,

  },


  // Plan toggle

  planToggle: {

    flexDirection: 'row',

    gap: 10,

    marginBottom: 20,

  },

  planTab: {

    flex: 1,

    backgroundColor: SURFACE,

    borderRadius: 14,

    borderWidth: 1.5,

    borderColor: BORDER,

    padding: 14,

    alignItems: 'center',

    position: 'relative',

  },

  planTabActive: {

    borderColor: ORANGE,

    backgroundColor: 'rgba(143,58,31,0.12)',

  },

  planTabText: { fontFamily: Typography.fontFamily, fontSize: Typography.label, fontWeight: '700', color: 'rgba(255,255,255,0.50)' },

  planTabTextActive: { color: '#FFFFFF' },

  planTabPrice: { fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, fontWeight: '700', color: 'rgba(255,255,255,0.40)', marginTop: 4 },

  planTabPriceActive: { color: ORANGE },

  saveBadge: {

    position: 'absolute',

    top: -9,

    right: -5,

    backgroundColor: GREEN,

    borderRadius: 8,

    paddingHorizontal: 7,

    paddingVertical: 2,

  },

  saveBadgeText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 8, fontWeight: '700', letterSpacing: 0.5 },


  // Comparison table

  compTable: {

    backgroundColor: SURFACE,

    borderRadius: 16,

    borderWidth: 1,

    borderColor: BORDER,

    overflow: 'hidden',

    marginBottom: 20,

  },

  compHeaderRow: {

    flexDirection: 'row',

    backgroundColor: 'rgba(255,255,255,0.05)',

    paddingVertical: 10,

    paddingHorizontal: 12,

    borderBottomWidth: 1,

    borderBottomColor: BORDER,

  },

  compFeatureHeader: { fontFamily: Typography.fontFamily, flex: 1, fontSize: 11, fontWeight: '700', color: 'rgba(255,255,255,0.40)', letterSpacing: 0.5 },

  compFreeHeader: { fontFamily: Typography.fontFamily, width: 65, fontSize: 11, fontWeight: '700', color: 'rgba(255,255,255,0.40)', textAlign: 'center', letterSpacing: 0.5 },

  compProHeader: { fontFamily: Typography.fontFamily, width: 75, fontSize: 11, fontWeight: '700', color: ORANGE, textAlign: 'center', letterSpacing: 0.5 },

  compRow: {

    flexDirection: 'row',

    paddingVertical: 9,

    paddingHorizontal: 12,

    alignItems: 'center',

  },

  compRowAlt: {

    backgroundColor: 'rgba(255,255,255,0.02)',

  },

  compFeature: { fontFamily: Typography.fontFamily, flex: 1, fontSize: Typography.caption, fontWeight: '600', color: 'rgba(255,255,255,0.75)' },

  compFreeVal: { fontFamily: Typography.fontFamily, width: 65, fontSize: 11, fontWeight: '700', color: 'rgba(255,255,255,0.50)', textAlign: 'center' },

  compValDim: { color: 'rgba(255,255,255,0.20)' },

  compProVal: { fontFamily: Typography.fontFamily, width: 75, fontSize: 11, fontWeight: '700', color: 'rgba(255,255,255,0.70)', textAlign: 'center' },

  compValGreen: { color: GREEN },

  workoutLimitsNote: { fontFamily: Typography.fontFamily, fontSize: 12, lineHeight: 18, color: 'rgba(255,255,255,0.65)', marginBottom: 20 },


  // CTA

  upgradeBtn: {

    backgroundColor: ORANGE,

    borderRadius: 16,

    paddingVertical: 18,

    alignItems: 'center',

    marginBottom: 10,

    ...Platform.select({

      ios: { shadowColor: ORANGE, shadowOpacity: 0.4, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },

      android: { elevation: 6 },

    }),

  },

  upgradeBtnText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.body, fontWeight: '600' },


  restoreBtn: { paddingVertical: 10, alignItems: 'center' },

  restoreBtnText: { fontFamily: Typography.fontFamily,

    color: 'rgba(255,255,255,0.66)',

    fontSize: 15,

    fontWeight: '600',

    textDecorationLine: 'underline',

  },

  dismissBtn: { paddingVertical: 12, alignItems: 'center' },

  dismissBtnText: { fontFamily: Typography.fontFamily, color: 'rgba(255,255,255,0.52)', fontSize: 15, fontWeight: '600' },

  legalLinks: {

    flexDirection: 'row',

    justifyContent: 'center',

    alignItems: 'center',

    marginTop: 8,

    marginBottom: 4,

  },

  legalLinkText: { fontFamily: Typography.fontFamily,

    color: ORANGE,

    fontSize: Typography.caption,

    fontWeight: '600',

    textDecorationLine: 'underline',

  },

  legalDot: { fontFamily: Typography.fontFamily,

    color: 'rgba(255,255,255,0.20)',

    fontSize: Typography.caption,

  },

  finePrint: { fontFamily: Typography.fontFamily,

    fontSize: 9,

    color: 'rgba(255,255,255,0.20)',

    textAlign: 'center',

    lineHeight: 14,

    marginTop: 8,

    paddingHorizontal: 10,

  },

});


// Share the original palette with themed component styles.

const baseStyles = styles;

