import { useFonts } from 'expo-font';
import { Ionicons } from '@expo/vector-icons';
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

const PREMIUM_BENEFITS = [
  { title: 'Personalized workouts and exercise videos' },
  { title: 'High-protein recipes and guided cooking' },
  { title: 'AI recipe creation and meal planning' },
  { title: 'Calorie and protein tracking' },
  { title: 'Eat Out Smart recommendations' },
  { title: 'Nutrition-label scanning' },
  { title: 'Unlimited AI body scans' },
  { title: 'Grocery lists and pantry management' },
  { title: 'Body photos and training progress' },
];


interface Props {

  visible: boolean;

  onClose: () => void;

  limitCheck: LimitCheck | null;

  contextMessage?: string;

  onUpgrade: () => void;

  onboardingOffer?: boolean;

  dismissLabel?: string;

  initialPlan?: 'yearly' | 'monthly';
  onChoosePlan?: (plan: 'yearly' | 'monthly') => void;
  onChooseRestore?: () => void;

}


export default function PaywallModal({ visible, onClose, limitCheck, contextMessage, onUpgrade, onboardingOffer = false, dismissLabel = 'Not now', initialPlan = 'yearly', onChoosePlan, onChooseRestore }: Props) {

  const [membershipFontsLoaded] = useFonts({
    MembershipDisplay: require('@/assets/fonts/BebasNeue-Regular.ttf'),
    MembershipBody: require('@/assets/fonts/VarelaRound-Regular.ttf'),
  });
  const membershipBody = membershipFontsLoaded ? { fontFamily: 'MembershipBody', fontWeight: '400' as const } : undefined;
  const membershipDisplay = membershipFontsLoaded ? { fontFamily: 'MembershipDisplay', fontWeight: '400' as const } : undefined;

  const themeColor = useAppThemeColor();

  const styles = useThemedStyles(baseStyles);

  const [purchasing, setPurchasing] = useState(false);

  const [restoring, setRestoring] = useState(false);

  const [applyingReferral, setApplyingReferral] = useState(false);

  const [selectedPlan, setSelectedPlan] = useState<'yearly' | 'monthly'>('yearly');

  useEffect(() => { if (visible) setSelectedPlan(initialPlan); }, [visible, initialPlan]);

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

        metadata: { featureLabel: limitCheck?.featureLabel, placement: onboardingOffer ? 'onboarding' : 'feature_upgrade' },

      });


    }

  }, [visible, limitCheck?.featureLabel, onboardingOffer]);


  const handlePurchase = async () => {

    if (!selectedPackage || pricingLoading) return;

    // Onboarding first records a plan choice; authentication precedes checkout.
    if (onChoosePlan) { onChoosePlan(selectedPlan); return; }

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

    if (onChooseRestore) { onChooseRestore(); return; }

    setRestoring(true);

    try {

      const { restorePurchases } = require('../services/purchaseService');

      const result = await restorePurchases();

      if (result.isPremium) {

        Alert.alert('Restored!', 'Your Premium subscription has been restored.');

        onUpgrade();

      } else {

        Alert.alert('No Subscription Found', `No active Premium subscription was found for this ${Platform.OS === 'ios' ? 'Apple' : 'Google Play'} account.`);

      }

    } catch {

      Alert.alert('Error', 'Could not restore purchases. Please try again.');

    } finally {

      setRestoring(false);

    }

  };


  return (

    <Modal visible={visible} transparent animationType="slide" onRequestClose={() => {
      if (!purchasing && !restoring && !applyingReferral) onClose();
    }}>

      <View style={styles.overlay}>

        <View style={[styles.card, onboardingOffer && { borderTopLeftRadius: 6, borderTopRightRadius: 6 }]}>

          <ScrollView showsVerticalScrollIndicator={false}>

            {/* Header */}

            {onboardingOffer ? <View style={referenceStyles.brandRow}>
              <BrandLockup />
              <Text style={referenceStyles.proLabel}>Pro</Text>
            </View> : <BrandLockup style={{ alignSelf: 'center' }} />}

            {!onboardingOffer && <Text style={styles.title}>Premium</Text>}

            <Text style={[styles.subtitle, onboardingOffer && referenceStyles.subtitle, onboardingOffer && membershipBody]}>{onboardingOffer
              ? 'One subscription. Full access.'
              : 'Unlock your full fitness cooking potential'}</Text>

            {contextMessage ? <Text accessibilityRole="alert" style={styles.subtitle}>{contextMessage}</Text> : null}

            {onboardingOffer && <View style={[styles.benefitsCard, referenceStyles.benefitsCard]}>
              
              {PREMIUM_BENEFITS.map(benefit => <View key={benefit.title} style={styles.benefitRow}>
                <Ionicons accessible={false} name="checkmark" size={25} color="#E85D26" />
                <View style={styles.benefitCopy}><Text style={[styles.benefitTitle, referenceStyles.benefitTitle, membershipBody]}>{benefit.title}</Text></View>
              </View>)}
            </View>}


            {/* Plan toggle */}

            <View style={[styles.planToggle, onboardingOffer && { marginBottom: 10 }]}>

              <TouchableOpacity

                accessibilityRole="radio"
                accessibilityLabel="Annual Premium plan"
                accessibilityState={{ checked: selectedPlan === 'yearly', disabled: purchasing || restoring || applyingReferral }}

                style={[styles.planTab, onboardingOffer && referenceStyles.planTab, selectedPlan === 'yearly' && styles.planTabActive, onboardingOffer && selectedPlan === 'yearly' && referenceStyles.selectedPlan]}

                disabled={purchasing || restoring || applyingReferral}

                onPress={() => setSelectedPlan('yearly')}

                activeOpacity={0.8}

              >

                <Text style={[styles.planTabText, onboardingOffer && referenceStyles.planLabel, onboardingOffer && membershipDisplay, selectedPlan === 'yearly' && styles.planTabTextActive]}>Yearly</Text>

                <Text style={[styles.planTabPrice, onboardingOffer && referenceStyles.planPrice, onboardingOffer && membershipBody, selectedPlan === 'yearly' && styles.planTabPriceActive]}>{annualPrice ? `${annualPrice}/year` : pricingLoading ? 'Loading…' : 'Unavailable'}</Text>

                {annualSavings > 0 && annualSavings < 100 && <View style={[styles.saveBadge, onboardingOffer && { backgroundColor: '#E85D26' }]}><Text style={styles.saveBadgeText}>SAVE {annualSavings}%</Text></View>}

                {!!pricing?.annualTrialDays && <Text style={styles.planTabText}>7 days free</Text>}

              </TouchableOpacity>

              <TouchableOpacity

                accessibilityRole="radio"
                accessibilityLabel="Monthly Premium plan"
                accessibilityState={{ checked: selectedPlan === 'monthly', disabled: purchasing || restoring || applyingReferral }}

                style={[styles.planTab, onboardingOffer && referenceStyles.planTab, selectedPlan === 'monthly' && styles.planTabActive, onboardingOffer && selectedPlan === 'monthly' && referenceStyles.selectedPlan]}

                disabled={purchasing || restoring || applyingReferral}

                onPress={() => setSelectedPlan('monthly')}

                activeOpacity={0.8}

              >

                <Text style={[styles.planTabText, onboardingOffer && referenceStyles.planLabel, onboardingOffer && membershipDisplay, selectedPlan === 'monthly' && styles.planTabTextActive]}>Monthly</Text>

                <Text style={[styles.planTabPrice, onboardingOffer && referenceStyles.planPrice, onboardingOffer && membershipBody, selectedPlan === 'monthly' && styles.planTabPriceActive]}>{monthlyPrice ? `${monthlyPrice}/month` : pricingLoading ? 'Loading…' : 'Unavailable'}</Text>

              </TouchableOpacity>

            </View>


            {/* Comparison table */}

            {!onboardingOffer && <View style={styles.compTable}>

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

            </View>}


            {!onboardingOffer && <Text style={styles.workoutLimitsNote}>

              Guided workouts include strength and run/walk sessions. Free includes {FREE_GUIDED_WORKOUT_LIMIT} completed guided workouts total per account, with no monthly reset. Pro allows unlimited guided workouts. Imported video workouts are unlimited on both plans.

            </Text>}




            {selectedPlan === 'monthly' && !onChoosePlan && <PartnerReferral disabled={purchasing || restoring} onBusyChange={setApplyingReferral} />}


            {/* CTA */}



            <TouchableOpacity

              style={[styles.upgradeBtn, onboardingOffer && referenceStyles.cta, purchasing && { opacity: 0.6 }]}

              onPress={handlePurchase}

              disabled={purchasing || restoring || applyingReferral || pricingLoading || !selectedPackage}

              activeOpacity={0.85}

            >

              {purchasing ? (

                <ActivityIndicator color={themeColor("#FFF")} />

              ) : (

                <Text style={[styles.upgradeBtnText, onboardingOffer && referenceStyles.ctaText]}>

                  {pricingLoading ? 'Loading prices…' : !selectedPackage ? 'Plan unavailable' : trialDays ? 'Start 7-day free trial' : `Start Premium — ${selectedPrice}/${selectedPlan === 'yearly' ? 'year' : 'month'}`}

                </Text>

              )}

            </TouchableOpacity>


            {!pricingLoading && (!pricing?.annual || !pricing?.monthly) && <TouchableOpacity accessibilityRole="button" onPress={() => setPricingRetry(value => value + 1)} style={styles.restoreBtn}>

              <Text style={styles.restoreBtnText}>Refresh store prices</Text>

            </TouchableOpacity>}


            {/* Restore */}

            {!onboardingOffer && <TouchableOpacity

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

            </TouchableOpacity>}


            {/* Dismiss */}

            {!onboardingOffer && <TouchableOpacity style={styles.dismissBtn} onPress={onClose} disabled={purchasing || restoring || applyingReferral} activeOpacity={0.75}>

              <Text style={styles.dismissBtnText}>{dismissLabel}</Text>

            </TouchableOpacity>}


            {/* Fine print */}

            {/* Required by Apple: subscription info + links */}

            {!onboardingOffer && <Text style={styles.finePrint}>

              <BrandName /> Premium auto-renewable subscription. {selectedPrice ? trialDays

                ? `7 days free, then ${selectedPrice}/year. Cancel before the trial ends to avoid a charge.`

                : `${selectedPrice}/${selectedPlan === 'yearly' ? 'year' : 'month'}. Payment is charged at confirmation of purchase.`

                : 'Price and availability are confirmed by your app store.'} Subscription automatically renews unless cancelled. {Platform.OS === 'ios' ? 'Manage or cancel in Settings > Apple Account > Subscriptions.' : 'Manage or cancel in Google Play > Payments & subscriptions > Subscriptions.'}

            </Text>}

            {onboardingOffer ? <View style={referenceStyles.footer}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Restore Purchase" onPress={handleRestore}
                disabled={purchasing || restoring || applyingReferral} style={referenceStyles.footerLink}>
                {restoring ? <ActivityIndicator size="small" color="#E85D26" /> : <Text style={[referenceStyles.footerText, { color: '#E85D26' }]}>Restore Purchase</Text>}
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="link" onPress={() => Linking.openURL('https://www.apple.com/legal/internet-services/itunes/dev/stdeula/')} style={referenceStyles.footerLink}>
                <Text style={referenceStyles.footerText}>Terms</Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="link" onPress={() => Linking.openURL('https://www.spicestrong.app/privacy.html')} style={referenceStyles.footerLink}>
                <Text style={referenceStyles.footerText}>Privacy</Text>
              </TouchableOpacity>
            </View> : <View style={styles.legalLinks}>


              <TouchableOpacity onPress={() => Linking.openURL('https://www.apple.com/legal/internet-services/itunes/dev/stdeula/')}>

                <Text style={styles.legalLinkText}>Terms of Use</Text>

              </TouchableOpacity>

              <Text style={styles.legalDot}> · </Text>

              <TouchableOpacity onPress={() => Linking.openURL('https://www.spicestrong.app/privacy.html')}>

                <Text style={styles.legalLinkText}>Privacy Policy</Text>

              </TouchableOpacity>

            </View>}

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

    borderTopLeftRadius: 6,

    borderTopRightRadius: 6,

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

  benefitsCard: { backgroundColor: SURFACE, borderWidth: 1, borderColor: BORDER, borderRadius: 6, padding: 16, marginBottom: 24, gap: 12 },
  benefitsHeading: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 18, lineHeight: 25, fontWeight: '800' },
  benefitRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  benefitCheck: { fontFamily: Typography.fontFamily, color: GREEN, fontSize: 23, lineHeight: 26, fontWeight: '800' },
  benefitCopy: { flex: 1, minWidth: 0, gap: 4 },
  benefitTitle: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 16, lineHeight: 22, fontWeight: '700' },
  benefitDetail: { fontFamily: Typography.fontFamily, color: 'rgba(255,255,255,0.72)', fontSize: 14, lineHeight: 21 },
  billingSummary: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 14, lineHeight: 21, textAlign: 'center', marginBottom: 16 },

  planToggle: {

    flexDirection: 'row',

    gap: 10,

    marginBottom: 20,

  },

  planTab: {

    flex: 1,

    backgroundColor: SURFACE,

    borderRadius: 6,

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

    borderRadius: 6,

    paddingHorizontal: 7,

    paddingVertical: 2,

  },

  saveBadgeText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 8, fontWeight: '700', letterSpacing: 0.5 },


  // Comparison table

  compTable: {

    backgroundColor: SURFACE,

    borderRadius: 6,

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

    borderRadius: 6,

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


const referenceStyles = StyleSheet.create({
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16, marginTop: 4 },
  footerLink: { minHeight: 44, justifyContent: 'center' },
  footerText: { fontFamily: Typography.fontFamily, fontSize: 13, color: '#BBC1C5' },
  brandRow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 10, marginBottom: 12 },
  proLabel: { fontFamily: Typography.fontFamily, fontSize: 26, fontWeight: '800', color: '#E85D26' },
  title: { fontFamily: Platform.select({ ios: 'AvenirNextCondensed-Heavy', android: 'sans-serif-condensed', default: Typography.fontFamily }), fontSize: 32, lineHeight: 38, fontWeight: '800', color: '#E85D26', textAlign: 'left', marginTop: 18, marginBottom: 6 },
  subtitle: { fontSize: 20, lineHeight: 27, color: '#FFFFFF', textAlign: 'left', marginBottom: 10 },
  benefitsCard: { backgroundColor: '#172229', borderWidth: 0, borderRadius: 6, paddingVertical: 16, paddingHorizontal: 16, marginHorizontal: -12, marginBottom: 16, gap: 12 },
  benefitTitle: { fontSize: 16, lineHeight: 23, fontWeight: '600' },
  planTab: { backgroundColor: '#26343D', borderColor: '#697477', borderWidth: 2, borderRadius: 6, alignItems: 'flex-start', padding: 10, minHeight: 98 },
  selectedPlan: { backgroundColor: '#26343D', borderColor: '#E85D26', borderWidth: 3 },
  planLabel: { fontFamily: Platform.select({ ios: 'AvenirNextCondensed-Heavy', android: 'sans-serif-condensed', default: Typography.fontFamily }), fontSize: 25, fontWeight: '800', textTransform: 'uppercase', color: '#FFFFFF' },
  planPrice: { fontSize: 16, lineHeight: 23, fontWeight: '500', color: '#E1E5E7' },
  cta: { backgroundColor: '#E85D26', borderRadius: 6, minHeight: 60 },
  ctaText: { fontSize: 17, fontWeight: '800', textTransform: 'uppercase', color: '#FFFFFF' },
});
