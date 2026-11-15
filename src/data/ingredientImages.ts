/**
 * Transparent thumbnails made from the existing ingredient photo library.
 */
import { type ImageSourcePropType } from 'react-native';
import { getIngredientCutout } from './ingredientCutouts';

/**
 * Return a reliable cutout match, or let the caller use its existing icon.
 * Never bring back an opaque original through the old fuzzy JPG lookup.
 */
export function getIngredientImage(name: string): ImageSourcePropType | undefined {
  return getIngredientCutout(name);
}
