import { StatusBar } from 'expo-status-bar';
import { AppThemeProvider, useAppTheme } from '../src/theme/AppTheme';
import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { startAuthRefresh } from '../services/authService';

export default function RootLayout() {
  useEffect(() => startAuthRefresh(), []);
  useEffect(() => {
    let mounted = true;
    let stopReleaseListener: (() => void) | undefined;
    import('../services/releasePushService').then(m => {
      if (mounted) stopReleaseListener = m.listenForReleasePushTaps();
    }).catch(() => {});
    const refreshWidget = () => import('../services/nutritionWidgetService')
      .then(m => m.scheduleNutritionWidgetRefresh()).catch(() => {});
    const checkUpdates = () => {
      import('../services/releasePushService').then(m => m.syncReleasePushRegistration()).catch(() => {});
      return import('../services/appUpdateService').then(m => m.checkForAppUpdate()).catch(() => {});
    };
    const widgetListener = AppState.addEventListener('change', state => { if (state === 'active') { refreshWidget(); void checkUpdates(); } });
    // Also catches midnight and timezone changes while the app stays open.
    let widgetDay = new Date().toDateString() + new Date().getTimezoneOffset();
    const widgetTimer = setInterval(() => {
      const nextDay = new Date().toDateString() + new Date().getTimezoneOffset();
      if (AppState.currentState === 'active' && nextDay !== widgetDay) {
        widgetDay = nextDay;
        refreshWidget();
      }
    }, 60000);
    refreshWidget();
    const startupTimer = setTimeout(() => {
      void checkUpdates();
      // Keep first paint free of native-module startup work on Android.
      // Every task is lazy-imported and isolated so a failed integration cannot
      // crash the splash-to-landing transition.
      import('../services/appRatingPromptService')
        .then(({ recordRatingAppSession }) => recordRatingAppSession())
        .catch(() => {});

      import('../services/analyticsService')
        .then(({ trackAppOpen }) => trackAppOpen())
        .catch(() => {});

      import('../services/inAppEventNotificationService')
        .then(({ initializeInAppEventNotifications }) => initializeInAppEventNotifications())
        .catch(() => {});

      import('../services/recipeService')
        .then(({ refreshRecipeCache, syncPendingAIRecipes }) => {
          refreshRecipeCache().catch(() => {});
          syncPendingAIRecipes().catch(() => {});
        })
        .catch(() => {});

      import('../services/firebaseAnalytics')
        .then(({ initFirebaseAnalytics, setFirebaseUserId, setFirebaseUserProperties }) => {
          initFirebaseAnalytics().catch(() => {});
          Promise.all([
            import('../services/adminService').then(({ getDeviceId }) => getDeviceId()),
            import('../services/fitnessProfileService').then(({ getFitnessProfile }) => getFitnessProfile()),
            import('../services/dietaryService').then(({ getDietaryRestrictions }) => getDietaryRestrictions()),
            import('../services/subscriptionService').then(({ isPremium }) => isPremium()),
          ]).then(([deviceId, profile, dietary, isPremium]) => {
            setFirebaseUserId(deviceId).catch(() => {});
            setFirebaseUserProperties({
              fitness_goal: profile?.goal ?? 'unknown',
              dietary_tags: [...(dietary.allergenTags ?? []), ...(dietary.dietaryTags ?? [])].join(',') || 'none',
              subscription: isPremium ? 'premium' : 'free',
              platform: Platform.OS,
            }).catch(() => {});
          }).catch(() => {});
        })
        .catch(() => {});

      if (Platform.OS !== 'android') {
        import('../services/purchaseService')
          .then(({ initPurchases }) => initPurchases())
          .catch(() => {});

        import('../services/imageGenerationService')
          .then(({ generateScanInstrImages }) => generateScanInstrImages())
          .catch(() => {});
        import('../services/imageCacheService')
          .then(({ pruneImageCache }) => pruneImageCache())
          .catch(() => {});
      }
    }, 1200);

    return () => {
      mounted = false;
      stopReleaseListener?.();
      clearTimeout(startupTimer);
      clearInterval(widgetTimer);
      widgetListener.remove();
    };
  }, []);

  return (
    <AppThemeProvider><ThemedStack /></AppThemeProvider>
  );
}

function ThemedStack() {
  const { theme, ready } = useAppTheme();
  if (!ready) return null;
  return <><StatusBar style={theme === 'classic' ? 'light' : 'dark'} /><Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme === 'classic' ? '#0F0F0F' : '#FFFFFF' } }} /></>;
}
