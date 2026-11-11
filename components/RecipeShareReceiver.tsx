import { useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { usePathname, useRouter, useRootNavigationState } from 'expo-router';
import { ShareIntentModule, useShareIntent } from 'expo-share-intent';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '@/src/auth/AuthProvider';
import { normalizeRecipeUrl } from '@/services/socialRecipeImportService';

const PENDING_KEY = 'spicestrong_pending_shared_recipe';

/** Stages a link only; importing/uploading still requires the user's Import tap. */
export function RecipeShareReceiver() {
  const auth = useAuth();
  const router = useRouter();
  const path = usePathname();
  const navigation = useRootNavigationState();
  // Older development builds can keep running until the native receiver is installed.
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntent({
    disabled: !ShareIntentModule, scheme: 'spicestrong', resetOnBackground: false,
  });
  const [pending, setPending] = useState<string | null>(null);
  const handled = useRef(false);
  useEffect(() => { let active = true;
    void AsyncStorage.getItem(PENDING_KEY).then(url => { if (active) setPending(current => current ?? url); }).catch(() => {});
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!hasShareIntent) { handled.current = false; return; }
    if (handled.current) return;
    handled.current = true;
    const raw = shareIntent.webUrl || shareIntent.text?.match(/https?:\/\/[^\s<>"']+/i)?.[0];
    try {
      if (!raw) throw new Error('Please share a public recipe link, rather than a photo or video file.');
      const url = normalizeRecipeUrl(raw.replace(/[.,;!?)\]]+$/, ''));
      // Serialize storage before publishing pending state, so routing cannot race this write.
      void AsyncStorage.setItem(PENDING_KEY, url).then(() => setPending(url)).catch(() => {
        Alert.alert('Could not keep shared link', 'Please copy the link into Social Recipe Import.');
      });
    } catch (error) {
      Alert.alert('Recipe link needed', error instanceof Error ? error.message : 'Please share a public recipe link.');
    }
    resetShareIntent();
  }, [hasShareIntent, shareIntent, resetShareIntent]);
  useEffect(() => {
    if (!pending || !navigation?.key || !auth.ready || !auth.session || !auth.introSeen || !auth.termsAccepted) return;
    if (path.startsWith('/auth')) return; // Complete OAuth/onboarding navigation first.
    router.push({ pathname: '/screens/SocialRecipeImportScreen', params: { sharedUrl: pending, shareId: String(Date.now()) } });
    setPending(null);
    void AsyncStorage.removeItem(PENDING_KEY);
  }, [pending, navigation?.key, auth.ready, auth.session, auth.introSeen, auth.termsAccepted, path, router]);
  return null;
}
