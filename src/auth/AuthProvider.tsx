import { clearBodyPhotos } from '@/services/bodyPhotoFiles';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert } from 'react-native';
import { offerDeviceImport } from '@/services/importDeviceData';
import type { Session } from '@supabase/supabase-js';
import React, { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from '@/services/supabase';

const INTRO_KEY = 'spicestrong_feature_intro_seen';
const TERMS_KEY = 'spicestrong_terms_accepted_version';
const TERMS_VERSION = '2026-11-17-workout-video-terms';
interface AuthState {
  ready: boolean;
  session: Session | null;
  introSeen: boolean;
  termsAccepted: boolean;
  finishIntro: () => Promise<void>;
  acceptTerms: () => Promise<void>;
}
const AuthContext = createContext<AuthState | null>(null);
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [introSeen, setIntroSeen] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  useEffect(() => {
    let active = true; let sessionChanged = false;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, value) => {
      sessionChanged = true;
      if (_event === 'SIGNED_OUT' || (_event === 'INITIAL_SESSION' && !value)) {
        void import('@/components/MealReminderPreferences').then(m => m.restoreMealReminders()).catch(() => {});
        void clearBodyPhotos().catch(() => {});
        void import('@/services/nutritionWidgetService').then(m => m.clearNutritionWidget()).catch(() => {});
      }
      if (active) setSession(value);
    });
    void Promise.all([
      supabase.auth.getSession().then(({ data }) => { if (active && !sessionChanged) setSession(data.session); }).catch(() => { if (active && !sessionChanged) setSession(null); }),
      AsyncStorage.multiGet([INTRO_KEY, TERMS_KEY]).then(values => {
        if (active) {
          // Replay the tour once per development reload, without clearing saved data.
          // finishIntro still completes it in memory so navigation cannot loop.
          setIntroSeen(!__DEV__ && values[0][1] === '1');
          setTermsAccepted(values[1][1] === TERMS_VERSION);
        }
      }).catch(() => {}),
    ]).finally(() => { if (active) setReady(true); });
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
  return <AuthContext.Provider value={{ ready: ready && (!userId || prepared === userId), session, introSeen, termsAccepted, finishIntro, acceptTerms }}>{children}</AuthContext.Provider>;
}
export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider is required');
  return value;
}
