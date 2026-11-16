# Android partner offers release

- Version: 1.0.11 (version code 64).
- EAS build: a516111c-c6c1-423e-a621-bd8602116bac.
- Built source: 58e86e3eda958612b6148807c46664710518c716 on release/partner-offers-android.
- Fastlane uploaded the signed AAB and committed the Google Play production edit successfully on November 16, 2026.
- An independent production-track API read confirmed version code 64, release name 1.0.11, status completed, and the expected partner-offer release notes.
- Google review and distribution timing are separate from the completed production-track submission; availability on a user device was not verified.

The release includes guarded native Google Play partner-offer checkout and account-based referral tracking. Thirteen checkout tests and the signed production build passed. No real purchase was performed. The custom workout planner is excluded from this build and remains in the main working source.

The isolated build checkout is C:/Users/v_gow/SpiceStrong-partner-release. Its output/partner-android-release.json and output/partner-android-production-track.json retain build and track verification metadata. Release tooling and tests were cherry-picked back to the main working source.
