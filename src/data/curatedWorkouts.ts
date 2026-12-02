import { DURATION_OPTIONS, DURATION_RANGES, type WorkoutCategory, type WorkoutFilters } from './workouts';
import { EXPANDED_EXPLORE_VIDEOS } from './expandedExploreVideos';

export interface CuratedWorkout {
  id: string;
  category: WorkoutCategory['id'];
  title: string;
  creator: string;
  /** Session length in minutes; expanded entries use public runtime metadata. Null means unknown. */
  minutes: number | null;
  tags: string[];
  description: string;
  sourceUrl?: string;
  practiceNote?: string;
  /** Public YouTube view-count snapshot, not downloads or a live ranking. */
  viewCount?: number;
  metadataCheckedAt?: string;
}

type Entry = [string, string, string, number | null, string[], string, string?, string?];
const catalog: Record<WorkoutCategory['id'], Entry[]> = {
  imported: [],
  // Creator/title verified against YouTube's own oEmbed metadata. Gentle
  // practices come first; no claims of chemical release or guaranteed results.
  meditation: [
    ['cEqZthCaMpo', 'Mini Meditation: Breathe', 'Headspace', 1, ['Beginner', 'Mindfulness', 'Breath awareness', 'Gentle'], 'A brief guided pause to notice your breathing at a comfortable pace.'],
    ['_gelbnzecps', 'Take 5: Guided Mindfulness', 'Headspace', 5, ['Beginner', 'Mindfulness', 'Breath awareness', 'Gentle'], 'A short seated mindfulness practice from the Headspace Take 5 series.'],
    ['pB_qUY1dPrs', 'Five-Minute Self-Care Meditation', 'Headspace', 5, ['Beginner', 'Mindfulness', 'Gentle'], 'A guided meditation with Eve for a quiet break in your day.'],
    ['wE292vsJcBY', 'Mind and Body Meditation', 'Headspace', 5, ['Beginner', 'Body awareness', 'Breath awareness', 'Gentle'], 'A guided practice with Elisha Mudly that combines body awareness and visualization.'],
    ['LlkcDfF9cY0', 'Self-Compassion Meditation', 'Headspace', 6, ['Beginner', 'Self-compassion', 'Gentle'], 'A guided practice with Mel focused on meeting yourself with kindness.'],
    ['SHC1ZiUu-9E', 'Ten-Minute Guided Meditation', 'Headspace', 10, ['Beginner', 'Mindfulness', 'Body awareness', 'Gentle'], 'A guided meditation with Andy that makes space for breath and body awareness.'],
    ['fLIoSNKaruA', 'Breathe Along with Wim Hof', 'Wim Hof', null, ['Breathwork', 'Intensive'], 'The official Wim Hof guided breathing video. This is a separate, more intensive practice than the gentle meditations above.',
      'https://www.wimhofmethod.com/practice-the-right-way',
      'Includes breath holds. Read the creator’s precautions first. Practise seated or lying down; never in water or while driving.'],
    // Original title/creator verified with YouTube oEmbed; omit its unverified
    // pineal-gland claim from our title and description.
    ['0lfzAMlQKW4', 'DMT Breathwork Meditation', 'Meditation Recordings', null, ['Breathwork', 'Intensive'], 'An intensive guided breathing meditation. “DMT” is the creator’s label; chemical-release effects are not verified.',
      undefined,
      'Read the video’s precautions before practising. Intensive breathing and breath holds can cause dizziness or fainting. Stay seated or lying down, never in water or while driving.'],
  ],
  yoga: [
    ['vNyJuQuuMC8', 'Yoga for Beginners', 'Yoga With Adriene', 20, ['Beginner', 'Full body'], 'A foundational session with a focus on breath and form.'],
    ['OMu6OKF5Z1k', 'Yoga Morning Fresh', 'Yoga With Adriene', 35, ['Full body'], 'A longer morning practice that gradually builds into movement.'],
    ['g6DdOHaAmSQ', 'Wake Up: Gentle Morning Yoga', 'Yoga With Adriene', 10, ['Full body'], 'A short, gentle start to the day.'],
    ['GnHTeHAZQhM', 'Gentle Morning Yoga for Beginners', 'Yoga With Adriene', 20, ['Beginner', 'Full body'], 'An accessible morning sequence for getting started.'],
    ['v7SN-d4qXx0', 'Bedtime Yoga', 'Yoga With Adriene', 20, ['Relaxation'], 'A gentle wind-down practice for the evening.'],
    ['Cl3-Ebtefss', 'Yoga for Anxiety and Overthinking', 'Yoga With Adriene', 20, ['Relaxation'], 'A slower-paced practice centered on breathing and movement.'],
    ['QguxDCo5NSs', 'Morning Yoga Flow: No Props', 'Yoga with Kassandra', 10, ['Vinyasa', 'Full body'], 'A short morning flow without additional props.'],
    ['CBdpJUKeIYc', 'Rise and Shine Morning Flow', 'Yoga with Kassandra', 10, ['Vinyasa', 'Full body'], 'An energizing morning movement sequence.'],
    ['7yjPnhRbcV0', 'Chair Yoga for Beginners', 'SarahBethYoga', 20, ['Beginner', 'Chair yoga', 'Full body'], 'A chair-supported full-body stretch. A stable chair is needed.'],
    ['FqDsV30gV0g', 'Morning Yoga Flow', 'Charlie Follows', 30, ['Vinyasa', 'Full body'], 'A mixed-level morning vinyasa practice.'],
  ],
  stretching: [
    ['pfPlp1Ql1Hs', 'Full Body Flexibility Routine', 'Tom Merrick', null, ['Full body', 'Mobility'], 'A general routine for flexibility and mobility.'],
    ['tnZ96Y2C28Y', 'Deep Full Body Stretch', 'Mady Morrison', 25, ['Full body', 'Static stretching'], 'A longer follow-along stretch targeting major muscle groups.'],
    ['R3WDe7byUXo', 'Full Body Mobility: Follow Along', 'Tom Merrick', 15, ['Full body', 'Mobility'], 'Move through a range of mobility exercises.'],
    ['4snu7NxD4nM', 'Morning Stretch', 'Mady Morrison', 15, ['Full body', 'Dynamic stretching'], 'A gentle morning sequence to ease into movement.'],
    ['ihba9Lw0tv4', 'Everyday Morning Stretch', 'Mady Morrison', 10, ['Full body', 'Mobility'], 'Yoga-inspired movement, mobility, and breathing.'],
    ['5OAsrNU_ZTE', 'Quick Hip Mobility', 'Tom Merrick', 9, ['Hips', 'Mobility', 'Warm up'], 'A short follow-along session for hip rotation.'],
    ['rCjKTy9NXM0', 'Full Body Flexibility: Extended Session', 'Tom Merrick', 50, ['Full body', 'Mobility'], 'A longer routine covering shoulders, hips, and hamstrings.'],
    ['Z9diEcFCFME', 'Beginner Hamstring Flexibility', 'Tom Merrick', null, ['Beginner', 'Legs', 'Static stretching'], 'A focused introduction to hamstring flexibility.'],
    ['QR0JKN1NmV8', 'Beginner Stretch: Version 3', 'Tom Merrick', 15, ['Beginner', 'Full body', 'Mobility'], 'A follow-along beginner flexibility routine.'],
    ['5oj9-4ZQes4', 'Cool Down and Full Body Stretch', 'FitnessBlender', null, ['Full body', 'Cool down', 'Static stretching'], 'A relaxed stretching sequence to finish a workout.'],
  ],
  strength: [
    ['GViX8riaHX4', 'Full Body Dumbbell Workout', 'Caroline Girvan', 30, ['Dumbbells', 'Full body', 'Follow along'], 'Compound movements for a full-body strength session.'],
    ['e8XBtrv92fw', 'One Hour Full Body Dumbbells', 'Caroline Girvan', 60, ['Dumbbells', 'Full body', 'Follow along'], 'An extended full-body dumbbell session.'],
    ['NP9RghMddXg', 'Beginner Strength with Dumbbells', 'HASfit', 30, ['Beginner', 'Dumbbells', 'Full body', 'Follow along'], 'A beginner-oriented home strength workout.'],
    ['GRkkCVcIOQ0', 'Beginner Dumbbell Full Body', 'HASfit', 20, ['Beginner', 'Dumbbells', 'Full body', 'Follow along'], 'A shorter beginner strength session using dumbbells.'],
    ['JZPzynsdYCE', 'Dumbbell Upper Body Circuit', 'Caroline Girvan', 20, ['Dumbbells', 'Upper body', 'Circuit'], 'A circuit focused on upper-body strength.'],
    ['SZaggsg2zUY', 'Hard Upper Body Dumbbells', 'Caroline Girvan', 20, ['Dumbbells', 'Upper body'], 'A challenging upper-body session with dumbbells.'],
    ['0Wb5hGtG3zo', 'Beginner Full Body Kettlebells', 'HASfit', 20, ['Beginner', 'Kettlebells', 'Full body', 'Circuit'], 'A no-repeat kettlebell interval workout.'],
    ['CQ9EOjV90w8', 'Short Beginner Kettlebell Workout', 'HASfit', 15, ['Beginner', 'Kettlebells', 'Full body', 'Circuit'], 'A compact introduction to kettlebell intervals.'],
    ['zKMOGmBaSVk', 'Upper Body Resistance Bands', 'FitnessBlender', null, ['Resistance bands', 'Upper body'], 'Home strength training with resistance bands.'],
    ['445nEr4-uJM', 'Total Body Strength with Weights', 'HASfit', 30, ['Dumbbells', 'Full body', 'Follow along'], 'A full-body strength routine for home training.'],
  ],
  cardio: [
    ['ft9lgLOVhr4', 'All Standing Low Impact Cardio', 'Body Project', null, ['Beginner', 'Low impact', 'Standing only'], 'A beginner-friendly standing cardio session.'],
    ['VvfVMkWngRM', 'Beginner Cardio and Resistance', 'Body Project', null, ['Beginner', 'Low impact'], 'A mixed session combining cardio and resistance work.'],
    ['gC_L9qAHVJ8', 'Low Impact Home Cardio', 'Body Project', 30, ['Beginner', 'Low impact'], 'A longer beginner-oriented home cardio session.'],
    ['yplP5cLuyf4', 'Advanced HIIT Cardio', 'Body Project', 30, ['Advanced', 'HIIT'], 'High-intensity intervals with recovery periods.'],
    ['out05p3_t5k', 'Fast Walk for Beginners', 'growwithjo', 15, ['Beginner', 'Walking workout', 'Low impact', 'No jumping', 'Standing only'], 'A brisk indoor walking session without jumping.'],
    ['ZGCQfwg5jao', 'Beginner Cardio Walking', 'growwithjo', 20, ['Beginner', 'Walking workout'], 'A home walking workout with cardio intervals.'],
    ['F4f8Ny82h88', 'Upper Body and Cardio Kickboxing', 'FitnessBlender', null, ['Kickboxing'], 'Bodyweight upper-body movements mixed with kickboxing intervals.'],
    ['FR1BtM2CpRg', 'Kickboxing and Lower Body Strength', 'FitnessBlender', null, ['Kickboxing'], 'Cardio kickboxing mixed with lower-body training.'],
    ['_GTs5zbHxE0', 'Dance Cardio to the Beat', 'MadFit', 15, ['Dance cardio'], 'A music-led cardio session with Madonna songs.'],
    ['SsBQKY3cvME', 'Dance Workout: TikTok Hits', 'MadFit', 15, ['Dance cardio'], 'A short dance workout using bodyweight movement.'],
  ],
  running: [
    ['vo8kocLRJ8M', 'Easy Beginner Treadmill Run', 'Sunny Health & Fitness', 20, ['Beginner', 'Treadmill', 'Easy run', 'Follow along'], 'A guided treadmill run with running-form pointers.'],
    ['_ZCWb15zlPI', 'Before Your Run: Warm Up', 'The Running Channel', null, ['Warm up', 'Technique drills'], 'An explanation and demonstration of pre-run preparation.'],
    ['OYgu1DLXtAg', 'Follow Along Running Warm Up', 'The Running Channel', null, ['Warm up', 'Follow along'], 'A guided warm-up using activation and mobility exercises.'],
    ['dVwzwkSOuhs', 'Follow Along Running Cool Down', 'The Running Channel', null, ['Cool down', 'Follow along'], 'A guided sequence to finish a run.'],
    ['WqN-e9PN1zg', 'Beginner Run with Coach Holly', 'The Run Experience', 10, ['Beginner', 'Easy run', 'Follow along'], 'A short guided jog for people getting started.'],
    ['qR4BTLwSKMs', 'Beginner Treadmill Run and Walk', 'IBX Running', 20, ['Beginner', 'Treadmill', 'Run walk intervals', 'Follow along'], 'Run-walk intervals with coaching at your own pace.'],
    ['4C0x9qTBhLo', 'Run and Walk: Beginner Session', 'IBX Running', 20, ['Beginner', 'Treadmill', 'Run walk intervals', 'Follow along'], 'Another guided beginner treadmill run-walk session.'],
    ['PzMFqhGXQSw', 'Treadmill HIIT Intervals', 'IBX Running', 30, ['Treadmill', 'Interval training', 'Follow along'], 'A longer treadmill session built around intervals.'],
    ['duE_FO-q4kc', 'Treadmill Endurance Intervals', 'IBX Running', 30, ['Treadmill', 'Interval training', 'Follow along'], 'A guided interval run aimed at building endurance.'],
    ['ho1ZeTCHdLU', 'Beginner Treadmill Run', 'IBX Running', 15, ['Beginner', 'Treadmill', 'Run walk intervals', 'Follow along'], 'A short treadmill workout with run and recovery intervals.'],
  ],
  pilates: [
    ['ywzZXO-A7Pg', 'Pilates for Beginners', 'Move With Nicole', 30, ['Beginner', 'Mat Pilates', 'Full body', 'Floor Pilates'], 'A slower full-body mat session without extra equipment.'],
    ['NyP_waVgL1w', 'Beginner Full Body Pilates', 'Move With Nicole', 25, ['Beginner', 'Mat Pilates', 'Full body', 'Floor Pilates'], 'A foundational full-body session using a mat.'],
    ['0PK8kv-AN7g', 'Basic Pilates for Beginners', 'Jessica Valant', null, ['Beginner', 'Mat Pilates'], 'An introduction to foundational Pilates movements.'],
    ['_en_PIYjveg', 'Basic Pilates: Short Beginner Session', 'Jessica Valant', 15, ['Beginner', 'Mat Pilates'], 'A compact introduction to beginner Pilates.'],
    ['ta_k5QZLkfk', 'Upper Body and Core Pilates', 'Move With Nicole', 20, ['Intermediate', 'Mat Pilates', 'Core'], 'A moderate-to-intermediate session focused on upper body and core.'],
    ['dF2dXejdKHM', 'Pilates Core and Abs', 'Move With Nicole', 20, ['Mat Pilates', 'Core'], 'A slower-paced session focused on core work.'],
    ['AtSipeKDP8U', 'Ball and Band Pilates', 'Trifecta Pilates', 25, ['Resistance band', 'Full body'], 'Reformer-inspired exercises using a large exercise ball and band. Both are needed.'],
    ['iaiSorHrPts', 'Low Impact Resistance Band Pilates', 'Trifecta Pilates', 25, ['Resistance band', 'Full body'], 'A full-body Pilates session using a resistance band.'],
    ['rzua4eVSxHE', 'Beginner Reformer Workout', 'Pilates & Fitness TV', 20, ['Beginner', 'Reformer Pilates'], 'A reformer introduction. A Pilates reformer is required.'],
    ['9Mxtk8sw_lA', 'Short Pilates Reformer Workout', 'Pilates & Fitness TV', 5, ['Reformer Pilates'], 'A short reformer sequence with John Garey. Reformer required.'],
  ],
  zumba: [
    ['kPXIOCQXX3Q', 'Dance Workout with Sulu', 'Zumba Sulu', null, ['Full class'], 'A follow-along dance workout from Zumba Sulu.'],
    ['xeJTMt_6wn4', 'Zumba Class with Sulu', 'Zumba Sulu', 30, ['Full class'], 'A longer class with varied dance combinations.'],
    ['Yge5lZJC41Q', 'Zumba Gold: Simplified Routines', 'Yiren Wang', 30, ['Beginner', 'Zumba Gold', 'Low impact'], 'Simplified routines with a gradual warm-up and cool-down.'],
    ['CMMXByyv-Yw', 'Zumba Gold Home Dance: Class 33', 'We Keep Moving', 45, ['Zumba Gold', 'Low impact', 'Full class'], 'An extended low-impact home dance class.'],
    ['e5rW7qjd3BY', 'Latin Basic Steps for Beginners', 'Zumba', 12, ['Beginner', 'Dance tutorial', 'Salsa', 'Merengue', 'Cumbia', 'Reggaeton'], 'Learn foundational Latin steps with the official Zumba channel.'],
    ['urHnJF7wfRA', 'Zumba Basic Steps: Part 1', 'Zumba', null, ['Beginner', 'Dance tutorial'], 'A basic-step tutorial with Giovanni Pernice and Sandra Harnes.'],
    ['Ge9qsOSafBg', 'Cardio Dance Class with TaNa', 'TaNa ZUMBA', 30, ['Full class'], 'A follow-along cardio dance class.'],
    ['1vupgwku7UM', 'Zumba Gold: 60s and 70s Music', 'We Keep Moving', 20, ['Beginner', 'Zumba Gold', 'Low impact'], 'A shorter low-impact dance class with familiar songs.'],
    ['GBZb2h1GZbQ', 'Zumba Gold: Class 21', 'We Keep Moving', 20, ['Zumba Gold', 'Low impact', 'Full class'], 'A short Zumba Gold home dance session.'],
    ['drdrLQeXD3s', 'Home Dance Workout with Sulu', 'Zumba Sulu', null, ['Full class'], 'A home dance session; the creator notes its runtime is shorter than the title suggests.'],
  ],
  calisthenics: [
    ['7J3RaEYTPvM', 'Full Body Calisthenics Workout', 'FitnessFAQs', null, ['Full body'], 'A full-body training guide with FitnessFAQs and Calisthenicmovement.'],
    ['0ENyCa-BFck', 'Start Calisthenics the Smart Way', 'FitnessFAQs', null, ['Beginner'], 'A guide to getting started with bodyweight training.'],
    ['uVk-dvrKTLk', 'Home Calisthenics for Beginners (Spanish)', 'Jéssica Martín Moreno', 20, ['Beginner', 'No equipment', 'Full body'], 'Spanish-language guidance for a real-time beginner bodyweight routine.'],
    ['kuUZYUBHryw', 'Beginner Home Calisthenics', 'Tom Peto Training', 20, ['Beginner', 'No equipment', 'Full body'], 'A follow-along full-body workout without equipment.'],
    ['-WXc4E-zcao', 'Master the Push-Up', 'FitnessFAQs', null, ['Beginner', 'Push up', 'No equipment', 'Upper body'], 'A technique tutorial for learning push-ups.'],
    ['Y3ntNsIS2Q8', 'Master the Pull-Up', 'FitnessFAQs', null, ['Beginner', 'Pull up', 'Pull up bar', 'Upper body'], 'A tutorial on pull-up technique and progression. A bar is needed.'],
    ['AdUfoCj3COQ', 'Gym Rings for Beginners', 'FitnessFAQs', null, ['Beginner', 'Gymnastic rings'], 'An introduction to ring exercises. Securely installed rings are required.'],
    ['2nIXM6A8nxA', 'Full Body Rings Workout', 'FitnessFAQs', null, ['Gymnastic rings', 'Full body'], 'A full-body rings training guide. Rings are required.'],
    ['N4ZZt7Qn-dE', 'Beginner Home Workout: Quick Introduction', 'Hybrid Calisthenics', null, ['Beginner'], 'A brief introduction to accessible home exercise variations.'],
    ['gOkCJ57IvNg', 'Home Workout for Beginners', 'Hybrid Calisthenics', null, ['Beginner'], 'An introduction to starting with manageable exercise variations.'],
  ],
};

const originalWorkouts: CuratedWorkout[] = Object.entries(catalog).flatMap(([category, entries]) => entries.map(([id, title, creator, minutes, tags, description, sourceUrl, practiceNote]) => ({ id, category: category as WorkoutCategory['id'], title, creator, minutes, tags, description, ...(sourceUrl ? { sourceUrl } : {}), ...(practiceNote ? { practiceNote } : {}) })));
// Preserve existing IDs for saved schedules and account-specific removals.
const expandedById = new Map<string, CuratedWorkout>(EXPANDED_EXPLORE_VIDEOS.map(video => [video.id, video]));
for (const video of originalWorkouts) {
  const snapshot = expandedById.get(video.id);
  expandedById.set(video.id, { ...snapshot, ...video,
    ...(snapshot ? { viewCount: snapshot.viewCount, metadataCheckedAt: snapshot.metadataCheckedAt } : {}) });
}
export const CURATED_WORKOUTS: CuratedWorkout[] = [...expandedById.values()]
  .sort((a, b) => (b.viewCount ?? -1) - (a.viewCount ?? -1));
export const workoutUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;
export function filterCuratedWorkouts(category: WorkoutCategory['id'], search: string, filters: WorkoutFilters) {
  const words = search.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  return CURATED_WORKOUTS.filter(video => {
    if (video.category !== category) return false;
    const haystack = [video.title, video.creator, video.description, ...video.tags].join(' ').toLocaleLowerCase();
    if (!words.every(word => haystack.includes(word))) return false;
    return Object.entries(filters).every(([group, selected]) => !selected.length || (group === 'Duration'
      ? video.minutes !== null && selected.some(label => { const index = DURATION_OPTIONS.indexOf(label); return index >= 0 && video.minutes! * 60 >= DURATION_RANGES[index][0] && video.minutes! * 60 < DURATION_RANGES[index][1]; })
      : selected.some(tag => video.tags.includes(tag))));
  });
}
