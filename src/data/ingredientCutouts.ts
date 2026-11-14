import type { ImageSourcePropType } from 'react-native';

// Transparent ingredient assets. Keep this separate from the generated JPG map
// so downloading the catalog cannot overwrite the cutout replacements.
const ONION = require('../../assets/images/ingredients/cutouts/onion.png');
const TOMATO = require('../../assets/images/ingredients/cutouts/tomato.png');

export function getIngredientCutout(name: string): ImageSourcePropType | undefined {
  const text = name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  // A whole fresh vegetable must not stand in for its powder, sauce or paste.
  if (/\bonions?\b/.test(text)
    && !/\b(?:powder|granules|dried|fried|crispy|pickled|spring|green|red|shallots?)\b/.test(text)) return ONION;
  if (/\b(?:tomato|tomatoes)\b/.test(text)
    && !/\b(?:paste|powder|sauce|puree|pureed|juice|ketchup|soup|canned|tinned|sun|dried|crushed)\b/.test(text)) return TOMATO;
  return undefined;
}
