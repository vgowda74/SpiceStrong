# Android release with Fastlane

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
