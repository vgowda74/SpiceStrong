# Release announcements

Source implementation only; deployment and delivery verification are still required.

1. Apply `202611110001_release_push.sql` to Supabase.
2. Configure a strong server-only `RELEASE_PUSH_SECRET`. Optionally configure `EXPO_ACCESS_TOKEN` if Expo enhanced push security is enabled. Never use public Expo environment variables for either secret.
3. Deploy `announce-release` with normal Supabase JWT verification. Trusted release tooling supplies its server authorization plus `x-release-secret`.
4. Configure Apple push credentials in EAS and build the app with the `expo-notifications` plugin. Existing installs need this new build and must open it once with notifications allowed to register.
5. Verify receipt of a test push on a physical iPhone, including a tap from a closed app.
6. Once a release is public in the US App Store, invoke the function with JSON `{ "version": "1.0.12" }`. Repeat while `remaining` is greater than zero. This is an explicit release-tooling action, not an automatic App Store watcher.

The sender claims each version/token pair before sending to prevent duplicate announcements. `accepted` means accepted by Expo, not delivered by Apple. `failed`, `unknown`, and pending claims require operator review; they are deliberately not automatically retried. A production receipt-processing job is still needed to retrieve Expo receipts, retire invalid tokens reported asynchronously, and monitor final delivery errors. The initial query uses Supabase's configured REST row limit; larger audiences require paginated recipient queries before enabling broadcasts at that scale.

No announcement has been sent by this implementation task.
