jest.mock('expo-crypto', () => ({ randomUUID: jest.fn() }));
jest.mock('../../services/anthropicService', () => ({ invokeAnthropicMessages: jest.fn() }));
import { clock, createSession, emptyPlan, formatSet, logSet, newExercise, readNumber, secondsLeft, sessionTotals, validatePlan, validateValues, validReference } from '../workouts/domain';
import { interpretWorkoutNote } from '../../services/workoutVoiceService';
import type { SetValues } from '../workouts/types';

let id = 0;
beforeEach(() => { id = 0; require('expo-crypto').randomUUID.mockImplementation(() => `fixture-${++id}`); });
afterEach(() => jest.restoreAllMocks());
function plan() {
  return { ...emptyPlan(), name: 'Upper body', exercises: [{ ...newExercise('strength'), name: 'Curl', muscle: 'Biceps', equipment: 'Dumbbells' }] };
}
const actual: SetValues = { reps: 12, seconds: null, weight: 20, unit: 'lb', basis: 'per_hand' };
test('planned sets never count as completed', () => {
  expect(sessionTotals(createSession(plan()))).toEqual({ sets: 0, exercises: 0, reps: 0, seconds: 0 });
});
test('logging a set twice updates it without counting it twice', () => {
  const session = createSession(plan()), exercise = session.plan.exercises[0], set = exercise.sets[0];
  const logged = logSet(session, exercise.id, set.id, actual);
  const updated = logSet(logged, exercise.id, set.id, { ...actual, reps: 10, weight: 15 });
  expect(session.results).toEqual([]);
  expect(sessionTotals(updated)).toEqual({ sets: 1, exercises: 1, reps: 10, seconds: 0 });
  expect(updated.results[0].weight).toBe(15);
});
test('active session snapshots survive edits to the reusable plan', () => {
  const template = plan(), session = createSession(template);
  template.name = 'Changed'; template.exercises[0].sets[0].reps = 99;
  expect(session.plan.name).toBe('Upper body'); expect(session.plan.exercises[0].sets[0].reps).toBe(10);
});
test('validation puts warm-ups before strength and cooldowns', () => {
  const template = plan();
  template.exercises = [{ ...newExercise('cooldown'), name: 'Cooldown' }, template.exercises[0], { ...newExercise('warmup'), name: 'Warm-up' }];
  expect(validatePlan(template).exercises.map(e => e.stage)).toEqual(['warmup', 'strength', 'cooldown']);
});
test('positive dumbbell weights require an explicit load basis before logging', () => {
  expect(() => validateValues({ ...actual, basis: 'unspecified' }, true)).toThrow('per hand');
  expect(() => validateValues({ ...actual, basis: 'bodyweight' }, true)).toThrow();
  expect(() => validateValues(actual, true)).not.toThrow();
  expect(() => validateValues({ ...actual, weight: null, basis: 'unspecified' }, true)).not.toThrow();
});
test('timed movements record seconds without inventing repetitions', () => {
  const session = createSession(plan()), exercise = session.plan.exercises[0];
  const result = logSet(session, exercise.id, exercise.sets[0].id, { reps: null, seconds: 45, weight: null, unit: 'kg', basis: 'bodyweight' });
  expect(sessionTotals(result)).toEqual({ sets: 1, exercises: 1, reps: 0, seconds: 45 });
});
test('finished sessions and unknown set identifiers cannot be modified', () => {
  const session = createSession(plan()), exercise = session.plan.exercises[0];
  expect(() => logSet({ ...session, status: 'completed' }, exercise.id, exercise.sets[0].id, actual)).toThrow();
  expect(() => logSet(session, exercise.id, 'not-planned', actual)).toThrow();
});
test('wall-clock timers resume correctly after the app has been away', () => {
  jest.spyOn(Date, 'now').mockReturnValue(100000);
  expect(secondsLeft(145000, null)).toBe(45);
  expect(secondsLeft(90000, null)).toBe(0);
  expect(secondsLeft(null, 25)).toBe(25);
  expect(clock(75)).toBe('1:15');
});
test('decimal input stays numeric and invalid numeric text does not become zero', () => {
  expect(readNumber('12.5')).toBe(12.5); expect(readNumber('12,5')).toBe(12.5);
  expect(readNumber('12.')).toBe(12); expect(readNumber('')).toBeNull(); expect(readNumber('abc')).toBeNaN();
});
test('video references allow HTTPS provider links and reject executable protocols', () => {
  expect(validReference('https://www.youtube.com/watch?v=example')).toContain('youtube.com');
  expect(() => validReference('javascript:alert(1)')).toThrow();
  expect(() => validReference('file:///private')).toThrow();
});
test('summaries keep load units and per-hand meaning visible', () => {
  expect(formatSet(actual)).toBe('12 reps · 20 lb per hand');
  expect(formatSet({ ...actual, unit: 'kg', basis: 'total' })).toBe('12 reps · 20 kg total');
});
test('voice drafts preserve missing weights and units instead of inventing them', async () => {
  require('../../services/anthropicService').invokeAnthropicMessages.mockResolvedValue({ content: [{ type: 'tool_use', name: 'record_workout_sets', input: {
    sets: [{ setNumber: 1, reps: 12, seconds: null, weight: null, unit: null, basis: 'unspecified' }],
  } }] });
  const result = await interpretWorkoutNote('I completed 12 reps.', plan().exercises[0]);
  expect(result[0]).toMatchObject({ weight: null, unit: null, basis: 'unspecified' });
});
test('voice drafts reject duplicate set numbers and zero completed repetitions', async () => {
  const invoke = require('../../services/anthropicService').invokeAnthropicMessages;
  const row = { setNumber: 1, reps: 12, seconds: null, weight: 20, unit: 'lb', basis: 'per_hand' };
  invoke.mockResolvedValue({ content: [{ type: 'tool_use', name: 'record_workout_sets', input: { sets: [row, row] } }] });
  await expect(interpretWorkoutNote('My sets', plan().exercises[0])).rejects.toThrow();
  invoke.mockResolvedValue({ content: [{ type: 'tool_use', name: 'record_workout_sets', input: { sets: [{ ...row, reps: 0 }] } }] });
  await expect(interpretWorkoutNote('Zero reps', plan().exercises[0])).rejects.toThrow();
});
