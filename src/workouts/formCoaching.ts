import type { WorkoutExercise } from './types';
import { resolveMoveKitExercise } from './moveKitCompatibility';

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;
const sentence = (text: string) => /[.!?]$/.test(text) ? text : `${text}.`;

/** Short spoken cues use complete vendor sentences, preserving form qualifiers. */
export function getExerciseFormCoaching(exercise: WorkoutExercise, options: { context?: 'workout' | 'guide' } = {}) {
  const movement = resolveMoveKitExercise(exercise);
  const completionReminder = options.context === 'workout'
    ? exercise.stage === 'strength'
      ? movement?.timed ? 'When you finish your set, tap Set completed below.' : 'When you finish your reps, tap Set completed below.'
      : 'When you finish, tap Complete below.'
    : exercise.stage === 'strength'
      ? 'When you finish your set, return to your workout and tap Set completed below.'
      : 'When you finish, return to your workout and tap Complete below.';
  if (!movement) return { cues: [] as string[], completionReminder, narration: '' };
  const instructions = movement.instructions.flatMap(text => text.split(/\.\s+|[!?]\s+/))
    .map(text => text.trim()).filter(text => words(text) >= 4);
  const priority = (text: string) =>
    (/\b(keep|brace|straight|steady|neutral|stable|elbows?|shoulders?)\b/i.test(text) ? 3 : 0)
    + (/\b(control|slowly|without|avoid)\b/i.test(text) ? 2 : 0);
  const ranked = instructions.map((text, index) => ({ text, index }))
    .filter(item => words(item.text) <= 22)
    .sort((a, b) => priority(b.text) - priority(a.text) || a.index - b.index);
  const cues: string[] = [];
  if (ranked[0]) cues.push(sentence(ranked[0].text));
  const mistake = movement.commonMistakes.map(text => text.trim()).find(text => words(text) <= 18
    && /^(letting|swinging|rocking|arching|rounding|using|leaning|rushing|bending|lifting|moving|locking|flaring|shrugging|holding|bouncing|jerking|twisting|lowering|overextending)\b/i.test(text));
  const caution = mistake ? sentence(`Avoid ${mistake[0].toLowerCase()}${mistake.slice(1)}`) : undefined;
  const candidates = [...(caution ? [caution] : []), ...ranked.slice(1).map(item => sentence(item.text))];
  for (const cue of candidates) {
    if (cues.length === 2) break;
    if (!cues.includes(cue) && words([...cues, cue].join(' ')) <= 34) cues.push(cue);
  }
  // Future long-only records remain readable in the guide without a lengthy spoken fallback.
  return { cues, completionReminder, narration: cues.length ? `${cues.join(' ')} ${completionReminder}` : '' };
}
