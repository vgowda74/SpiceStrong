import { clearProgressPhotos } from '@/services/progressPhotoService';
import { clearWorkoutReportFiles } from '@/services/workoutReportFiles';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, AppState, Platform } from 'react-native';
import { observeAuthRefresh } from './authRefreshLifecycle';
import { offerDeviceImport } from '@/services/importDeviceData';
import type { Session } from '@supabase/supabase-js';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from '@/services/supabase';

const INTRO_KEY = 'spicestrong_feature_intro_seen';
const ONBOARDING_KEY = 'spicestrong_onboarding_completed_v1';
const TERMS_KEY = 'spicestrong_terms_accepted_version';
const TERMS_VERSION = '2026-11-17-workout-video-terms';
interface AuthState {
  ready: boolean;
  session: Session | null;
  introSeen: boolean;
  termsAccepted: boolean;
  onboardingStarted: boolean;
  onboardingComplete: boolean;
  startOnboarding: () => void;
  finishOnboarding: () => Promise<void>;
  finishIntro: () => Promise<void>;
  skipDevelopmentOnboarding: () => void;
  acceptTerms: () => Promise<void>;
}
const AuthContext = createContext<AuthState | null>(null);
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [photoCleanupPending, setPhotoCleanupPending] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [introSeen, setIntroSeen] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [onboardingStarted, setOnboardingStarted] = useState(false);
  const [onboardingComplete, setOnboardingComplete] = useState(false);
  const [developmentOnboardingSkipped, setDevelopmentOnboardingSkipped] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    return observeAuthRefresh(AppState, supabase.auth, () => {
      if (__DEV__) console.warn('[Auth] Could not update session refresh. It will retry on the next app-state change.');
    });
  }, []);
  useEffect(() => {
    let active = true; let sessionChanged = false; let savedOnboardingComplete = false;
    let observedOwner: string | null | undefined;
    let authRevision = 0;
    let photoCleanup = Promise.resolve();
    const applySession = (value: Session | null, signedOut = false) => {
      const nextOwner = value?.user.id ?? null;
      const firstSession = observedOwner === undefined;
      const ownerChanged = observedOwner != null && observedOwner !== nextOwner;
      const clearPhotos = signedOut || ownerChanged || (observedOwner === undefined && !nextOwner);
      observedOwner = nextOwner;
      const revision = ++authRevision;
      if (clearPhotos) {
        // Hide the previous account immediately. Publish the next account only
        // after cleanup, serialized with any old photo index read/write.
        if (active) { setSession(null); setPhotoCleanupPending(true); }
        photoCleanup = photoCleanup.then(async () => {
          await clearProgressPhotos().catch(() => {});
          await clearWorkoutReportFiles().catch(() => {});
        }).catch(() => {});
      } else if (firstSession) {
        // A previous process may have ended while a native recipient was still
        // reading an export. Do not carry those private files into a new visit.
        photoCleanup = photoCleanup.then(() => clearWorkoutReportFiles()).catch(() => {});
      }
      void photoCleanup.then(() => {
        if (active && revision === authRevision) {
          setSession(value);
          setPhotoCleanupPending(false);
        }
      });
    };
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, value) => {
      sessionChanged = true;
      if (_event === 'SIGNED_OUT' || (_event === 'INITIAL_SESSION' && !value)) {
        void import('@/components/MealReminderPreferences').then(m => m.restoreMealReminders()).catch(() => {});
        void import('@/services/nutritionWidgetService').then(m => m.clearNutritionWidget()).catch(() => {});
      }
      if (_event === 'SIGNED_OUT') {
        setOnboardingStarted(false);
      }
      applySession(value, _event === 'SIGNED_OUT');
    });
    void Promise.all([
      supabase.auth.getSession().then(({ data }) => { if (active && !sessionChanged) applySession(data.session); }).catch(() => { if (active && !sessionChanged) applySession(null); }),
      AsyncStorage.multiGet([INTRO_KEY, TERMS_KEY, ONBOARDING_KEY]).then(values => {
        if (active) {
          // Replay the tour once per development reload, without clearing saved data.
          // finishIntro still completes it in memory so navigation cannot loop.
          setIntroSeen(!__DEV__ && values[0][1] === '1');
          setTermsAccepted(values[1][1] === TERMS_VERSION);
          savedOnboardingComplete = values[2][1] === '1';
          setOnboardingComplete(!__DEV__ && values[2][1] === '1');
        }
      }).catch(() => {}),
    ]).then(async () => {
      if (__DEV__ || savedOnboardingComplete) return;
      const { getOnboardingDraft } = await import('@/services/onboardingDraftService');
      const draft = await getOnboardingDraft().catch(() => null);
      if (active && draft?.profile && draft.workoutPlans?.length) setOnboardingStarted(true);
    }).catch(() => {}).finally(() => { if (active) setReady(true); });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);
  const userId = session?.user.id;
  const [prepared, setPrepared] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    if (!userId) { setPrepared(null); return; }
    const prepare = async () => {
      try { await offerDeviceImport(userId, session?.user.email ?? 'your signed-in account'); }
      catch { if (active) Alert.alert('Device import incomplete', 'Your original records are still on this device. SpiceStrong will retry the import the next time you open the app.'); }
      if (active) {
        setPrepared(userId);
        void import('@/components/MealReminderPreferences').then(m => m.restoreMealReminders(userId)).catch(() => {});
        void import('@/services/nutritionWidgetService').then(m => m.scheduleNutritionWidgetRefresh()).catch(() => {});
      }
    };
    void prepare();
    return () => { active = false; };
  }, [userId]);
  const finishIntro = async () => { await AsyncStorage.setItem(INTRO_KEY, '1'); setIntroSeen(true); };
  const acceptTerms = async () => { await AsyncStorage.setItem(TERMS_KEY, TERMS_VERSION); setTermsAccepted(true); };
  const startOnboarding = useCallback(() => setOnboardingStarted(true), []);
  const skipDevelopmentOnboarding = useCallback(() => {
    if (!__DEV__) return;
    // Skip only this development replay; do not adopt drafts or persist completion/consent.
    setIntroSeen(true);
    setOnboardingStarted(false);
    setDevelopmentOnboardingSkipped(true);
  }, []);
  const finishOnboarding = useCallback(async () => {
    await AsyncStorage.setItem(ONBOARDING_KEY, '1');
    setOnboardingComplete(true);
  }, []);
  return <AuthContext.Provider value={{ ready: ready && !photoCleanupPending && (!userId || prepared === userId), session, introSeen, termsAccepted, onboardingStarted,
    onboardingComplete: onboardingComplete || (__DEV__ && developmentOnboardingSkipped), startOnboarding, finishOnboarding, finishIntro,
    skipDevelopmentOnboarding, acceptTerms }}>{children}</AuthContext.Provider>;
}
export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider is required');
  return value;
}
