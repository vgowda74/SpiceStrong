import type { ImageSourcePropType } from 'react-native';
import { INGREDIENT_CUTOUTS } from './ingredientCutoutMap';
import { LEGACY_INGREDIENT_CUTOUTS } from './legacyIngredientCutoutMap';

// Preserve the original photography. The yellow onion is a last-resort asset
// for that vegetable where the original catalog has no matching photograph.
const ONION = require('../../assets/images/ingredients/cutouts/onion.png');

const WORD_ALIASES: Record<string, string> = {
  tomatoes: 'tomato', potatoes: 'potato', onions: 'onion', leaves: 'leaf',
  chillies: 'chili', chilies: 'chili', chiles: 'chili', chilli: 'chili',
  prawns: 'shrimp', prawn: 'shrimp', aubergine: 'eggplant', courgette: 'zucchini',
};
const QUALITY_WORDS = /\b(?:fresh|raw|organic|ripe|small|medium|large|optional)\b/g;
// These change a cut, not the ingredient itself. Keep powder, ground, paste,
// canned, dried, colors and other product forms in the matching text.
const PREPARATION_WORDS = /\b(?:finely|roughly|thinly|thickly|chopped|diced|sliced|minced|grated|shredded|peeled|seeded|deseeded|trimmed|washed|rinsed|drained|boneless|skinless)\b/g;
// These legacy source labels do not reliably identify the photographed food.
// Keep their original files, but let the caller use an icon instead of a wrong
// ingredient photograph. The catalog still supplies any verified exact match.
const UNVERIFIED_LEGACY_NAMES = new Set([
  'cc', 'gg', 'hhh', 'large p ns', 'canned tuna in water',
  'mustard seeds', 'spinach leaves', 'kasuri methi',
]);

function normalize(name: string, removePreparation = false): string {
  let text = name.toLowerCase().replace(/\(s\)/g, 's')
    .replace(/\b\d+(?:\.\d+)?\s*%/g, ' ')
    .replace(/\b\d+(?:[./]\d+)?\s*(?:kg|mg|g|lbs?|oz|ml|l|cups?|tbsp|tsp|tablespoons?|teaspoons?|ounces?|grams?)\b/g, ' ')
    .replace(/^\s*\d+(?:[./]\d+)?\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(?:to taste|as needed|for garnish|for garnishing|for serving)\b/g, ' ')
    .replace(QUALITY_WORDS, ' ');
  if (removePreparation) text = text.replace(PREPARATION_WORDS, ' ');
  return text.trim().split(/\s+/).map(word => {
    if (WORD_ALIASES[word]) return WORD_ALIASES[word];
    if (word.length > 4 && word.endsWith('ies')) return word.slice(0, -3) + 'y';
    if (word.length > 3 && word.endsWith('s') && !/(?:ss|us)$/.test(word)) return word.slice(0, -1);
    return word;
  }).join(' ');
}

type Cutout = { name: string; image: ImageSourcePropType };
function catalog(removePreparation: boolean): Cutout[] {
  const matches = new Map<string, ImageSourcePropType>();
  for (const sources of [INGREDIENT_CUTOUTS, LEGACY_INGREDIENT_CUTOUTS]) {
    for (const [name, image] of Object.entries(sources)) {
      if (sources === LEGACY_INGREDIENT_CUTOUTS && UNVERIFIED_LEGACY_NAMES.has(name)) continue;
      const key = normalize(name, removePreparation);
      if (key && !matches.has(key)) matches.set(key, image);
    }
  }
  return [...matches].map(([name, image]) => ({ name, image })).sort((a, b) => b.name.length - a.name.length);
}
const EXACT_CUTOUTS = catalog(false);
const PREPARED_CUTOUTS = catalog(true);

function findCutout(text: string, entries: Cutout[]): ImageSourcePropType | undefined {
  if (!text) return undefined;
  const bounded = ` ${text} `;
  for (const entry of entries) {
    const phrase = ` ${entry.name} `;
    if (!bounded.includes(phrase)) continue;
    // Match in one direction only. Reject leftover food/form qualifiers rather
    // than turning "white wine vinegar" into "wine" or "almond milk" into milk.
    if (!bounded.replace(phrase, ' ').trim()) return entry.image;
  }
  return undefined;
}

export function getIngredientCutout(name: string): ImageSourcePropType | undefined {
  const exact = findCutout(normalize(name), EXACT_CUTOUTS);
  if (exact !== undefined) return exact;
  const text = normalize(name, true);
  if (text === 'spinach leaf') return findCutout('spinach', EXACT_CUTOUTS);
  const prepared = findCutout(text, PREPARED_CUTOUTS);
  if (prepared !== undefined) return prepared;
  // A fresh whole vegetable is never a substitute for powder, sauce, another
  // color, or a mixed ingredient. Keep the photographed tomato for whole fruit.
  if (/^(?:(?:whole|yellow)\s+)*onion$/.test(text)) return ONION;
  if (text === 'whole tomato') return findCutout('tomato', EXACT_CUTOUTS);
  return undefined;
}
