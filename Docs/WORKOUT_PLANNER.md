# Strength workout planner

The planner source is available from **Explore Workouts → Build & track my strength workouts**, including a second entry inside the Strength Training category. It is separate from the Android partner-offer release checkout and is not included in that release.

## User flow

1. Create a named workout, choose full/upper/lower/core focus and optional recurring weekdays.
2. Add optional warm-up and cooldown movements, plus strength exercises grouped by muscle. Use an exercise template or enter a custom name, equipment and description. Exercises can be reordered within each section.
3. Add an optional HTTPS video reference. Links open with the original provider; media is not downloaded or republished. Each exercise independently supports an external reference or a future SpiceStrong demo, so both sources can be mixed in one plan.
4. Set separate reps, duration, weight, lb/kg, load basis and rest targets for each set. Per-hand and combined weights are distinguished. A workout can be duplicated or deleted without changing an active session's snapshot or completed history.
5. Start a guided session. Confirm actual set results, use movement timers and rest timers, pause/resume or skip rests, add 15 seconds, skip an exercise or finish early. Leaving preserves the last saved progress; unfinished input fields must be confirmed to count as completed.
6. Dictate or type results for the current exercise. Interpretation returns an editable draft of individual sets, including set numbers. Missing weights and units remain unknown. Positive weights require confirming a load basis; an unstated unit must be selected before saving. Confirming replaces the same set numbers rather than double counting. Additional confirmed sets are marked as added during the session.
7. Review completed sessions and compare the latest two sessions for each exercise/equipment combination. Only confirmed results count; planned and skipped sets do not. There are no fabricated calorie estimates or automatic weight-increase prescriptions.

## Data and services

The implementation uses the existing owner-protected `account_records` table: `workout_plan` for reusable plans, `workout_session` for snapshots/results/confirmed notes and `workout_active/current` for the resume pointer. No new database schema is required. Reads and writes use the current Supabase account and existing account-change checks. Saving requires connectivity; an offline queue is not implemented.

Timers persist wall-clock targets and paused remaining durations, so switching apps does not restart the countdown. Timer completion and video playback never automatically mark repetitions or sets complete. Timer alerts currently remain visual; device notification/audio behavior needs a later enhancement if desired.

`mealVoiceSession.ts` reuses the existing native speech-recognition module with a workout context while preserving meal behavior. Dictation requires microphone/speech permissions and a compatible native build; typing remains available. Audio persistence is disabled. Tapping **Interpret note** sends the text through the existing Anthropic proxy; only confirmed transcript text and set records are stored in workout history.

Exercise identities and empty demo catalog live in `src/workouts/exercises.ts`. No demonstration videos were generated. Add reviewed, licensed assets to `WORKOUT_DEMOS` when the owned library is ready. The current templates supply names/categories, not a video or individualized coaching.

## Verification

The 13 domain/voice-response tests in `src/__tests__/workoutPlanner.test.ts` pass. They cover planned-versus-actual totals, updating sets without duplication, immutable session snapshots, phase order, load-basis validation, timed movements, finished-session protection, elapsed/pause timers, decimal input, reference-link protocols and missing/invalid voice values.

A scoped TypeScript check reports no diagnostics in the planner's screens, components, domain or services. Five diagnostics remain in imported existing code (`adminService.ts` and `recipeService.ts`); this is not a clean whole-project typecheck.

Screens have been reviewed from source. Browser/screenshot checks were not performed. Before including the planner in a release, run native checks for plan editing/discard, weekly schedule, session resume after background/relaunch, save failures, per-set editing, rest controls, external-provider return, microphone permission denial, voice review and account switching. The separate partner release does not publish this planner.
