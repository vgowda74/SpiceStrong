import type { WorkoutExercise } from './types';
import { resolveMoveKitExercise } from './moveKitCompatibility';
import coachingA from './coachingScriptsA.json';
import coachingB from './coachingScriptsB.json';
import coachingC from './coachingScriptsC.json';
import shared from './coachingShared.json';

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;
const sentence = (text: string) => /[.!?]$/.test(text) ? text : `${text}.`;

interface ConversationalCoaching {
  instructions: readonly string[];
  mistakes?: readonly string[];
  cues: readonly string[];
}

const REVIEWED_COACHING: Readonly<Record<string, ConversationalCoaching>> = {
  ...coachingA, ...coachingB, ...coachingC,
};

/** Exact source anchors keep these brief paraphrases tied to the reviewed variant. */
const CONVERSATIONAL_COACHING: Readonly<Record<string, ConversationalCoaching>> = {
  'dumbbell-curl': {
    instructions: [
      'Curl both dumbbells up toward your shoulders by bending at the elbows, keeping the upper arms pinned to your sides.',
      'Lower the dumbbells slowly to full arm extension over 2 to 3 seconds.',
    ],
    mistakes: ['Swinging the torso back to throw the dumbbells up, which removes the biceps from the lift.'],
    cues: [
      "Keep your upper arms by your sides as you curl, and don't swing your torso.",
      'Lower all the way to straight arms over 2 to 3 seconds.',
    ],
  },
  'barbell-curl': {
    instructions: [
      'Pin your elbows to your sides and brace your core to stop your torso from swinging back.',
      'Lower the bar slowly over 2 to 3 seconds, fighting the bar all the way back to full extension.',
    ],
    cues: [
      'Keep your elbows by your sides, brace your core, and curl without swinging your torso.',
      'Lower slowly over 2 to 3 seconds, all the way to straight arms.',
    ],
  },
  'band-curl': {
    instructions: [
      'Keep your elbows tucked into your ribs and your palms facing forward at the bottom of the rep.',
      'Lower both handles back to your sides under control over about one second.',
    ],
    cues: [
      'Keep your elbows tucked by your ribs as you curl, with your palms forward at the bottom.',
      'Bring the handles back to your sides under control over about one second.',
    ],
  },
  'dumbbell-bench-press': {
    instructions: [
      'Plant your feet flat on the floor and pull your shoulder blades back and down into the bench.',
      'Lower the dumbbells slowly to chest level with the elbows tracked at about 45 to 60 degrees.',
    ],
    cues: [
      'Keep your feet flat on the floor and your shoulder blades pulled back and down against the bench.',
      'Lower slowly to chest level, with your elbows at about 45 to 60 degrees.',
    ],
  },
  'bodyweight-squat': {
    instructions: [
      'Lower until your thighs are at least parallel to the floor, with knees tracking over your toes.',
      'Keep your chest tall and your spine neutral throughout the descent \u2014 no rounding at the bottom.',
    ],
    cues: [
      'Keep your chest tall and your spine neutral as you lower, without rounding at the bottom.',
      'Let your knees track over your toes as your thighs reach at least parallel.',
    ],
  },
  'dumbbell-goblet-squat': {
    instructions: [
      'Stand with feet shoulder-width apart, toes turned slightly out, holding a dumbbell vertically at the chest.',
      'Cup the top head of the dumbbell with both hands, elbows tucked down under the weight.',
      'Sit back and down at the same time, pushing the knees out in line with your toes as you descend.',
      'Reach the bottom with thighs at or below parallel, chest tall, and elbows tracking inside the knees.',
    ],
    cues: [
      'Hold the dumbbell upright at your chest with both hands, elbows tucked down.',
      'Sit back and down until your thighs reach parallel or lower, keeping knees in line with your toes.',
    ],
  },
  'kettlebell-goblet-squat': {
    instructions: [
      'Hold a kettlebell by the horns with both hands at chest height.',
      'Keep the elbows tucked close to your ribs and brace your trunk.',
      'Lower into a partial squat, stopping with your hips above your knees.',
    ],
    cues: [
      'Hold the kettlebell by the horns with both hands at your chest, elbows tucked, and brace your trunk.',
      'Lower into a partial squat, stopping with your hips above your knees.',
    ],
  },
  'push-up': {
    instructions: [
      'Brace your core, squeeze the glutes, and keep your body in a straight line from head to heels.',
      'Lower your chest slowly toward the floor over 2 to 3 seconds, keeping the elbows at about 45 degrees.',
    ],
    cues: [
      'Keep your body straight from head to heels, with your core braced and glutes squeezed.',
      'Lower your chest over 2 to 3 seconds, keeping elbows at about 45 degrees.',
    ],
  },
  'front-plank': {
    instructions: [
      'Lie face down on the floor with your elbows directly under your shoulders and your palms flat on the floor.',
      'Brace your abdominals and squeeze your glutes so the trunk becomes one rigid segment.',
      'Hold the straight head-to-heel line while breathing steadily, keeping the neck long and the ribs down.',
    ],
    cues: [
      'Keep your elbows directly under your shoulders, brace your abs, and squeeze your glutes.',
      'Hold a straight line from head to heels, breathing steadily with your neck long and ribs down.',
    ],
  },
  'elbow-side-plank': {
    instructions: [
      'Lie on your side with your forearm flat on the floor and your elbow stacked directly under your shoulder.',
      'Stack your feet on top of each other and engage your core to create tension through your whole body.',
      'Lift your hips off the floor until your body forms a straight line from your head to your feet.',
      'Hold the position with steady breathing, keeping your hips lifted and your shoulders square.',
    ],
    cues: [
      'Keep your elbow directly under your shoulder, with your feet stacked.',
      'Lift into a straight line from head to feet, and breathe steadily with your hips lifted and shoulders square.',
    ],
  },
  'standing-dumbbell-overhead-press': {
    instructions: [
      'Raise the bells to shoulder height and turn the palms forward.',
      'Brace the trunk so the ribs stay down and the low back does not dump.',
      'Press both dumbbells overhead until the elbows are long, without clashing the bells.',
      'Lower both bells back to the shoulders under control.',
    ],
    mistakes: ['Arching the low back to finish the lockout instead of bracing the trunk.'],
    cues: [
      'Keep your ribs down and your core braced as you press, without arching your lower back.',
      "Keep your palms forward, don't clash the dumbbells, and lower to your shoulders under control.",
    ],
  },
  'glute-bridge': {
    instructions: [
      'Press through your heels and lift the hips by squeezing the glutes.',
      'Stop when knees, hips and shoulders line up, then hold briefly.',
      'Lower the hips back to the floor under control and repeat.',
    ],
    cues: [
      'Squeeze your glutes as you lift, pushing through your heels.',
      'Stop when knees, hips, and shoulders line up, hold briefly, then lower to the floor under control.',
    ],
  },
};

const CAUTION_VERBS: Readonly<Record<string, string>> = {
  letting: 'let', swinging: 'swing', rocking: 'rock', arching: 'arch', rounding: 'round', using: 'use',
  leaning: 'lean', rushing: 'rush', bending: 'bend', lifting: 'lift', moving: 'move', locking: 'lock',
  flaring: 'flare', shrugging: 'shrug', holding: 'hold', bouncing: 'bounce', jerking: 'jerk',
  twisting: 'twist', lowering: 'lower', overextending: 'overextend',
};
const spokenSentence = (text: string) => sentence(text.replace(/\bDo not\b/g, "Don't").replace(/\bdo not\b/g, "don't"));

/** Exercise-specific cues stay brief without cutting source qualifiers or inventing a prescription. */
export function getExerciseFormCoaching(exercise: WorkoutExercise, options: { context?: 'workout' | 'guide' } = {}) {
  const movement = resolveMoveKitExercise(exercise);
  const completionReminder = exercise.guidedRoutine
    ? shared.guidedComplete
    : options.context === 'workout'
    ? exercise.stage === 'strength'
      ? movement?.timed ? shared.timedSetComplete : shared.repsComplete
      : shared.activityComplete
    : exercise.stage === 'strength'
      ? "When you're done with this set, head back to your workout and tap Set completed below."
      : "When you're done, head back to your workout and tap Complete below.";
  if (!movement) return { cues: [] as string[], completionReminder, narration: '' };
  const cues: string[] = [];
  const addCue = (text: string) => {
    const cue = spokenSentence(text);
    if (cues.length < 2 && !cues.includes(cue) && words([...cues, cue].join(' ')) <= 42) cues.push(cue);
  };
  const conversational = Object.prototype.hasOwnProperty.call(REVIEWED_COACHING, movement.slug)
    ? REVIEWED_COACHING[movement.slug]
    : Object.prototype.hasOwnProperty.call(CONVERSATIONAL_COACHING, movement.slug)
      ? CONVERSATIONAL_COACHING[movement.slug] : undefined;
  if (conversational && conversational.instructions.every(text => movement.instructions.includes(text))
    && (conversational.mistakes ?? []).every(text => movement.commonMistakes.includes(text))) {
    conversational.cues.forEach(addCue);
    return { cues, completionReminder, narration: cues.length ? `${cues.join(' ')} ${completionReminder}` : '' };
  }
  const instructions = movement.instructions.flatMap(text => text.split(/\.\s+|[!?]\s+/))
    .map(text => text.trim()).filter(text => words(text) >= 4);
  const priority = (text: string) =>
    (/\b(keep|brace|straight|steady|neutral|stable|elbows?|shoulders?)\b/i.test(text) ? 3 : 0)
    + (/\b(control|slowly|without|avoid)\b/i.test(text) ? 2 : 0);
  const ranked = instructions.map((text, index) => ({ text, index }))
    .filter(item => words(item.text) <= 22)
    .sort((a, b) => priority(b.text) - priority(a.text) || a.index - b.index);
  if (ranked[0]) addCue(ranked[0].text);
  const mistake = movement.commonMistakes.map(text => text.trim()).find(text => words(text) <= 18
    && Object.prototype.hasOwnProperty.call(CAUTION_VERBS, text.split(/\s+/)[0].toLowerCase()));
  const caution = mistake?.replace(/^\S+/, opening => `Don't ${CAUTION_VERBS[opening.toLowerCase()]}`);
  const candidates = [...(caution ? [caution] : []), ...ranked.slice(1).map(item => item.text)];
  for (const cue of candidates) {
    if (cues.length === 2) break;
    addCue(cue);
  }
  // Future long-only records remain readable in the guide without a lengthy spoken fallback.
  return { cues, completionReminder, narration: cues.length ? `${cues.join(' ')} ${completionReminder}` : '' };
}
