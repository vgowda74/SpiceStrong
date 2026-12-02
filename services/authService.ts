import { clearProgressPhotos } from './progressPhotoService';
import { AppState } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from './supabase';
import { confirmOnboardingSignIn } from './onboardingSignInIntent';

export const AUTH_REDIRECT_URL = 'spicestrong://auth/callback';
export type SignInProvider = 'apple' | 'google';
let signingIn = false;
let lastExchange: { code: string; promise: Promise<void> } | undefined;

// The browser completion and Router callback can both receive the same code.
export function completeSignIn(url: string): Promise<void> {
  const callback = new URL(url);
  if (`${callback.protocol}//${callback.host}${callback.pathname}` !== AUTH_REDIRECT_URL) return Promise.reject(new Error('Invalid sign-in callback.'));
  if (callback.searchParams.has('error')) return Promise.reject(new Error('Sign-in was not completed. Please try again.'));
  const code = callback.searchParams.get('code');
  if (!code) return Promise.reject(new Error('Sign-in response was incomplete. Please try again.'));
  if (lastExchange?.code === code) return lastExchange.promise;
  const promise = (async () => {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error || !data.session) throw new Error('Unable to finish sign-in. Please try again.');
    confirmOnboardingSignIn(data.session.user.id);
  })();
  lastExchange = { code, promise };
  // Release the authorization code after the callback race has passed.
  void promise.finally(() => setTimeout(() => { if (lastExchange?.code === code) lastExchange = undefined; }, 30000)).catch(() => {});
  return promise;
}

export async function signIn(provider: SignInProvider, options: { fresh?: boolean } = {}): Promise<boolean> {
  if (signingIn) return false;
  signingIn = true;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_ANON_KEY }, signal: controller.signal });
      if (!response.ok) throw new Error('Sign-in is unavailable. Please try again later.');
      const settings = await response.json();
      if (!settings.external?.[provider]) throw new Error(`${provider === 'apple' ? 'Apple' : 'Google'} sign-in is not available yet. Please try again later.`);
    } finally { clearTimeout(timeout); }
    const { data, error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: AUTH_REDIRECT_URL, skipBrowserRedirect: true,
      ...(options.fresh && provider === 'google' ? { queryParams: { prompt: 'select_account' } } : {}) } });
    if (error || !data.url) throw new Error(`${provider === 'apple' ? 'Apple' : 'Google'} sign-in is unavailable. Please try again later.`);
    const result = await WebBrowser.openAuthSessionAsync(data.url, AUTH_REDIRECT_URL, { preferEphemeralSession: options.fresh ?? false });
    if (result.type !== 'success') return false;
    await completeSignIn(result.url);
    return true;
  } finally { signingIn = false; }
}

export async function signOut() {
  await clearProgressPhotos();
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) throw new Error('Could not log out. Please try again.');
}

export function startAuthRefresh() {
  if (AppState.currentState === 'active') supabase.auth.startAutoRefresh();
  const listener = AppState.addEventListener('change', state => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
  return () => { listener.remove(); supabase.auth.stopAutoRefresh(); };
}
