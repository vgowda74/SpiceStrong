# Apple and Google sign-in setup

Source implementation uses Supabase OAuth in the system authentication browser, PKCE, and the existing `spicestrong` URL scheme. It adds no native dependency. This is browser-based Apple sign-in, not the native Apple Authentication sheet. Existing development clients with this scheme and expo-web-browser can load the UI without a new native build.

## Required external configuration

1. Supabase Auth → URL Configuration: allow the exact redirect `spicestrong://auth/callback`.
2. Google Cloud: configure the OAuth consent screen and a Web OAuth client. Register the Supabase project's HTTPS `/auth/v1/callback` URL as an authorized redirect. Configure the client ID and secret in Supabase's Google provider settings. Testing-mode applications need permitted test users; public rollout needs the appropriate publishing/verification configuration.
3. Apple Developer: configure Sign in with Apple for the relevant App ID and a Services ID for browser OAuth. Register the Supabase domain and HTTPS `/auth/v1/callback` return URL. Configure the Services ID and generated client secret in Supabase's Apple provider settings. Keep signing keys on the backend, not in Expo public environment variables. Apple OAuth secrets expire and require rotation (see official provider documentation).
4. Enable each provider after configuration. No client secret, refresh token, or callback URL containing an authorization code should be logged or pasted into chat.

Only source has been implemented; provider setup, return-flow verification on physical iOS/Android devices, and session persistence/expiry tests remain required. Credentials have not been assumed configured. OAuth cancellation returns to the sign-in screen. Callback code exchange is shared by the browser result and cold-start Router route to prevent duplicate exchanges.

The project's public Auth settings initially reported both providers disabled. The user subsequently configured Google and Apple and confirmed successful sign-in with each on their iPhone. The app checks provider availability before opening the authentication browser.

## Current scope and release work

- App access now requires a Supabase session. Root protected routes cover the main screens, legacy tabs, landing entry, and modal. The public auth stack hosts only the first-run introduction, terms, sign-in, and OAuth callback. Logout removes protected navigation history; the menu only offers Logout below Upgrade to Pro.
- Introduction completion and versioned terms acceptance are stored separately from auth state. They persist across logout on this device; reinstalling or clearing storage may show them again. A terms-version change requires renewed acceptance.
- A signed-in name is shown below the menu logo, with email/member fallback. Apple may not provide a display name through browser OAuth; do not invent one.
- Successful sign-in returns directly to the app without a signed-in confirmation page. Meals/preferences remain local to the device and are explicitly described as such. Account-specific data isolation, cloud sync, billing identity linking, and account deletion are not implemented by this change.
- Before public release with account creation, implement an authenticated account-deletion flow, including Apple token revocation where applicable, update privacy disclosures for account data, verify provider button branding, and review user-scoped database policies. Authentication alone does not migrate device data or enforce account-level quotas.
- The Supabase client now persists the auth session using AsyncStorage and refreshes it only while the app is active. Follow the platform threat model when deciding whether to migrate token storage to native secure storage in a later build.

References:
- https://supabase.com/docs/guides/auth/native-mobile-deep-linking
- https://supabase.com/docs/guides/auth/social-sign-in/auth-google
- https://supabase.com/docs/guides/auth/social-sign-in/auth-apple
