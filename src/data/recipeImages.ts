/**
 * Static image mappings for built-in recipes.
 * React Native requires static require() calls — they cannot be dynamic.
 * Add new recipe images here as you add Hero recipes.
 */
import { type ImageSourcePropType } from 'react-native';

export interface RecipeImageSet {
  card: ImageSourcePropType;
  steps: Record<number, ImageSourcePropType>; // keyed by step index (0-based)
}

const RECIPE_IMAGES: Record<string, RecipeImageSet> = {
  'spicestrong-meal-prep-beef-bean-chili': {
    card: require('../../assets/images/recipes/meal-prep/reviewed-additions/beef-five-containers.jpg'),
    steps: {
      0: require('../../assets/images/recipes/meal-prep/reviewed-additions/beef-setup.jpg'),
      1: require('../../assets/images/recipes/meal-prep/reviewed-additions/beef-vegetables.jpg'),
      2: require('../../assets/images/recipes/meal-prep/reviewed-additions/beef-brown.jpg'),
      3: require('../../assets/images/recipes/meal-prep/reviewed-additions/beef-spices.jpg'),
      4: require('../../assets/images/recipes/meal-prep/reviewed-additions/beef-simmer.jpg'),
      5: require('../../assets/images/recipes/meal-prep/reviewed-additions/beef-five-containers.jpg'),
      6: require('../../assets/images/recipes/meal-prep/reviewed-additions/beef-store.jpg'),
      7: require('../../assets/images/recipes/meal-prep/reviewed-additions/beef-reheat.jpg'),
    },
  },
  'spicestrong-meal-prep-ginger-tofu-edamame': {
    card: require('../../assets/images/recipes/meal-prep/reviewed-additions/tofu-five-containers.jpg'),
    steps: {
      0: require('../../assets/images/recipes/meal-prep/reviewed-additions/tofu-setup.jpg'),
      1: require('../../assets/images/recipes/meal-prep/reviewed-additions/tofu-rice.jpg'),
      2: require('../../assets/images/recipes/meal-prep/reviewed-additions/tofu-season.jpg'),
      3: require('../../assets/images/recipes/meal-prep/reviewed-additions/tofu-cook.jpg'),
      4: require('../../assets/images/recipes/meal-prep/reviewed-additions/tofu-five-containers.jpg'),
      5: require('../../assets/images/recipes/meal-prep/reviewed-additions/tofu-store.jpg'),
      6: require('../../assets/images/recipes/meal-prep/reviewed-additions/tofu-reheat.jpg'),
    },
  },
  'spicestrong-meal-prep-lemon-chicken': {
    card: require('../../assets/images/home-hub/optimized/chicken-meal-prep.jpg'),
    steps: {
      0: require('../../assets/images/recipes/meal-prep/optimized/chicken-step-01-setup.jpg'),
      1: require('../../assets/images/recipes/meal-prep/optimized/chicken-step-02-rice.jpg'),
      2: require('../../assets/images/recipes/meal-prep/optimized/chicken-step-03-season.jpg'),
      3: require('../../assets/images/recipes/meal-prep/optimized/chicken-step-04-vegetables.jpg'),
      4: require('../../assets/images/recipes/meal-prep/optimized/chicken-step-05-roast.jpg'),
      5: require('../../assets/images/home-hub/optimized/chicken-meal-prep.jpg'),
      6: require('../../assets/images/recipes/meal-prep/optimized/chicken-step-07-store.jpg'),
      7: require('../../assets/images/recipes/meal-prep/optimized/chicken-step-08-reheat.jpg'),
    },
  },
  'spicestrong-meal-prep-overnight-oats': {
    card: require('../../assets/images/recipes/meal-prep/optimized/oats-five-jars.jpg'),
    steps: {
      0: require('../../assets/images/recipes/meal-prep/optimized/oats-step-01-setup.jpg'),
      1: require('../../assets/images/recipes/meal-prep/optimized/oats-step-02-base.jpg'),
      2: require('../../assets/images/recipes/meal-prep/optimized/oats-step-03-hydrate.jpg'),
      3: require('../../assets/images/recipes/meal-prep/optimized/oats-step-04-portion.jpg'),
      4: require('../../assets/images/recipes/meal-prep/optimized/oats-five-jars.jpg'),
      5: require('../../assets/images/recipes/meal-prep/optimized/oats-step-06-store.jpg'),
      6: require('../../assets/images/recipes/meal-prep/optimized/oats-five-jars.jpg'),
    },
  },
  'spicestrong-pepper-chicken': {
    card: require('../../assets/images/recipes/spicestrong-pepper-chicken/card.jpg'),
    steps: {
      0: require('../../assets/images/recipes/spicestrong-pepper-chicken/step1.jpg'),
      1: require('../../assets/images/recipes/spicestrong-pepper-chicken/step2.jpg'),
      2: require('../../assets/images/recipes/spicestrong-pepper-chicken/step3.jpg'),
      3: require('../../assets/images/recipes/spicestrong-pepper-chicken/step4.jpg'),
      4: require('../../assets/images/recipes/spicestrong-pepper-chicken/step5.jpg'),
      5: require('../../assets/images/recipes/spicestrong-pepper-chicken/step6.jpg'),
    },
  },
};

/** Get the card image for a recipe, or undefined if none. */
export function getRecipeCardImage(recipeId: string): ImageSourcePropType | undefined {
  return RECIPE_IMAGES[recipeId]?.card;
}

/** Get the step image for a recipe at a given step index (0-based), or undefined if none. */
export function getRecipeStepImage(recipeId: string, stepIndex: number): ImageSourcePropType | undefined {
  return RECIPE_IMAGES[recipeId]?.steps[stepIndex];
}

export default RECIPE_IMAGES;
