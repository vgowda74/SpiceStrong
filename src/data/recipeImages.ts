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
  'spicestrong-meal-prep-lemon-chicken': {
    card: require('../../assets/images/recipes/meal-prep/chicken-five-containers.png'),
    steps: {
      0: require('../../assets/images/recipes/meal-prep/chicken-step-01-setup.png'),
      1: require('../../assets/images/recipes/meal-prep/chicken-step-02-rice.png'),
      2: require('../../assets/images/recipes/meal-prep/chicken-step-03-season.png'),
      3: require('../../assets/images/recipes/meal-prep/chicken-step-04-vegetables.png'),
      4: require('../../assets/images/recipes/meal-prep/chicken-step-05-roast.png'),
      5: require('../../assets/images/recipes/meal-prep/chicken-five-containers.png'),
      6: require('../../assets/images/recipes/meal-prep/chicken-step-07-store.png'),
      7: require('../../assets/images/recipes/meal-prep/chicken-step-08-reheat.png'),
    },
  },
  'spicestrong-meal-prep-overnight-oats': {
    card: require('../../assets/images/recipes/meal-prep/oats-five-jars.png'),
    steps: {
      0: require('../../assets/images/recipes/meal-prep/oats-step-01-setup.png'),
      1: require('../../assets/images/recipes/meal-prep/oats-step-02-base.png'),
      2: require('../../assets/images/recipes/meal-prep/oats-step-03-hydrate.png'),
      3: require('../../assets/images/recipes/meal-prep/oats-step-04-portion.png'),
      4: require('../../assets/images/recipes/meal-prep/oats-five-jars.png'),
      5: require('../../assets/images/recipes/meal-prep/oats-step-06-store.png'),
      6: require('../../assets/images/recipes/meal-prep/oats-five-jars.png'),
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
