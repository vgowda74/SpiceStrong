import type { ImageSourcePropType } from 'react-native';

export type ArtworkDiet = 'vegetarian' | 'vegan' | 'mixed';

const PANEER = require('@/assets/images/recipes/Healthy Paneer Masala/hero.jpg');
const TOFU = require('@/assets/images/Protein/Tofu.jpg');
const BEANS = require('@/assets/images/Protein/Beans.jpg');
const SOY = require('@/assets/images/Protein/Soy.jpg');
const VEGETARIAN_MEAL_PREP = require('@/assets/images/home-hub/optimized/vegetarian-meal-prep.jpg');
const VEGETARIAN_RESTAURANT = require('@/assets/images/home-hub/optimized/eat-out-vegetarian-restaurant.jpg');

// Promotional artwork only: never replace a real recipe or logged meal's photo.
// Paneer and the overnight-oat jars contain dairy, so vegan artwork stays separate.
const FEATURE_IMAGES: Record<Exclude<ArtworkDiet, 'mixed'>, Record<string, ImageSourcePropType>> = {
  vegetarian: {
    recipes: PANEER,
    'discover-recipes': PANEER,
    'my-recipes': PANEER,
    'eat-out': VEGETARIAN_RESTAURANT,
    tracker: BEANS,
    planner: VEGETARIAN_MEAL_PREP,
  },
  vegan: {
    recipes: TOFU,
    'discover-recipes': TOFU,
    'my-recipes': TOFU,
    'eat-out': VEGETARIAN_RESTAURANT,
    tracker: SOY,
    planner: BEANS,
  },
};

const RECIPE_CREATION_IMAGES: Record<Exclude<ArtworkDiet, 'mixed'>, ImageSourcePropType[]> = {
  vegetarian: [PANEER, TOFU, VEGETARIAN_MEAL_PREP],
  vegan: [TOFU, BEANS, SOY],
};

export function getDietaryFeatureImage(id: string, fallback: ImageSourcePropType, diet: ArtworkDiet): ImageSourcePropType {
  return diet === 'mixed' ? fallback : FEATURE_IMAGES[diet][id] ?? fallback;
}

export function getRecipeCreationImage(index: number, fallback: ImageSourcePropType, diet: ArtworkDiet): ImageSourcePropType {
  return diet === 'mixed' ? fallback : RECIPE_CREATION_IMAGES[diet][index] ?? fallback;
}
