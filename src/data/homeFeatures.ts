// Home and onboarding share the same eight destinations and visual identities.
import { HOME_TILE_ARTWORK } from './homeTileArtwork';
export const HOME_FEATURES = [
  { id: 'recipes', title: 'Recipes', artwork: HOME_TILE_ARTWORK.recipes, route: '/screens/ProteinSelectionScreen', image: require('@/assets/images/home-hub/optimized/recipes.jpg'),
    headline: 'Your next favorite meal is waiting.', body: 'Find high-protein recipes that fit your goals. Discover new favorites, create your own, and cook with clear step-by-step guidance.' },
  { id: 'eat-out', title: 'Eat Out Smart', artwork: HOME_TILE_ARTWORK.eatOut, route: '/screens/FoodOrderScreen', image: require('@/assets/images/home-hub/optimized/eat-out.jpg'),
    headline: 'Go out. Keep your goals in sight.', body: 'Find nearby restaurants. Compare dishes and their estimated calories and macros, so choosing what to order feels easier.' },
  { id: 'tracker', title: 'Cal Tracker', artwork: HOME_TILE_ARTWORK.tracker, route: '/screens/MealPlanScreen', image: require('@/assets/images/home-hub/optimized/tracker.jpg'),
    headline: 'Know what’s on your plate.', body: 'Snap it. Say it. Log it. From your morning coffee to a quick snack, review estimated calories and macros in one daily view.' },
  { id: 'planner', title: 'Meal Planner', artwork: HOME_TILE_ARTWORK.planner, route: '/screens/AutoMealPlanScreen', image: require('@/assets/images/home-hub/optimized/planner.jpg'),
    headline: 'Take the guesswork out of dinner.', body: 'Plan meals around your goals, schedule, and food choices. Choose recipes ahead of time and turn your plan into a ready-to-use shopping list.' },
  { id: 'workouts', title: 'Workout Planner', artwork: undefined, route: '/screens/WorkoutPlannerScreen', image: require('@/assets/images/workouts/optimized/my-workouts-cover.jpg'),
    headline: 'Your week. Your workouts. Your pace.', body: 'Build your own routine or explore strength, yoga, cardio, and more. Put workouts on your calendar and track what you complete.' },
  { id: 'scan-label', title: 'Scan Food Label', artwork: HOME_TILE_ARTWORK.scanLabel, route: '/screens/ScanLabelScreen', image: require('@/assets/images/home-hub/optimized/scan-label-results.jpg'),
    headline: 'Look past the front of the package.', body: 'Scan a food label to review its nutrition. With Pro, see four color-coded ratings for protein density, sugar and sodium, processing, and ingredients.' },
  { id: 'pantry', title: 'My Pantry', artwork: HOME_TILE_ARTWORK.pantry, route: '/screens/MyPantryScreen', image: require('@/assets/images/home-hub/optimized/pantry.jpg'),
    headline: 'More meals. Less pantry guesswork.', body: 'Keep ingredients and your shopping list together. Scan a grocery receipt, see what’s on hand, and find recipes to use it.' },
  { id: 'profile', title: 'My Profile', artwork: HOME_TILE_ARTWORK.profile, route: null, image: require('@/assets/images/home-hub/optimized/profile.jpg'),
    headline: 'Make your goals feel personal.', body: 'Set fitness goals, follow your progress, and choose foods that suit you. Explore body-scan estimates, dietary choices, and app preferences.' },
] as const;
