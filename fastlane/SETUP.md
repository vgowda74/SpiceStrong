# SpiceStrong production releases

## Handsfree cloud builds and store submissions

The new cloud commands use EAS for signed builds and Fastlane for production
submission. Existing local Android commands below are still available.

Before a release, regenerate the current screenshots if the UI changed:
`npm install --prefix _internal/store-renderer` then
`node scripts/generate-store-screenshots.cjs` (Node 22 and installed Chrome).
The renderer uses the actual app components, local built-in recipe fixtures,
and native API stubs through React Native Web; these are code-rendered UI
previews, not screenshots captured from devices. The manifest records hashes,
device sizes and this provenance. Production lanes validate RGB PNG dimensions
and hashes, then upload ten light-theme screenshots each for two iPhone sizes
and iPad, plus eight for Android phone. Commit the generated assets when using GitHub Actions.

1. Install Node 22, Ruby 3.3 with Bundler, then run `npm ci` and `bundle install`.
2. Copy `fastlane/.env.example` to the ignored `fastlane/.env`. Set `EXPO_TOKEN`,
   `GOOGLE_PLAY_SERVICE_ACCOUNT`, `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_FILE`,
   and `IOS_RELEASE_NOTES`. Use absolute paths to keys outside this repository.
   Cloud builds do not need the local ANDROID_KEYSTORE_* or ANDROID_VERSION_CODE
   variables: EAS uses existing remote signing credentials and remote versioning.
3. EAS production signing must already be configured for BOTH platforms,
   including iOS extensions. The Expo token must have project access. Production
   app API secrets must exist in the EAS production environment. Builds run
   noninteractively and fail if signing or app configuration requires setup.
4. Give the Google service account production release access to SpiceStrong in
   Play Console. Follow Expo's full app-permission set: View app information,
   Edit and delete draft apps, Release to production, Release apps to testing
   tracks, Manage testing tracks and edit tester lists, and Manage store
   presence (required for screenshots). Admin and financial access are not needed.
   Use an App Store Connect team API key with App Manager access
   to SpiceStrong. A SpiceChef Google key is usable only if separately granted
   SpiceStrong access; Apple keys also need access to this app/team.
5. Complete both store listings, existing screenshots, privacy/age-rating and
   compliance answers, agreements, and Apple review contact/demo access first.
   Existing listing contents are retained; iOS English release notes are updated.

```powershell
# Build and submit both stores sequentially:
npm run release:production
# Or release one platform:
npm run ios:production
npm run android:production
```

iOS uploads the exact new EAS build, submits it for review and sets automatic
release after approval. Android uploads the new AAB to production with completed
status and sends changes for review. Store review still applies; Google Managed
publishing, if enabled, requires publishing approved changes in Play Console.
There is no transaction across stores: iOS may be submitted even if Android fails.
Do not rerun the combined command after a partial failure; resume the failed
platform. The log prints an EAS build ID for this purpose:

```powershell
bundle exec fastlane ios production build_id:YOUR_EAS_BUILD_ID
# If that iOS binary was already uploaded, skip the duplicate upload:
bundle exec fastlane ios production build_id:YOUR_EAS_BUILD_ID skip_upload:true
bundle exec fastlane android production build_id:YOUR_EAS_BUILD_ID
```

If Android already accepted the version code, check Play Console instead of
uploading it again. Apple processing may outlast the submission job; resume with
the same build ID and skip_upload:true after processing completes. Do not run
concurrent local releases. Update app.json's version for each new store version;
EAS increments build numbers automatically.

Android uploads preserve their Google edit ID in `output/google-production-edit.json`
until commit succeeds. If a commit fails because store permissions need updating,
fix them first, then run `bundle exec fastlane android commit_pending` to finish
that transaction without uploading the AAB/screenshots again. Google edits expire;
the pending file is local operational state and must be retained for retries.

New iOS extensions need App Groups enabled and the existing shared group linked
in Apple Developer → Identifiers before generating their provisioning profiles.
API-key-only EAS sessions cannot link those App Groups; a developer-portal login
may be needed once. Do not queue another paid build until its profile includes
`group.group.com.spicestrong.app`.

Release status (1.0.11): Apple build 99 is submitted and In Review. Its thirty
light-theme screenshots are processed, and automatic release after approval is
configured. The IPA contains both HealthKit privacy purpose strings.

Android build 61 is saved as a completed production release named `1.0.11 (61)`
with eight light-theme screenshots. The release summary currently says
`RELEASE_LIFECYCLE_STATE_NOT_SENT_FOR_REVIEW`: finish with Send changes for review
in Play Console Publishing overview. A successful edit commit alone does not
prove that Google has placed the release in review.

The generic Health apps API error was caused by an unanswered per-permission
Health Connect declaration for READ_ACTIVE_CALORIES_BURNED. The categories-only
form could look complete until build 61 was saved as a draft and opened for
review. The user supplied the read-only Cal Tracker use explanation and submitted
that declaration. The subsequent production commit succeeded without rebuilding
or removing health features. For a future policy blocker, save the uploaded build
as a draft, open Review release, and follow its declaration link to expose any
new permission-specific questions. Do not change accurate category answers or
rebuild repeatedly for this error.

The next-update source includes optional sodium (mg), fiber (g), and sugar (g)
inputs on a second swipe page across manual nutrition entry. These changes are
not included in the submitted Apple build 99 or Android build 61.

For a hosted release, commit/push the configuration, then use GitHub Actions →
Mobile production release → Run workflow. It runs manually, never on push.
Configure the production environment with these GitHub secrets:
`EXPO_TOKEN`, `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` (complete JSON), `ASC_KEY_ID`,
`ASC_ISSUER_ID`, and `ASC_KEY_CONTENT_BASE64` (base64 .p8 contents).
Select both/ios/android and enter the iOS release notes. The macOS runner builds
via EAS and submits automatically. No local Mac is required for that workflow.

Credential read access was verified for Apple, Google Play and Expo. The Android
default EAS upload certificate now matches Play Console. Apple App Store signing
profiles were refreshed for the main app, Widgets and ShareExtension. Actual
release status is tracked separately; starting a build is not proof of store
submission or approval. `node scripts/production-release-status.cjs` reads the
current draft/screenshots and saved EAS build IDs without submitting anything.

References: [EAS CLI](https://docs.expo.dev/eas/cli/),
[EAS submission configuration](https://docs.expo.dev/eas/json/),
[Fastlane App Store submission](https://docs.fastlane.tools/actions/upload_to_app_store/).

## Existing local Android Gradle lanes

Run commands from the repository root. Install Ruby/Bundler, Node dependencies
(`npm ci`), JDK 17 and the Android SDK/NDK versions requested by this project's
Gradle configuration. Set JAVA_HOME and ANDROID_HOME for the local toolchains.

1. Run `bundle install` to install the pinned Fastlane version.
2. Put the existing Google Play **upload keystore** and service-account JSON
   outside the repository. If EAS holds the upload key, download that existing
   key using `eas credentials --platform android`.
3. Enable the Google Play Android Developer API for the service account's Cloud
   project. Invite its email in Play Console Users and permissions and grant
   access to SpiceStrong, including permission to release to production.
   An initial app upload and required Play Console app setup must already exist.
4. Add the variables from `fastlane/.env.example` to the ignored root
   `.env.production`, or export them in your shell. Do not overwrite existing
   app environment values. Set ANDROID_VERSION_CODE higher than all previously
   uploaded versions, including internal and testing tracks.
5. Build only: `npm run android:fastlane:build`.
6. Build and publish: `npm run android:fastlane:release`.

The release command builds a fresh signed AAB and uploads it to the production
track with completed status (full rollout, subject to Google's review and managed
publishing settings). It does not update store listings or release notes.
The build command alone does not upload anything. These commands do not use the
legacy `android:release` script or EAS Submit's internal-track configuration.

Version name comes from app.json; version code and signing are injected into
Gradle for this build without editing the native project. Production defaults
come from eas.json, with shell/local environment values taking precedence;
admin tools are always disabled. Ensure production app API keys are present in
the local environment; local builds cannot access EAS-hosted secrets.

This setup has not yet been built or uploaded. Credentials and an Android
toolchain are required to exercise the release lanes.
