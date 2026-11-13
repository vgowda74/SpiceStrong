import { accountPreferences } from '@/services/accountData';
import { groceryNameKey, appendUniqueGroceries } from '../src/utils/groceryItems';

// One snapshot makes cross-list transfers a single storage write. Old keys are
// read only when migrating an existing install; they remain untouched as backup.
const INVENTORY_KEY = 'spicestrong_inventory_v2';
const PANTRY_KEY = 'spicestrong_pantry';
const GROCERY_LIST_KEY = 'spicestrong_grocery_shopping_list';
export interface PantryItem {
  name: string;
  category: 'PROTEIN' | 'VEGETABLE' | 'FRUIT' | 'DAIRY' | 'GRAIN' | 'CONDIMENT' | 'SPICE' | 'PANTRY';
  quantity: string;
  state?: 'raw' | 'cooked' | 'frozen' | 'canned';
  addedAt: number;
  checked?: boolean;
}
export interface GroceryItem {
  name: string;
  quantity: string;
  fromRecipe?: string;
  checked: boolean;
  source?: 'manual' | 'mealplan' | 'recipe';
}
type Inventory = { pantry: PantryItem[]; grocery: GroceryItem[] };
const key = groceryNameKey;

// Same category precedence as SpiceChef, with word boundaries to avoid treating
// eggplant as eggs or a teaspoon as tea. Persist SpiceStrong's existing enum.
export function categorizePantryItem(name: string): PantryItem['category'] {
  const n = key(name);
  if (/\b(milk|cheese|yogurt|yoghurt|cream|butter|paneer|ghee|curd|whey)\b/.test(n)) return 'DAIRY';
  if (/\b(chicken|beef|pork|lamb|goat|fish|salmon|tuna|shrimp|prawn|tofu|egg|turkey|sausage|bacon|tempeh|lentil|chickpea)\b/.test(n)) return 'PROTEIN';
  if (/\b(apple|banana|orange|mango|lemon|lime|berry|grape|melon|peach|pear|avocado|coconut|pineapple|strawberry)\b/.test(n)) return 'FRUIT';
  if (/\b(salt|black pepper|white pepper|cumin|turmeric|chili powder|cinnamon|paprika|oregano|basil|thyme|rosemary|coriander|garam|masala|nutmeg|clove|cardamom|saffron)\b/.test(n)) return 'SPICE';
  if (/\b(onion|garlic|tomato|potato|carrot|spinach|broccoli|pepper|celery|corn|pea|bean|cabbage|lettuce|cucumber|zucchini|mushroom|eggplant|cauliflower|ginger)\b/.test(n)) return 'VEGETABLE';
  if (/\b(rice|flour|bread|pasta|noodle|oat|cereal|quinoa|wheat|tortilla)\b/.test(n)) return 'GRAIN';
  if (/\b(oil|vinegar|sauce|ketchup|mustard|mayo|honey|syrup|dressing)\b/.test(n)) return 'CONDIMENT';
  return 'PANTRY';
}
function mergeGroceries(items: GroceryItem[]): GroceryItem[] {
  const manualNames = new Set(items.filter(item => (item.source ?? (item.fromRecipe ? 'recipe' : 'manual')) === 'manual').map(item => key(item.name)));
  return appendUniqueGroceries(items.map(item => ({ ...item, amount: item.quantity })), [])
    .map(({ amount, ...item }) => ({ ...item, quantity: amount || '', source: manualNames.has(key(item.name)) ? 'manual' as const : item.source ?? (item.fromRecipe ? 'recipe' : 'manual') }));
}
function uniquePantry(items: PantryItem[]): PantryItem[] {
  const seen = new Set<string>();
  return items.filter(item => { const name = key(item.name); if (!name || seen.has(name)) return false; seen.add(name); return true; });
}
function parseList<T>(raw: string | null): T[] {
  if (!raw) return [];
  const value = JSON.parse(raw);
  if (!Array.isArray(value)) throw new Error('Saved inventory could not be read.');
  return value;
}
async function readInventory(): Promise<Inventory> {
  const raw = await accountPreferences.getItem(INVENTORY_KEY);
  if (raw) {
    const value = JSON.parse(raw) as Inventory;
    if (!Array.isArray(value.pantry) || !Array.isArray(value.grocery)) throw new Error('Saved inventory could not be read.');
    return value;
  }
  const [pantry, grocery] = await Promise.all([accountPreferences.getItem(PANTRY_KEY), accountPreferences.getItem(GROCERY_LIST_KEY)]);
  return { pantry: uniquePantry(parseList<PantryItem>(pantry)), grocery: mergeGroceries(parseList<GroceryItem>(grocery)) };
}
let writes: Promise<void> = Promise.resolve();
function change<T>(update: (state: Inventory) => T): Promise<T> {
  const task = writes.then(async () => {
    const state = await readInventory();
    const result = update(state);
    await accountPreferences.setItem(INVENTORY_KEY, JSON.stringify(state));
    return result;
  });
  writes = task.then(() => undefined, () => undefined);
  return task;
}
export async function getPantryItems(): Promise<PantryItem[]> { await writes; return (await readInventory()).pantry; }
export async function getGroceryList(): Promise<GroceryItem[]> { await writes; return (await readInventory()).grocery; }
export const savePantryItems = (items: PantryItem[]) => change(s => { s.pantry = uniquePantry(items); });
export const saveGroceryList = (items: GroceryItem[]) => change(s => { s.grocery = mergeGroceries(items); });
export const clearPantry = () => change(s => { s.pantry = []; });
export const removePantryItem = (name: string) => change(s => { s.pantry = s.pantry.filter(i => key(i.name) !== key(name)); });
export const removeFromGroceryList = (name: string) => change(s => { s.grocery = s.grocery.filter(i => key(i.name) !== key(name)); });
export const toggleGroceryItem = (name: string) => change(s => { const item = s.grocery.find(i => key(i.name) === key(name)); if (item) item.checked = !item.checked; });
export const togglePantryItem = (name: string) => change(s => { const item = s.pantry.find(i => key(i.name) === key(name)); if (item) item.checked = !item.checked; });
export const setPantrySelection = (names: string[], checked: boolean) => change(s => {
  const selected = new Set(names.map(key)); s.pantry.forEach(i => { if (selected.has(key(i.name))) i.checked = checked; });
});
export const deletePantryItems = (names: string[]) => change(s => { const selected = new Set(names.map(key)); s.pantry = s.pantry.filter(i => !selected.has(key(i.name))); });
export const addPantryItem = (item: Omit<PantryItem, 'addedAt'>) => change(s => {
  if (!s.pantry.some(i => key(i.name) === key(item.name))) s.pantry.push({ ...item, category: categorizePantryItem(item.name), addedAt: Date.now(), checked: false });
});
export const addPantryItemsBatch = (items: Omit<PantryItem, 'addedAt'>[]) => change(s => {
  for (const item of items) if (!s.pantry.some(i => key(i.name) === key(item.name))) s.pantry.push({ ...item, category: categorizePantryItem(item.name), addedAt: Date.now(), checked: false });
});
export const addToGroceryList = (item: Omit<GroceryItem, 'checked'>) => change(s => {
  s.grocery = mergeGroceries([...s.grocery, { ...item, checked: false }]);
  if (!item.fromRecipe && (!item.source || item.source === 'manual')) s.pantry = s.pantry.filter(i => key(i.name) !== key(item.name));
});
export const movePantryToGrocery = (names: string[]) => change(s => {
  const selected = new Set(names.map(key));
  s.grocery = mergeGroceries([...s.grocery, ...s.pantry.filter(i => selected.has(key(i.name))).map(i => ({ name: i.name, quantity: i.quantity, checked: false, source: 'manual' as const }))]);
  s.pantry = s.pantry.filter(i => !selected.has(key(i.name)));
});
export const moveGroceryToPantry = (names: string[]) => change(s => {
  const selected = new Set(names.map(key));
  for (const item of s.grocery.filter(i => selected.has(key(i.name)))) if (!s.pantry.some(i => key(i.name) === key(item.name))) s.pantry.push({ name: item.name, quantity: item.quantity, category: categorizePantryItem(item.name), addedAt: Date.now(), checked: false });
  s.grocery = s.grocery.filter(i => !selected.has(key(i.name)));
});
export const addScannedPantryItems = (items: Omit<PantryItem, 'addedAt'>[]) => change(s => {
  let added = 0, skipped = 0;
  for (const item of items) {
    if (s.pantry.some(i => key(i.name) === key(item.name))) { skipped++; continue; }
    s.pantry.push({ ...item, category: categorizePantryItem(item.name), addedAt: Date.now(), checked: false }); added++;
  }
  const purchased = new Set(items.map(i => key(i.name)));
  const before = s.grocery.length;
  s.grocery = s.grocery.filter(i => !purchased.has(key(i.name)));
  return { added, skipped, removed: before - s.grocery.length };
});
export const updatePantryItem = (original: string, name: string, quantity: string) => change(s => {
  const item = s.pantry.find(i => key(i.name) === key(original));
  if (!item) return;
  if (s.pantry.some(i => i !== item && key(i.name) === key(name))) throw new Error('This item is already in your pantry. Edit that item instead.');
  Object.assign(item, { name, quantity, category: categorizePantryItem(name) });
});
export const updateGroceryItem = (original: string, name: string, quantity: string) => change(s => {
  const item = s.grocery.find(i => key(i.name) === key(original));
  if (!item) return;
  Object.assign(item, { name, quantity }); s.grocery = mergeGroceries(s.grocery);
});
export const generateSmartGroceryList = (needed: { name: string; quantity: string; fromRecipe?: string }[]) => change(s => {
  const pantryNames = new Set(s.pantry.map(i => key(i.name)));
  const manual = s.grocery.filter(i => (i.source ?? (i.fromRecipe ? 'recipe' : 'manual')) === 'manual');
  const manualNames = new Set(manual.map(i => key(i.name)));
  // A manual quantity overrides the generated amount, so rebuilding cannot
  // repeatedly add meal-plan quantities to an entry the user chose to keep.
  s.grocery = mergeGroceries([...manual, ...needed.filter(i => !pantryNames.has(key(i.name)) && !manualNames.has(key(i.name))).map(i => ({ ...i, checked: false, source: 'mealplan' as const }))]);
  return s.grocery;
});
export async function getPantryIngredientNames(): Promise<string[]> { return (await getPantryItems()).map(i => i.name.toLowerCase()); }

export function getInventoryCategory(name: string): string {
  if (/\b(water|tea|coffee|juice|soda|wine|beer)\b/i.test(name)) return 'Beverages';
  const labels: Record<PantryItem['category'], string> = { PROTEIN: 'Proteins', VEGETABLE: 'Vegetables', FRUIT: 'Fruits', DAIRY: 'Dairy', GRAIN: 'Grains', CONDIMENT: 'Condiments', SPICE: 'Spices', PANTRY: 'Pantry' };
  return labels[categorizePantryItem(name)];
}
export const setGrocerySelection = (names: string[], checked: boolean) => change(s => {
  const selected = new Set(names.map(key)); s.grocery.forEach(i => { if (selected.has(key(i.name))) i.checked = checked; });
});
