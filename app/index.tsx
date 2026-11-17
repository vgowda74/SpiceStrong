import { Typography } from '@/src/theme/typography';
import { BrandLockup, BrandName } from '@/components/BrandName';
import { useThemedStyles, useAppThemeColor, useAppTheme } from '@/src/theme/AppTheme';
import { useEffect, useRef, useState } from 'react';
import { Redirect, useRouter } from 'expo-router';
import { useAuth } from '@/src/auth/AuthProvider';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Alert,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Pressable,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { setDietPreference, type DietPreference } from '../src/utils/dietPreference';


const FEATURES = [
  { emoji: '🍗', label: 'High-Protein Meals with Full Nutrition Breakdown', soon: false },
  { emoji: '🤖', label: 'Create Recipes for Your Exact Macro Needs', soon: false },
  { emoji: '📸', label: 'Turn Any Food Photo or Screenshot into a Recipe', soon: false },
  { emoji: '📅', label: 'Meal Plans Tailored to Your Fitness Goals', soon: false },
  { emoji: '🛒', label: 'Smart Grocery & Pantry Management', soon: false },
  { emoji: '📊', label: 'Track Calories by Snapping Your Meal or Label', soon: false },
  { emoji: '💪', label: 'Fitness Profile with AI Body Composition Scan', soon: false },
];

const TERMS_VERSION = '2026-11-11-third-party-content';
const TERMS_ACCEPTANCE_KEY = 'spicestrong_terms_accepted_version';
const LEGACY_DISCLAIMER_KEY = 'spicestrong_disclaimer_accepted';


export default function Index() {
  const themeColor = useAppThemeColor();
  const { theme } = useAppTheme();
  const themedStyles = useThemedStyles(baseStyles);
  const styles = theme === 'performance' ? {
    ...themedStyles,
    container: { ...themedStyles.container, backgroundColor: '#FFFFFF' },
    background: { ...themedStyles.background, backgroundColor: '#FFFFFF' },
    androidBackground: { ...themedStyles.androidBackground, backgroundColor: '#FFFFFF' },
    footer: { ...themedStyles.footer, backgroundColor: '#FFFFFF', borderTopColor: '#DCE4EF', borderTopWidth: 1 },
    disclaimerCard: { ...themedStyles.disclaimerCard, backgroundColor: '#FFFFFF' },
    disclaimerActions: { ...themedStyles.disclaimerActions, backgroundColor: '#FFFFFF', borderTopColor: '#DCE4EF' },
    overlay: { ...themedStyles.overlay, backgroundColor: 'transparent' },
    storyCard: { ...themedStyles.storyCard, backgroundColor: '#EDF4FF', borderColor: '#C4D8FA' },
    soonBadge: { ...themedStyles.soonBadge, backgroundColor: '#EDF4FF', borderColor: '#C4D8FA' },
    proteinCard: { ...themedStyles.proteinCard, backgroundColor: '#F3F6FA', borderColor: '#DCE4EF' },
    featureRow: { ...themedStyles.featureRow, backgroundColor: '#F3F6FA', borderColor: '#DCE4EF' },
    divider: { ...themedStyles.divider, backgroundColor: '#DCE4EF' },
    checkboxChecked: { ...themedStyles.checkboxChecked, backgroundColor: '#1664D9', borderColor: '#1664D9' },
    titleStrong: { ...themedStyles.titleStrong, color: '#172334' },
    storyHeadline: { ...themedStyles.storyHeadline, color: '#172334' },
    sectionTitle: { ...themedStyles.sectionTitle, color: '#172334' },
    proteinLabel: { ...themedStyles.proteinLabel, color: '#172334' },
    featureLabel: { ...themedStyles.featureLabel, color: '#172334' },
    disclaimerTitle: { ...themedStyles.disclaimerTitle, color: '#172334' },
    tagline: { ...themedStyles.tagline, color: '#526175' },
    storyBody: { ...themedStyles.storyBody, color: '#526175' },
    proteinDesc: { ...themedStyles.proteinDesc, color: '#526175' },
    disclaimerText: { ...themedStyles.disclaimerText, color: '#526175' },
    checkboxLabel: { ...themedStyles.checkboxLabel, color: '#526175' },
    cancelBtnText: { ...themedStyles.cancelBtnText, color: '#526175' },
    titleSpice: { ...themedStyles.titleSpice, color: '#1664D9' },
    storyHighlight: { ...themedStyles.storyHighlight, color: '#1664D9' },
    soonText: { ...themedStyles.soonText, color: '#1664D9' },
    disclaimerHeading: { ...themedStyles.disclaimerHeading, color: '#1664D9' },
    linkText: { ...themedStyles.linkText, color: '#1664D9' },
    buttonText: { ...themedStyles.buttonText, color: '#FFFFFF' },
    acceptBtnText: { ...themedStyles.acceptBtnText, color: '#FFFFFF' },
    checkboxMark: { ...themedStyles.checkboxMark, color: '#FFFFFF' },
    checkbox: { ...themedStyles.checkbox, borderColor: '#DCE4EF' },
    buttonWrapper: { ...themedStyles.buttonWrapper, shadowOpacity: 0.12, shadowColor: '#1664D9' },
  } : themedStyles;
  const router = useRouter();
  const auth = useAuth();
  const insets = useSafeAreaInsets();
  const [showDisclaimer, setShowDisclaimer] = useState(false);
  const [termsChecked, setTermsChecked] = useState(false);
  const [disclaimerAccepted, setDisclaimerAccepted] = useState(false);
  const [selectedPreference, setSelectedPreference] = useState<DietPreference | null>(null);
  const [savingPreference, setSavingPreference] = useState(false);
  const selectionInFlight = useRef(false);
  const [checkingPreferences, setCheckingPreferences] = useState(true);

  useEffect(() => {
    let active = true;
    // Terms acceptance persists, but a diet choice is required on every launch.
    AsyncStorage.getItem(TERMS_ACCEPTANCE_KEY).then(version => {
      if (active) setDisclaimerAccepted(version === TERMS_VERSION);
    }).catch(() => {}).finally(() => {
      if (active) setCheckingPreferences(false);
    });
    return () => { active = false; };
  }, []);

  const handleDietSelect = async (preference: DietPreference) => {
    if (selectionInFlight.current) return;
    selectionInFlight.current = true;
    setSavingPreference(true);
    try {
      await setDietPreference(preference);
      setSelectedPreference(preference);
      if (disclaimerAccepted) router.replace('/screens/HomeHubScreen');
      else setShowDisclaimer(true);
    } catch {
      Alert.alert('Could not save your choice', 'Please select your diet preference again.');
    } finally {
      selectionInFlight.current = false;
      setSavingPreference(false);
    }
  };

  const handleAccept = async () => {
    if (!selectedPreference || !termsChecked || selectionInFlight.current) return;
    selectionInFlight.current = true;
    setSavingPreference(true);
    try {
      await setDietPreference(selectedPreference);
      await AsyncStorage.setItem(TERMS_ACCEPTANCE_KEY, TERMS_VERSION);
      await AsyncStorage.removeItem(LEGACY_DISCLAIMER_KEY);
      setDisclaimerAccepted(true);
      setShowDisclaimer(false);
      router.replace('/screens/HomeHubScreen');
    } catch {
      Alert.alert('Could not continue', 'Please try again.');
    } finally {
      selectionInFlight.current = false;
      setSavingPreference(false);
    }
  };

  if (auth.ready) return <Redirect href="/screens/HomeHubScreen" />;
  if (checkingPreferences) return <View style={styles.container} />;

  return (
    <View style={styles.container}>
      <View style={[styles.background, styles.androidBackground]}>
        <View style={styles.overlay} />

        <ScrollView
          contentContainerStyle={[
            styles.scroll,
            { paddingTop: insets.top + 48, paddingBottom: insets.bottom + 190 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {/* Logo */}
          <View style={styles.logoBlock}>
            <BrandLockup fontSize={38} />
            <Text style={styles.tagline}>GUIDED HIGH-PROTEIN COOKING</Text>
          </View>

          {/* Story card */}
          <View style={styles.storyCard}>
            <Text style={styles.storyHeadline}>
              Your fitness starts{' '}
              <Text style={styles.storyHighlight}>in the kitchen.</Text>
            </Text>
            <Text style={styles.storyBody}>
              Everyday food choices and regular movement work together to support your fitness goals. <BrandName /> makes it easy to eat right, every single day.
            </Text>
          </View>

          {/* Why protein section */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>💪 Why Protein Matters</Text>
            <View style={styles.proteinCard}>
              <View style={styles.proteinRow}>
                <Text style={styles.proteinIcon}>🏋️</Text>
                <View style={styles.proteinTextBlock}>
                  <Text style={styles.proteinLabel}>Builds Muscle</Text>
                  <Text style={styles.proteinDesc}>Protein is the raw material your muscles use to repair and grow after every workout.</Text>
                </View>
              </View>
              <View style={styles.divider} />
              <View style={styles.proteinRow}>
                <Text style={styles.proteinIcon}>🔥</Text>
                <View style={styles.proteinTextBlock}>
                  <Text style={styles.proteinLabel}>Burns Fat</Text>
                  <Text style={styles.proteinDesc}>High-protein meals keep you full longer, reduce cravings, and boost your metabolism.</Text>
                </View>
              </View>
              <View style={styles.divider} />
              <View style={styles.proteinRow}>
                <Text style={styles.proteinIcon}>⚡</Text>
                <View style={styles.proteinTextBlock}>
                  <Text style={styles.proteinLabel}>Sustains Energy</Text>
                  <Text style={styles.proteinDesc}>Protein stabilises blood sugar so your energy stays consistent throughout the day.</Text>
                </View>
              </View>
            </View>
          </View>

          {/* Feature list */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{"✨ What's Inside"}</Text>
            {FEATURES.map((f) => (
              <View key={f.label} style={styles.featureRow}>
                <Text style={styles.featureEmoji}>{f.emoji}</Text>
                <Text style={styles.featureLabel}>{f.label}</Text>
                {f.soon && (
                  <View style={styles.soonBadge}>
                    <Text style={styles.soonText}>SOON</Text>
                  </View>
                )}
              </View>
            ))}
          </View>
        </ScrollView>

        {/* Choose a diet on every app launch, including returning users. */}
          <View style={[styles.footer, { paddingBottom: insets.bottom + 24 }]}>
            <Pressable
              style={styles.buttonWrapper}
              accessibilityRole="button"
              disabled={savingPreference}
              onPress={() => handleDietSelect('veg')}
            >
              <LinearGradient
                colors={themeColor(['#2F8A45', '#155A2B'])}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.button}
              >
                <Text style={styles.buttonText}>Vegetarian</Text>
              </LinearGradient>
            </Pressable>
            <Pressable
              style={styles.buttonWrapper}
              accessibilityRole="button"
              disabled={savingPreference}
              onPress={() => handleDietSelect('nonveg')}
            >
              <LinearGradient
                colors={theme === 'performance' ? ['#1664D9', '#1255BC'] : themeColor(['#A94724', '#742B17'])}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.button}
              >
                <Text style={styles.buttonText}>Non-Vegetarian</Text>
              </LinearGradient>
            </Pressable>
          </View>
      </View>

      {/* Disclaimer Modal */}
      <Modal visible={showDisclaimer} transparent animationType="slide" onRequestClose={() => setShowDisclaimer(false)}>
        <View style={styles.disclaimerOverlay}>
          <View
            style={[
              styles.disclaimerCard,
              { paddingBottom: Math.max(insets.bottom, 16) },
            ]}
          >
            <ScrollView
              showsVerticalScrollIndicator={false}
              style={styles.disclaimerScroll}
              contentContainerStyle={styles.disclaimerScrollContent}
            >
              <Text style={styles.disclaimerEmoji}>🛡️</Text>
              <Text style={styles.disclaimerTitle}>Before You Start</Text>

              <Text style={styles.disclaimerHeading}>Health & Fitness Disclaimer</Text>
              <Text style={styles.disclaimerText}>
                <BrandName /> provides nutritional information and recipe suggestions for educational purposes only. This app is not a substitute for professional medical advice, diagnosis, or treatment. Always consult your physician, dietitian, or qualified healthcare provider before starting any new diet, exercise program, or making changes to your nutrition plan.
              </Text>

              <Text style={styles.disclaimerHeading}>Nutrition Data</Text>
              <Text style={styles.disclaimerText}>
                Nutritional values displayed in the app are estimates derived from third-party databases and AI analysis. Actual values may vary based on ingredients, portion sizes, cooking methods, and product formulations. <BrandName /> does not guarantee the accuracy of any nutritional information.
              </Text>

              <Text style={styles.disclaimerHeading}>Allergens & Dietary Needs</Text>
              <Text style={styles.disclaimerText}>
                While we flag common allergens, we cannot guarantee all allergens are identified. If you have food allergies or intolerances, always verify ingredients carefully. <BrandName /> is not responsible for allergic reactions or adverse health effects.
              </Text>

              <Text style={styles.disclaimerHeading}>AI-Generated Content</Text>
              <Text style={styles.disclaimerText}>
                Recipes, meal plans, and nutritional assessments may be generated using artificial intelligence. AI-generated content should be reviewed for accuracy before use. <BrandName /> is not liable for errors in AI-generated recommendations.
              </Text>

              <Text style={styles.disclaimerHeading}>Your Responsibility</Text>
              <Text style={styles.disclaimerText}>
                By using <BrandName />, you acknowledge that you are solely responsible for your dietary choices and health decisions. Use all information at your own risk.
              </Text>
            </ScrollView>

            <View style={styles.disclaimerActions}>
              {/* Terms checkbox */}
              <TouchableOpacity
                style={styles.checkboxRow}
                onPress={() => setTermsChecked(!termsChecked)}
                activeOpacity={0.7}
              >
                <View style={[styles.checkbox, termsChecked && styles.checkboxChecked]}>
                  {termsChecked && <Text style={styles.checkboxMark}>✓</Text>}
                </View>
                <Text style={styles.checkboxLabel}>
                  I have read and agree to the{' '}
                  <Text
                    style={styles.linkText}
                    onPress={() => Linking.openURL('https://www.apple.com/legal/internet-services/itunes/dev/stdeula/')}
                  >
                    Terms of Service
                  </Text>
                  {', '}
                  <Text style={styles.linkText} onPress={() => router.push('/screens/ThirdPartyContentTermsScreen')}>
                    Third-Party Content Terms
                  </Text>
                  {', and '}
                  <Text
                    style={styles.linkText}
                    onPress={() => Linking.openURL('https://www.spicestrong.app/privacy.html')}
                  >
                    Privacy Policy
                  </Text>
                </Text>
              </TouchableOpacity>

              {/* Accept button */}
              <TouchableOpacity
                style={[styles.acceptBtn, !termsChecked && styles.acceptBtnDisabled]}
                onPress={handleAccept}
                disabled={!termsChecked || savingPreference}
                activeOpacity={0.85}
              >
                <LinearGradient
                  colors={theme === 'performance' ? (termsChecked ? ['#1664D9', '#1255BC'] : ['#65758A', '#526175']) : themeColor(termsChecked ? ['#A94724', '#742B17'] : ['#555', '#444'])}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.acceptBtnGradient}
                >
                  <Text style={styles.acceptBtnText}>I Agree & Continue</Text>
                </LinearGradient>
              </TouchableOpacity>

              {/* Cancel */}
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowDisclaimer(false)} activeOpacity={0.75}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  background: { flex: 1 },
  androidBackground: {
    backgroundColor: '#0D0B09',
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.72)',
  },
  scroll: {
    paddingHorizontal: 24,
  },

  // Logo
  logoBlock: {
    alignItems: 'center',
    marginBottom: 28,
  },
  titleRow: {
    fontFamily: Typography.fontFamily,
    fontSize: Typography.pageTitle,
  },
  titleSpice: {
    fontFamily: Typography.fontFamily,
    fontSize: Typography.pageTitle,
    color: '#8F3A1F',
  },
  titleStrong: {
    fontFamily: Typography.fontFamily,
    fontSize: Typography.pageTitle,
    color: '#F5ECD7',
  },
  tagline: { fontFamily: Typography.fontFamily,
    fontSize: Typography.caption,
    color: 'rgba(255,255,255,0.70)',
    letterSpacing: 3.5,
    fontWeight: '600',
    marginTop: 10,
    textAlign: 'center',
  },

  // Story card
  storyCard: {
    backgroundColor: 'rgba(143,58,31,0.14)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(143,58,31,0.30)',
    padding: 20,
    marginBottom: 28,
  },
  storyHeadline: {
    fontSize: 22,
    fontWeight: '700',
    color: '#FFFFFF',
    fontFamily: Typography.fontFamily,
    marginBottom: 10,
    lineHeight: 30,
  },
  storyHighlight: {
    color: '#8F3A1F',
    fontFamily: Typography.fontFamily,
  },
  storyBody: { fontFamily: Typography.fontFamily,
    fontSize: Typography.label,
    color: 'rgba(255,255,255,0.78)',
    lineHeight: 22,
  },

  // Sections
  section: {
    marginBottom: 28,
  },
  sectionTitle: { fontFamily: Typography.fontFamily,
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.5,
    marginBottom: 14,
    textTransform: 'uppercase',
  },

  // Protein card
  proteinCard: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    paddingHorizontal: 18,
    paddingVertical: 4,
  },
  proteinRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 16,
    gap: 14,
  },
  proteinIcon: { fontFamily: Typography.fontFamily,
    fontSize: 28,
    marginTop: 2,
  },
  proteinTextBlock: {
    flex: 1,
  },
  proteinLabel: { fontFamily: Typography.fontFamily,
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 4,
  },
  proteinDesc: { fontFamily: Typography.fontFamily,
    fontSize: 13,
    color: 'rgba(255,255,255,0.65)',
    lineHeight: 19,
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.07)',
  },

  // Feature list
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginBottom: 8,
    gap: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  featureEmoji: {
    fontSize: 22,
  },
  featureLabel: { fontFamily: Typography.fontFamily,
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  soonBadge: {
    backgroundColor: 'rgba(143,58,31,0.25)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: 'rgba(143,58,31,0.5)',
  },
  soonText: { fontFamily: Typography.fontFamily,
    fontSize: 10,
    fontWeight: '700',
    color: '#8F3A1F',
    letterSpacing: 1,
  },

  // Footer CTA
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 24,
    paddingTop: 16,
    backgroundColor: 'rgba(0,0,0,0.5)',
    gap: 10,
  },
  buttonWrapper: {
    shadowColor: '#8F3A1F',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.5,
    shadowRadius: 16,
    ...(Platform.OS === 'android' && { elevation: 8 }),
  },
  button: {
    height: 60,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontFamily: Typography.fontFamily,
    color: '#fff',
    fontSize: Typography.cardTitle,
    fontWeight: '600',
    letterSpacing: 0.5,
  },

  // Disclaimer Modal
  disclaimerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.85)',
    justifyContent: 'flex-end',
  },
  disclaimerCard: {
    backgroundColor: '#1A1A1A',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 24,
    paddingTop: 24,
    maxHeight: '90%',
  },
  disclaimerScroll: {
    flexShrink: 1,
  },
  disclaimerScrollContent: {
    paddingBottom: 20,
  },
  disclaimerActions: {
    backgroundColor: '#1A1A1A',
    borderTopColor: 'rgba(255,255,255,0.08)',
    borderTopWidth: 1,
    paddingTop: 14,
  },
  disclaimerEmoji: { fontSize: 40, textAlign: 'center', marginBottom: 8 },
  disclaimerTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#FFFFFF',
    textAlign: 'center',
    fontFamily: Typography.fontFamily,
    marginBottom: 20,
  },
  disclaimerHeading: { fontFamily: Typography.fontFamily,
    fontSize: Typography.label,
    fontWeight: '700',
    color: '#8F3A1F',
    marginTop: 16,
    marginBottom: 6,
  },
  disclaimerText: { fontFamily: Typography.fontFamily,
    fontSize: 13,
    color: 'rgba(255,255,255,0.70)',
    lineHeight: 20,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 10,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.40)',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  checkboxChecked: {
    backgroundColor: '#8F3A1F',
    borderColor: '#8F3A1F',
  },
  checkboxMark: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.label, fontWeight: '700' },
  checkboxLabel: { fontFamily: Typography.fontFamily,
    flex: 1,
    fontSize: 13,
    color: 'rgba(255,255,255,0.70)',
    lineHeight: 20,
  },
  linkText: { fontFamily: Typography.fontFamily,
    color: '#8F3A1F',
    textDecorationLine: 'underline' as const,
    fontWeight: '700',
  },
  acceptBtn: {
    borderRadius: 16,
    overflow: 'hidden',
  },
  acceptBtnDisabled: {
    opacity: 0.5,
  },
  acceptBtnGradient: {
    paddingVertical: 16,
    alignItems: 'center',
    borderRadius: 16,
  },
  acceptBtnText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.body, fontWeight: '600' },
  cancelBtn: { paddingVertical: 12, alignItems: 'center' },
  cancelBtnText: { fontFamily: Typography.fontFamily, color: 'rgba(255,255,255,0.35)', fontSize: 13, fontWeight: '600' },

  // Returning user modal
  returnOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.70)',
    justifyContent: 'flex-end',
  },
  returnCard: {
    backgroundColor: '#1A1209',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    paddingHorizontal: 24,
    paddingTop: 20,
    borderTopWidth: 1,
    borderColor: 'rgba(143,58,31,0.30)',
    alignItems: 'center',
  },
  returnHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.18)',
    marginBottom: 20,
  },
  returnEmoji: {
    fontSize: 52,
    marginBottom: 12,
  },
  returnTitle: {
    fontFamily: Typography.fontFamily,
    fontSize: Typography.pageTitle,
    fontWeight: '700',
    color: '#F5ECD7',
    marginBottom: 10,
    textAlign: 'center',
  },
  returnSubtitle: { fontFamily: Typography.fontFamily,
    fontSize: 15,
    color: 'rgba(255,255,255,0.65)',
    lineHeight: 22,
    textAlign: 'center',
    marginBottom: 28,
    paddingHorizontal: 8,
  },
  returnHighlight: { fontFamily: Typography.fontFamily,
    color: '#E8A87C',
    fontWeight: '700',
  },
  continueBtn: {
    width: '100%',
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 12,
    shadowColor: '#8F3A1F',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 12,
  },
  continueBtnGradient: {
    height: 60,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
  },
  continueBtnText: { fontFamily: Typography.fontFamily,
    color: '#FFFFFF',
    fontSize: Typography.cardTitle,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  resetBtn: {
    paddingVertical: 16,
    alignItems: 'center',
    width: '100%',
  },
  resetBtnText: { fontFamily: Typography.fontFamily,
    color: 'rgba(255,255,255,0.40)',
    fontSize: Typography.label,
    fontWeight: '600',
  },
});

// Share the original palette with themed component styles.
const baseStyles = styles;
