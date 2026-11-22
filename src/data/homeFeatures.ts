// Home and onboarding share the same eight destinations and visual identities.
import { HOME_TILE_ARTWORK } from './homeTileArtwork';
export const HOME_FEATURES = [
  { id: 'recipes', title: 'Recipes', artwork: HOME_TILE_ARTWORK.recipes, route: '/screens/ProteinSelectionScreen', image: require('@/assets/images/home-hub/optimized/recipes.jpg'),
    headline: 'Your next favorite meal is waiting.', body: 'Find high-protein recipes by ingredient, discover something new, or create your own. Follow clear cooking steps from the first chop to the final bite.' },
  { id: 'eat-out', title: 'Eat Out Smart', artwork: HOME_TILE_ARTWORK.eatOut, route: '/screens/FoodOrderScreen', image: require('@/assets/images/home-hub/optimized/eat-out.jpg'),
    headline: 'Go out. Keep your goals in sight.', body: 'Find nearby restaurants, explore their menus, and compare dishes with estimated calories and macros. Spend less time guessing what to order.' },
  { id: 'tracker', title: 'Cal Tracker', artwork: HOME_TILE_ARTWORK.tracker, route: '/screens/MealPlanScreen', image: require('@/assets/images/home-hub/optimized/tracker.jpg'),
    headline: 'Know what’s on your plate.', body: 'Speak a meal, scan your food, or add a recipe. Review the estimates and see your calories, protein, carbs, fat, and water together in one daily view.' },
  { id: 'planner', title: 'Meal Planner', artwork: HOME_TILE_ARTWORK.planner, route: '/screens/AutoMealPlanScreen', image: require('@/assets/images/home-hub/optimized/planner.jpg'),
    headline: 'Take the guesswork out of dinner.', body: 'Build a meal plan around your goals and food choices. Pick your recipes ahead of time and turn your plan into a practical shopping list.' },
  { id: 'workouts', title: 'Workout Planner', artwork: undefined, route: '/screens/WorkoutPlannerScreen', image: require('@/assets/images/workouts/optimized/my-workouts-cover.jpg'),
    headline: 'Make movement part of your week.', body: 'Create your own workout plan, explore strength, yoga, cardio and more, and add workouts to the days that suit you. Open your weekly calendar and start moving.' },
  { id: 'scan-label', title: 'Scan Food Label', artwork: HOME_TILE_ARTWORK.scanLabel, route: '/screens/ScanLabelScreen', image: require('@/assets/images/home-hub/optimized/scan-label-results.jpg'),
    headline: 'Look past the front of the package.', body: 'Scan a label or barcode to review nutrition. With Pro, explore the four color-coded rating bars for protein density, sugar and sodium, processing, and ingredients.' },
  { id: 'pantry', title: 'My Pantry', artwork: HOME_TILE_ARTWORK.pantry, route: '/screens/MyPantryScreen', image: require('@/assets/images/home-hub/optimized/pantry.jpg'),
    headline: 'Make more of what you already have.', body: 'Keep your kitchen ingredients in one place, scan grocery receipts, and use your pantry to help decide what to cook next.' },
  { id: 'profile', title: 'My Profile', artwork: HOME_TILE_ARTWORK.profile, route: null, image: require('@/assets/images/home-hub/optimized/profile.jpg'),
    headline: 'Your goals. Your choices. Your progress.', body: 'Set your fitness goals, review your progress, and update your dietary choices. Find body-scan estimates within Fitness Goals and personalize the app in App Preferences.' },
] as const;
