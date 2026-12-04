import { Typography } from '@/src/theme/typography';
import { SPICE_COACH_ENABLED } from '@/src/config/releaseFeatures';
import { BrandLockup, BrandName } from '@/components/BrandName';
import { useThemedStyles, useAppThemeColor, useAppTheme } from '@/src/theme/AppTheme';
import { cardDepth, cardAccent } from '@/src/theme/cardDepth';
/**
 * ProfileMenu.tsx
 * Full-screen left slide-out drawer menu (like Oura app).
 * Profile icon in top-right opens the drawer from the left.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Alert,
  Dimensions,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import PaywallModal from './PaywallModal';
import SubscriptionDetailsModal from './SubscriptionDetailsModal';
import { type LimitCheck } from '../services/subscriptionService';
import { getProSubscription, identifySignedInPurchaser, type ProSubscription } from '@/services/purchaseService';
import { supabase } from '@/services/supabase';
import { signOut } from '@/services/authService';
import type { User } from '@supabase/supabase-js';

const ORANGE = '#8F3A1F';
const BG = '#0D0B09';
const SURFACE = 'rgba(248,241,232,0.08)';
const BORDER = 'rgba(248,241,232,0.12)';
const DRAWER_WIDTH = Dimensions.get('window').width * 0.68;

interface MenuItem {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  badge?: boolean;
}

interface MenuSection {
  title?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  items: MenuItem[];
}

export function ProfileMenu({ iconSize = 28, buttonSize = 36 }: { iconSize?: number; buttonSize?: number }) {
  const themeColor = useAppThemeColor();
  const styles = useThemedStyles(baseStyles);
  const { theme } = useAppTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [proSubscription, setProSubscription] = useState<ProSubscription | null>();
  const [accountUser, setAccountUser] = useState<User | null>(null);
  const loggingOut = useRef(false);
  useEffect(() => {
    let active = true; let changed = false;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => { changed = true; if (active) setAccountUser(session?.user ?? null); });
    void supabase.auth.getSession().then(({ data }) => { if (active && !changed) setAccountUser(data.session?.user ?? null); }).catch(() => {});
    return () => { active = false; subscription.unsubscribe(); };
  }, []);
  useEffect(() => {
    if (!open) return;
    let current = true;
    void getProSubscription().then(subscription => {
      if (current) setProSubscription(subscription);
    });
    return () => { current = false; };
  }, [open, accountUser?.id]);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const toggleGroup = (title: string) => setExpandedGroups(current => ({ ...current, [title]: !current[title] }));
  const slideAnim = useRef(new Animated.Value(-DRAWER_WIDTH)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  const openMenu = () => {
    setProSubscription(undefined);
    setOpen(true);
    Animated.parallel([
      Animated.spring(slideAnim, { toValue: 0, useNativeDriver: true, tension: 65, friction: 11 }),
      Animated.timing(fadeAnim, { toValue: 1, duration: 200, useNativeDriver: true }),
    ]).start();
  };

  const closeMenu = useCallback((onClosed?: () => void) => {
    Animated.parallel([
      Animated.timing(slideAnim, { toValue: -DRAWER_WIDTH, duration: 200, useNativeDriver: true }),
      Animated.timing(fadeAnim, { toValue: 0, duration: 200, useNativeDriver: true }),
    ]).start(() => {
      setOpen(false);
      onClosed?.();
    });
  }, [slideAnim, fadeAnim]);

  // ── Handlers ──
  const handleMealPlan = () => closeMenu(() => router.push('/screens/MealPlanScreen'));


  const handleDietary = () => closeMenu(() => router.push('/screens/DietaryRestrictionsScreen'));
  const handleScanGrocery = () => closeMenu(() => router.push('/screens/ScanFridgeScreen'));
  const handleMyPantry = () => closeMenu(() => router.push('/screens/MyPantryScreen'));
  const handleAutoMealPlan = () => closeMenu(() => router.push('/screens/AutoMealPlanScreen'));
  const [paywallVisible, setPaywallVisible] = useState(false);
  const [subscriptionDetailsVisible, setSubscriptionDetailsVisible] = useState(false);
  const handleSubscription = () => closeMenu(async () => {
    try {
      await identifySignedInPurchaser();
      const subscription = await getProSubscription();
      if (subscription === null) {
        setPaywallVisible(true);
      } else if (!subscription) {
        Alert.alert('Could not check subscription', 'Please try again in a moment.');
      } else {
        setSubscriptionDetailsVisible(true);
      }
    } catch {
      Alert.alert('Could not check subscription', 'Please try again in a moment.');
    }
  });
  let subscriptionLabel = 'Subscription';
  if (proSubscription === null) subscriptionLabel = 'Upgrade to Pro';
  if (proSubscription) subscriptionLabel = 'Manage Subscription';
  const handleRecipes = () => closeMenu(() => router.push('/screens/ProteinSelectionScreen'));
  const handleFitnessProfile = () => closeMenu(() => router.push('/screens/FitnessProfileScreen'));
  const handleBodyMeasurements = () => closeMenu(() => router.push({ pathname: '/screens/BodyCheckInScreen', params: { mode: 'profile' } }));
  const handleBodyScan = () => closeMenu(() => router.push('/screens/BodyScanScreen'));
  const handleScanLabel = () => closeMenu(() => router.push('/screens/ScanLabelScreen'));
  const handleProgressReport = () => closeMenu(() => router.push('/screens/ProgressReportScreen'));
  const handleSpiceCoach = () => closeMenu(() => router.push('/screens/SpiceCoachScreen'));
  const handleFoodOrder = () => closeMenu(() => router.push('/screens/FoodOrderScreen'));
  const handleLogout = () => closeMenu(() => {
    if (loggingOut.current) return;
    loggingOut.current = true;
    void signOut().catch(() => Alert.alert('Could not log out', 'Please try again.')).finally(() => { loggingOut.current = false; });
  });

  const SECTIONS: MenuSection[] = [
    {
      title: 'My Profile',
      icon: 'person-circle-outline',
      items: [
        { icon: 'body-outline', label: 'Fitness Goals', onPress: handleFitnessProfile },
        { icon: 'resize-outline', label: 'Body Measurements', onPress: handleBodyMeasurements },
        { icon: 'scan-outline', label: 'AI Body Scan 360', onPress: handleBodyScan },
        { icon: 'stats-chart-outline', label: 'Progress Report', onPress: handleProgressReport },
        { icon: 'leaf-outline', label: 'Dietary Choices', onPress: handleDietary },
        { icon: 'settings-outline', label: 'App Preferences', onPress: () => closeMenu(() => router.push('/screens/PreferencesScreen')) },
      ],
    },
    {
      items: [
        { icon: 'restaurant-outline', label: 'Recipes', onPress: handleRecipes },
        { icon: 'calendar-outline', label: 'Cal Tracker', onPress: handleMealPlan },
        { icon: 'sparkles-outline', label: 'Meal Planner', onPress: handleAutoMealPlan },
        { icon: 'fitness-outline', label: 'Workout Planner', onPress: () => closeMenu(() => router.push('/screens/WorkoutPlannerScreen')) },
      ],
    },
    {
      title: 'Smart Tools',
      icon: 'construct-outline',
      items: [
        { icon: 'barcode-outline', label: 'Scan Label', onPress: handleScanLabel },
        { icon: 'restaurant-outline', label: 'Eat Out Smart', onPress: handleFoodOrder },
      ],
    },
    {
      items: [
        { icon: 'basket-outline', label: 'My Pantry', onPress: handleMyPantry },
        { icon: 'star-outline', label: subscriptionLabel, onPress: handleSubscription },
        ...(SPICE_COACH_ENABLED ? [{ icon: 'sparkles-outline' as const, label: 'Spice Coach', onPress: handleSpiceCoach }] : []),
        { icon: 'log-out-outline', label: 'Logout', onPress: handleLogout },
      ],
    },
  ];

  return (
    <>
      {/* Hamburger menu button (top-left) */}
      <TouchableOpacity
        style={styles.iconBtn}
        accessibilityRole="button"
        accessibilityLabel="Open menu"
        onPress={openMenu}
        activeOpacity={0.75}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <View style={[styles.hamburger, { width: buttonSize, height: buttonSize }]}>
          <Ionicons name="menu" size={iconSize} color={themeColor("#FFFFFF")} style={{ transform: [{ scaleY: iconSize > 28 ? 1.15 : 1 }] }} />
        </View>
      </TouchableOpacity>

      {/* Drawer modal */}
      <Modal
        visible={open}
        transparent
        animationType="none"
        onRequestClose={() => closeMenu()}
        statusBarTranslucent
      >
        {/* Backdrop */}
        <Pressable style={styles.backdrop} onPress={() => closeMenu()}>
          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: themeColor('rgba(0,0,0,0.5)'), opacity: fadeAnim }]} />
        </Pressable>

        {/* Drawer */}
        <Animated.View
          style={[styles.drawer, { transform: [{ translateX: slideAnim }], paddingTop: insets.top }]}
        >
          {/* Header */}
          <View style={styles.drawerHeader}>
            <View style={{ flex: 1, gap: 12, paddingBottom: accountUser ? 12 : 0 }}>
              <BrandLockup />
              {accountUser && <Text numberOfLines={2} style={{ fontFamily: Typography.fontFamily, color: themeColor('#F8F1E8'), fontSize: Typography.body, fontWeight: '600', lineHeight: 22 }}>{accountUser.user_metadata?.full_name || accountUser.user_metadata?.name || accountUser.email || 'SpiceStrong member'}</Text>}
            </View>
            <TouchableOpacity onPress={() => closeMenu()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Ionicons name="close" size={24} color={themeColor("rgba(255,255,255,0.50)")} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.drawerScroll} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
            {SECTIONS.map((section, sIdx) => (
              <View key={sIdx} style={[styles.section, cardDepth(theme), { marginHorizontal: 12, marginTop: 12, backgroundColor: themeColor(SURFACE) }]}>
                {section.title && (
                  <TouchableOpacity
                    style={styles.menuItem}
                    onPress={() => toggleGroup(section.title!)}
                    activeOpacity={0.65}
                    accessibilityRole="button"
                    accessibilityLabel={section.title}
                    accessibilityState={{ expanded: !!expandedGroups[section.title] }}
                  >
                    <Ionicons name={section.icon!} size={22} color={themeColor(ORANGE)} />
                    <Text style={styles.menuLabel}>{section.title}</Text>
                    <Ionicons name={expandedGroups[section.title] ? 'chevron-up' : 'chevron-down'} size={18} color={themeColor('rgba(255,255,255,0.55)')} />
                  </TouchableOpacity>
                )}
                {(!section.title || expandedGroups[section.title]) && section.items.map((item) => (
                  <TouchableOpacity
                    key={item.label}
                    style={[styles.menuItem, section.title && styles.submenuItem]}
                    accessibilityRole="button"
                    onPress={item.onPress}
                    activeOpacity={0.65}
                  >
                    <Ionicons name={item.icon} size={22} color={themeColor("rgba(255,255,255,0.55)")} />
                    <Text style={styles.menuLabel}>{item.label}</Text>
                    {item.badge && <View style={[styles.badge, { backgroundColor: cardAccent(theme) }]} />}
                  </TouchableOpacity>
                ))}
              </View>
            ))}
          </ScrollView>

          {/* Footer */}
          <View style={[styles.drawerFooter, { paddingBottom: insets.bottom + 12 }]}>
            <Text style={styles.footerText}><BrandName /> v1.0</Text>
          </View>
        </Animated.View>
      </Modal>
      <PaywallModal
        visible={paywallVisible}
        onClose={() => setPaywallVisible(false)}
        limitCheck={{ allowed: false, used: 0, limit: 0, remaining: 0, premium: false, featureLabel: 'Premium Features', freeLabel: 'free plan' } as LimitCheck}
        onUpgrade={() => setPaywallVisible(false)}
      />
      <SubscriptionDetailsModal visible={subscriptionDetailsVisible} onClose={() => setSubscriptionDetailsVisible(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  iconBtn: {
    zIndex: 100,
  },
  hamburger: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  drawer: {
    position: 'absolute',
    top: 0,
    left: 0,
    bottom: 0,
    width: DRAWER_WIDTH,
    backgroundColor: BG,
    borderRightWidth: 1,
    borderRightColor: BORDER,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 20, shadowOffset: { width: 10, height: 0 } },
      android: { elevation: 20 },
    }),
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingVertical: 20,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  drawerLogo: {
    fontSize: 24,
    fontWeight: '800',
    color: ORANGE,
    fontFamily: Typography.fontFamily,
  },
  drawerScroll: {
    flex: 1,
  },
  section: {
    paddingTop: 0,
  },
  sectionTitle: { fontFamily: Typography.fontFamily,
    fontSize: 11,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.30)',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 8,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    minHeight: 44,
    paddingHorizontal: 16,
    marginHorizontal: 0,
    marginVertical: 0,
    borderRadius: 6,
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderColor: 'rgba(248,241,232,0.08)',
    gap: 16,
  },
  submenuItem: {
    marginLeft: 30,
    paddingVertical: 10,
    backgroundColor: 'transparent',
  },
  menuLabel: { fontFamily: Typography.fontFamily,
    flex: 1,
    fontSize: Typography.body,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  badge: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#3B82F6',
  },
  drawerFooter: {
    borderTopWidth: 1,
    borderTopColor: BORDER,
    paddingHorizontal: 24,
    paddingTop: 12,
  },
  footerText: { fontFamily: Typography.fontFamily,
    fontSize: Typography.caption,
    color: 'rgba(255,255,255,0.20)',
  },
});

// Share the original palette with themed component styles.
const baseStyles = styles;
