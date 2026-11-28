// Render synthetic report fixtures only; this does not bundle or run the mobile app.
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const sharp = require('sharp');
const root = path.resolve(__dirname, '..');
require.extensions['.ts'] = (module, filename) => {
  if (!filename.startsWith(path.join(root, 'src', 'workouts') + path.sep)) throw new Error('Only pure workout report modules may be loaded.');
  const source = fs.readFileSync(filename, 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } });
  module._compile(outputText, filename);
};
const { createCompletedWorkoutReport } = require('../src/workouts/completedWorkoutReport.ts');
const { renderCompletedWorkoutPdf } = require('../src/workouts/completedWorkoutPdf.ts');
const output = path.join(root, 'output', 'pdf');
const value = (reps, weight, basis = 'per_hand') => ({ reps, weight, seconds: null, unit: 'lb', basis });
const exercise = (id, name, muscle, equipment, stage = 'strength', count = 3) => ({ id, name, muscle, equipment, stage,
  description: '', video: null, restSeconds: 60,
  sets: Array.from({ length: count }, (_, i) => ({ id: `${id}-${i + 1}`, ...value(10, stage === 'strength' ? 25 : null, stage === 'strength' ? 'per_hand' : 'bodyweight') })) });
const entries = [exercise('warmup', 'Dynamic warm-up', 'Full body', 'Bodyweight', 'warmup', 1),
  exercise('press', 'Dumbbell Bench Press', 'Chest', 'Dumbbells'),
  exercise('row', 'Bent Over Two-Dumbbell Row Palms In', 'Back', 'Dumbbells'),
  exercise('squat', 'Goblet Squat', 'Quads', 'Dumbbell'),
  exercise('shoulder', 'Seated Dumbbell Shoulder Press', 'Shoulders', 'Dumbbells'),
  exercise('plank', 'Plank', 'Core', 'Bodyweight'),
  exercise('cooldown', 'Full-body cooldown', 'Full body', 'Bodyweight', 'cooldown', 1)];
const movementSlugs = { press: 'dumbbell-bench-press', row: 'dumbbell-neutral-grip-bent-over-row',
  squat: 'dumbbell-goblet-squat', shoulder: 'dumbbell-seated-overhead-press', plank: 'front-plank' };
entries.forEach(item => { if (movementSlugs[item.id]) item.libraryId = `movekit:${movementSlugs[item.id]}`; });
const startedAt = '2026-11-28T16:00:00-08:00', finishedAt = '2026-11-28T16:52:23-08:00';
const results = entries.filter(e => e.stage === 'strength').flatMap((e, i) => e.sets.map((set, j) => ({
  ...value(10 + j, 25 + i * 5), ...(e.id === 'plank' ? { reps: null, weight: null, seconds: 45 + j * 5, basis: 'bodyweight' } : {}),
  exerciseId: e.id, setId: set.id, completedAt: finishedAt, source: 'manual',
})));
const session = { id: 'sample-session', version: 1,
  plan: { id: 'sample-plan', version: 1, name: 'Sample Full-Body Strength Workout', area: 'full', workoutType: 'strength',
    weekdays: [], updatedAt: startedAt, exercises: entries },
  startedAt, finishedAt, status: 'completed', exerciseIndex: 6, setIndex: 0, results,
  completedExercises: entries.map(e => ({ exerciseId: e.id, completedAt: finishedAt })),
  notes: [{ exerciseId: 'row', transcript: 'Kept my torso steady and controlled the lowering phase. Next time, maintain the same form before increasing the load.', recordedAt: finishedAt }],
  restUntil: null, restPausedSeconds: null, movementUntil: null, movementPausedSeconds: null,
  healthMetrics: { activeCalories: 326, averageHeartRate: 132, maxHeartRate: 168, estimatedMaxHeartRate: 187,
    heartRateZoneMinutes: [3.1, 12.4, 21.5, 7, 1.3], heartRateZonesEstimated: true } };
const comparisons = new Map(entries.filter(e => e.stage === 'strength').map((e, index) => [e.id, {
  previousSession: { ...session, id: 'previous-sample', startedAt: '2026-11-25T16:00:00-08:00' },
  bySetId: Object.fromEntries(e.sets.map((s, i) => [s.id, { trend: i === 2 ? 'mixed' : index % 2 ? 'same' : 'up', isNew: false,
    repsTrend: i === 2 ? 'down' : 'up', secondsTrend: 'up', weightTrend: i === 2 ? 'up' : 'same' }])) } ]));
const artwork = Object.fromEntries(['front', 'back'].map(view => [view, fs.readFileSync(path.join(root, 'assets/images/muscle-groups-v2', `body-${view}.png`))]));
async function save(name, report) {
  const images = { ...artwork, exerciseThumbnails: {}, muscleBadges: {} };
  for (const entry of report.exercises) {
    const slug = movementSlugs[entry.imageKey];
    if (slug) images.exerciseThumbnails[entry.imageKey] = { format: 'jpg', data: await sharp(path.join(root, 'assets/images/workouts/movekit', `${slug}.jpg`))
      .resize({ width: 360, height: 260, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer() };
    if (entry.muscleKey && fs.existsSync(path.join(root, 'assets/images/muscle-groups-v2', `${entry.muscleKey}.png`))) {
      images.muscleBadges[entry.muscleKey] = { format: 'png', data: await sharp(path.join(root, 'assets/images/muscle-groups-v2', `${entry.muscleKey}.png`))
        .resize({ width: 100, height: 100, fit: 'inside', withoutEnlargement: true }).png().toBuffer() };
    }
  }
  const bytes = await renderCompletedWorkoutPdf(report, images);
  fs.writeFileSync(path.join(output, `${name}.pdf`), bytes);
  fs.writeFileSync(path.join(output, `${name}.json`), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ name, bytes: bytes.length, metrics: report.metrics, exercises: report.exercises.length }));
}
(async () => {
  fs.mkdirSync(output, { recursive: true });
  await save('completed-workout-sample', createCompletedWorkoutReport(session, { comparisons, locale: 'en-US' }));
  const missing = { ...session, healthMetrics: undefined };
  await save('completed-workout-missing-calories', createCompletedWorkoutReport(missing, { comparisonUnavailable: true, locale: 'en-US' }));
  await save('completed-workout-zero-calories', createCompletedWorkoutReport({ ...session, healthMetrics: { activeCalories: 0 } }, { locale: 'en-US' }));
  const run = { ...session, finishedAt: '2026-11-28T16:30:00-08:00',
    plan: { ...session.plan, name: 'Sample Run / Walk Session', workoutType: 'running', exercises: [] },
    healthMetrics: { ...session.healthMetrics, heartRateZoneMinutes: [3, 8, 12, 5, 2] },
    results: [], completedExercises: [], notes: [], runningFeedback: { effort: 'manageable', pain: false, extraRecovery: true, savedAt: finishedAt } };
  await save('completed-running-sample', createCompletedWorkoutReport(run, { locale: 'en-US', running: {
    runSeconds: 1200, walkSeconds: 600, intervals: Array.from({ length: 10 }, (_, i) => ({ phase: i % 2 ? 'walk' : 'run', seconds: i % 2 ? 120 : 240 })) } }));
  const stress = createCompletedWorkoutReport(session, { comparisons, locale: 'en-US' });
  stress.title = 'Sample report with long exercise names and multi-page notes';
  stress.exercises = [{ ...stress.exercises[0], title: 'Sample long-name card for Dumbbell Bench Press with additional notes about the controlled lowering phase',
    sets: Array.from({ length: 20 }, (_, i) => ({ ...stress.exercises[0].sets[i % 3], number: i + 1 })),
    notes: [Array.from({ length: 80 }, (_, i) => `Recorded note ${i + 1}: kept a stable position and completed the recorded repetitions with control.`).join(' ')] }, stress.exercises[2]];
  await save('completed-workout-pagination-sample', stress);
  const symbols = createCompletedWorkoutReport(session, { locale: 'en-US' });
  symbols.title = 'Sample workout - strength 💪';
  symbols.exercises[1].notes = ['Échauffement.\r\nControlled reps → steady progress. தமிழ்'];
  await save('completed-workout-symbols-sample', symbols);
})().catch(error => { console.error(error.message); process.exitCode = 1; });
