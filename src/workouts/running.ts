import type { RunningEvent, WorkoutPlan, WorkoutSession } from './types';
import { newId } from './domain';

// Starting suggestions by experience, not an individualized training prescription.
export const RUNNING_PRESETS = [
  { level: 'beginner', label: 'Beginner', runSeconds: 60, walkSeconds: 90, detail: 'New to run/walk sessions' },
  { level: 'intermediate', label: 'Intermediate', runSeconds: 180, walkSeconds: 120, detail: 'Already comfortable running 3 minutes' },
  { level: 'advanced', label: 'Advanced', runSeconds: 300, walkSeconds: 60, detail: 'Already comfortable with repeated 5-minute runs' },
] as const;

/** A bounded product rule, not a claim that a percentage makes training safe. */
export function nextRunningTargets(plan: WorkoutPlan, history: WorkoutSession[], now = Date.now()) {
  const settings = plan.running;
  if (!settings?.autoProgress || now - Date.parse(settings.changedAt) < 7 * 86400_000) return null;
  const recent = history.filter(session => session.plan.id === plan.id && session.status === 'completed'
    && session.plan.running?.revision === settings.revision)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 3);
  if (recent.length < 3 || new Set(recent.map(session => new Date(session.startedAt).toDateString())).size !== 3) return null;
  if (recent.some(session => {
    const feedback = session.runningFeedback;
    const actual = runningTimeline(session);
    const plannedSeconds = (session.plan.targetMinutes ?? 25) * 60;
    const expectedRunShare = settings.runSeconds / (settings.runSeconds + settings.walkSeconds);
    return !feedback || feedback.effort === 'hard' || feedback.pain || feedback.extraRecovery
      || actual.totalSeconds < plannedSeconds * 0.8 || actual.runSeconds < plannedSeconds * expectedRunShare * 0.8;
  })) return null;
  // Avoid progression after a training gap, or effectively consecutive-day runs.
  if (now - Date.parse(recent[0].finishedAt!) > 14 * 86400_000
    || recent.slice(0, -1).some((session, index) => Date.parse(session.startedAt) - Date.parse(recent[index + 1].startedAt) < 36 * 3600_000)) return null;
  let runSeconds = settings.runSeconds;
  let walkSeconds = settings.walkSeconds;
  if (runSeconds < 600) runSeconds = Math.min(600, runSeconds + Math.min(30, Math.max(5, Math.floor(runSeconds * 0.1 / 5) * 5)));
  else if (walkSeconds > 60) walkSeconds = Math.max(60, walkSeconds - Math.min(15, Math.floor(walkSeconds * 0.1 / 5) * 5));
  if (runSeconds === settings.runSeconds && walkSeconds === settings.walkSeconds) return null;
  return { ...settings, runSeconds, walkSeconds, revision: settings.revision + 1, changedAt: new Date(now).toISOString(),
    progressionNote: `Next target: run ${runningClock(runSeconds)}, recover ${runningClock(walkSeconds)}. Based on your last three comfortable sessions and feedback.` };
}

export function createRunningPlan(weekdays: number[], minutes: number): WorkoutPlan {
  return { id: newId(), version: 1, name: `Running · ${minutes} min`, workoutType: 'running',
    area: 'full', targetMinutes: minutes, weekdays, exercises: [], updatedAt: new Date().toISOString() };
}

/** Repeated deliveries have the same event ID. The first Finish ends the timeline. */
export function mergeRunningEvents(startedAt: string, ...batches: RunningEvent[][]): RunningEvent[] {
  const start = Date.parse(startedAt);
  const events = new Map<string, RunningEvent>();
  for (const batch of batches) for (const event of batch) {
    if (event && typeof event.id === 'string' && event.id.length <= 128 && Number.isFinite(event.at)
      && event.at >= start && event.at <= Date.now() + 60_000 && ['run', 'walk', 'finish'].includes(event.phase)
      && !events.has(event.id)) events.set(event.id, event);
  }
  const sorted = [...events.values()].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const finish = sorted.findIndex(event => event.phase === 'finish');
  return finish < 0 ? sorted : sorted.slice(0, finish + 1);
}

export function runningTimeline(session: WorkoutSession, now = Date.now()) {
  const events = mergeRunningEvents(session.startedAt, session.runningEvents ?? []);
  let phase: RunningEvent['phase'] = 'run';
  let since = Date.parse(session.startedAt);
  const end = Math.max(since, session.finishedAt ? Date.parse(session.finishedAt) : now);
  const intervals: { phase: 'run' | 'walk'; seconds: number; complete: boolean }[] = [];
  for (const event of events) {
    if (event.at > end || event.phase === phase) continue;
    if (phase === 'finish') break;
    intervals.push({ phase, seconds: Math.max(0, (event.at - since) / 1000), complete: true });
    phase = event.phase; since = event.at;
  }
  if (phase !== 'finish') intervals.push({ phase, seconds: Math.max(0, (end - since) / 1000), complete: session.status !== 'active' });
  const runSeconds = intervals.filter(item => item.phase === 'run').reduce((sum, item) => sum + item.seconds, 0);
  const walkSeconds = intervals.filter(item => item.phase === 'walk').reduce((sum, item) => sum + item.seconds, 0);
  return { phase, intervals, runSeconds, walkSeconds, totalSeconds: runSeconds + walkSeconds,
    intervalSeconds: phase === 'finish' ? 0 : Math.max(0, (end - since) / 1000) };
}

export function runningClock(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

export function runningControl(session: WorkoutSession) {
  const events = mergeRunningEvents(session.startedAt, session.runningEvents ?? []);
  let phase: RunningEvent['phase'] = 'run';
  let since = Date.parse(session.startedAt);
  let target = session.plan.running?.runSeconds ?? 60;
  for (const event of events) {
    if (event.phase !== phase) {
      phase = event.phase; since = event.at;
      target = phase === 'walk' ? session.plan.running?.walkSeconds ?? 90 : session.plan.running?.runSeconds ?? 60;
    }
    if (Number.isFinite(event.targetSeconds) && event.targetSeconds! >= 15 && event.targetSeconds! <= 3600) target = event.targetSeconds!;
  }
  const end = Date.parse(session.startedAt) + (session.plan.targetMinutes ?? 30) * 60_000;
  return { phase, since, target, deadline: Math.min(end, since + target * 1000), end };
}

/** Timestamp deadlines instead of decrementing counters, including after suspension. */
export function advanceRunningSession(session: WorkoutSession, now: number): RunningEvent[] {
  let current = session;
  const generated: RunningEvent[] = [];
  for (let count = 0; count < 500; count++) {
    const control = runningControl(current);
    if (control.phase === 'finish' || control.deadline > now) break;
    const phase = control.deadline >= control.end ? 'finish' : control.phase === 'run' ? 'walk' : 'run';
    const event: RunningEvent = { id: `${session.id}:${control.deadline}:${phase}`, at: control.deadline, phase };
    generated.push(event);
    current = { ...current, runningEvents: [...(current.runningEvents ?? []), event] };
  }
  return generated;
}
