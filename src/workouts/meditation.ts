import type { WorkoutVideoCompletion } from './calendar';

/** Call with the records for the selected day or report period. */
export function meditationSummary(records: WorkoutVideoCompletion[]) {
  const sessions = [...new Map(records.filter(item => item.category === 'meditation')
    .map(item => [`${item.videoId}:${item.completedDate}`, item])).values()];
  const recorded = sessions.filter(item => typeof item.durationSeconds === 'number'
    && Number.isSafeInteger(item.durationSeconds) && item.durationSeconds >= 0);
  return {
    completed: sessions.length,
    recorded: recorded.length,
    // Sum seconds before rounding so multiple short sessions add up correctly.
    seconds: recorded.reduce((sum, item) => sum + item.durationSeconds!, 0),
  };
}

export function meditationMinutes(seconds: number): string {
  if (seconds > 0 && seconds < 60) return '<1';
  return (seconds / 60).toLocaleString(undefined, { maximumFractionDigits: 1 });
}
