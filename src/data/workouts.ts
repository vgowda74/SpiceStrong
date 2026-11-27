export const WORKOUTS = [
  { id: 'meditation', name: 'Meditation', icon: '🪷', description: 'Guided mindfulness & breathing practices', groups: { Practice: ['Mindfulness', 'Breath awareness', 'Body awareness', 'Self-compassion', 'Breathwork'], Pace: ['Gentle', 'Intensive'] } },
  { id: 'yoga', name: 'Yoga', icon: '🧘', description: 'Flow, balance & mindful movement', groups: { Style: ['Hatha', 'Vinyasa', 'Yin', 'Restorative', 'Chair yoga'], Focus: ['Flexibility', 'Balance', 'Relaxation', 'Core'] } },
  { id: 'stretching', name: 'Stretch & Flex', icon: '🙆', description: 'Mobility & everyday flexibility', groups: { Type: ['Static stretching', 'Dynamic stretching', 'Mobility', 'Warm up', 'Cool down'], Area: ['Full body', 'Hips', 'Back', 'Shoulders', 'Legs'], Position: ['Standing', 'Seated', 'Floor'] } },
  { id: 'strength', name: 'Strength Training', icon: '🏋️', description: 'Build strength, your way', groups: { Equipment: ['Bodyweight', 'Dumbbells', 'Kettlebells', 'Barbell', 'Resistance bands'], Focus: ['Full body', 'Upper body', 'Lower body', 'Core'], Format: ['Circuit', 'Traditional sets', 'Follow along'] } },
  { id: 'cardio', name: 'Cardio & HIIT', icon: '❤️', description: 'Get moving & build endurance', groups: { Type: ['Walking workout', 'Dance cardio', 'Aerobics', 'HIIT', 'Kickboxing'], Impact: ['Low impact', 'No jumping', 'High impact'], Position: ['Standing only', 'Floor exercises'] } },
  { id: 'running', name: 'Running', icon: '🏃', description: 'From first steps to intervals', groups: { Session: ['Run walk intervals', 'Easy run', 'Tempo run', 'Interval training', 'Warm up', 'Cool down'], Setting: ['Treadmill', 'Outdoor'], Format: ['Follow along', 'Technique drills'] } },
  { id: 'pilates', name: 'Pilates', icon: '🤸', description: 'Control, posture & core strength', groups: { Equipment: ['Mat Pilates', 'Reformer Pilates', 'Resistance band', 'Small ball', 'Light weights'], Focus: ['Full body', 'Core', 'Glutes', 'Posture'], Position: ['Standing Pilates', 'Floor Pilates'] } },
  { id: 'zumba', name: 'Zumba', icon: '💃', description: 'Dance, rhythm & energy', groups: { Format: ['Full class', 'Dance tutorial', 'Zumba Gold', 'Zumba Step'], Impact: ['Low impact', 'No jumping', 'High energy'], Rhythm: ['Salsa', 'Merengue', 'Cumbia', 'Reggaeton'] } },
  { id: 'calisthenics', name: 'Calisthenics', icon: '💪', description: 'Strength through bodyweight', groups: { Equipment: ['No equipment', 'Pull up bar', 'Gymnastic rings', 'Parallel bars'], Focus: ['Full body', 'Upper body', 'Lower body', 'Core'], Skill: ['Push up', 'Pull up', 'Dips', 'Handstand', 'Muscle up'] } },
  { id: 'imported', name: 'Imported Workouts', icon: '🎬', description: 'Your saved full-workout videos', groups: {} },
] as const;
export type WorkoutCategory = typeof WORKOUTS[number];
export type ExploreWorkoutCategory = Exclude<WorkoutCategory, { id: 'running' | 'imported' }>;
export const EXPLORE_WORKOUT_CATEGORIES: readonly ExploreWorkoutCategory[] = WORKOUTS.filter(
  (category): category is ExploreWorkoutCategory => category.id !== 'running' && category.id !== 'imported',
);
export type WorkoutFilters = Record<string, string[]>;
export const DURATION_OPTIONS = ['Under 10 min', '10–20 min', '20–30 min', '30–45 min', '45+ min'];
export const DURATION_RANGES = [[0, 600], [600, 1200], [1200, 1800], [1800, 2700], [2700, Infinity]];
export function workoutGroups(category: WorkoutCategory): Record<string, readonly string[]> {
  if (category.id === 'imported') return {};
  return { Duration: DURATION_OPTIONS, Level: ['Beginner', 'Intermediate', 'Advanced'], ...category.groups };
}
