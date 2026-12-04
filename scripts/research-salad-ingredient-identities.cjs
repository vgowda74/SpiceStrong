// Resumable nutrition identity research only; never publishes or retries a failed credential.
require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const dir = path.resolve(__dirname, '../output/recipe-expansion-2026-12-04');
const file = path.join(dir, 'ingredient-identities.json');
const queries = {
  chicken: 'chicken breast skinless boneless raw', tuna: 'tuna light canned in water drained solids',
  salmon: 'salmon Atlantic farmed raw', shrimp: 'shrimp raw', pork: 'pork tenderloin separable lean only raw',
  eggs: 'egg whole raw fresh', whites: 'egg white raw fresh', tofu: 'tofu firm prepared with calcium sulfate',
  yogurt: 'yogurt Greek plain nonfat', cottage: 'cottage cheese lowfat 2 percent milkfat',
  tvp: 'textured vegetable protein dry', lentils: 'lentils mature seeds cooked boiled without salt',
  chickpeas: 'chickpeas canned drained solids', whiteBeans: 'white beans canned drained solids',
  blackBeans: 'black beans canned drained solids', edamame: 'edamame frozen unprepared shelled',
  quinoa: 'quinoa uncooked', rice: 'rice brown long grain raw', soba: 'soba noodles dry',
  lettuce: 'lettuce cos or romaine raw', cucumber: 'cucumber with peel raw', tomatoes: 'tomatoes red ripe raw',
  cabbage: 'cabbage raw', carrots: 'carrots raw', pepper: 'peppers sweet red raw',
  broccoli: 'broccoli raw', spinach: 'spinach raw', beet: 'beets cooked boiled drained',
  apple: 'apples raw with skin', orange: 'oranges raw all commercial varieties', mango: 'mangos raw',
  corn: 'sweet corn yellow frozen kernels unprepared', potato: 'sweet potato raw unprepared',
  onion: 'onions raw', parsley: 'parsley fresh', cilantro: 'coriander leaves raw',
  mint: 'spearmint fresh', lemon: 'lemon juice raw', lime: 'lime juice raw',
  garlic: 'garlic raw', ginger: 'ginger root raw', oil: 'olive oil',
  peanuts: 'peanuts dry roasted without salt', sesame: 'sesame seeds whole dried',
  tahini: 'sesame butter tahini from roasted kernels', mustard: 'mustard prepared yellow',
  soySauce: 'soy sauce reduced sodium', vinegar: 'vinegar rice', cumin: 'spices cumin seed',
  paprika: 'spices paprika', peppercorn: 'spices pepper black', oregano: 'spices oregano dried',
  cinnamon: 'spices cinnamon ground', salt: 'salt table', chili: 'spices chili powder',
  whiteBeansCooked: 'white beans cooked', blackBeansCooked: 'black beans cooked',
  chickpeasCooked: 'chickpeas cooked', sobaDry: 'japanese soba noodles dry',
};
async function main() {
  fs.mkdirSync(dir, { recursive: true });
  const saved = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { approved: false, rows: [] };
  const app_id = process.env.EDAMAM_FOOD_APP_ID || process.env.EXPO_PUBLIC_EDAMAM_FOOD_APP_ID;
  const app_key = process.env.EDAMAM_FOOD_APP_KEY || process.env.EXPO_PUBLIC_EDAMAM_FOOD_APP_KEY;
  if (!app_id || !app_key) throw Error('Food identity credentials unavailable');
  for (const [key, query] of Object.entries(queries)) {
    if (saved.rows.some(row => row.key === key && row.status === 200)) continue;
    if (saved.lastError && [401, 403, 429].includes(saved.lastError.status)) {
      console.log('Stopped: previous provider failure requires review.'); return;
    }
    await new Promise(resolve => setTimeout(resolve, 2200));
    const response = await fetch('https://api.edamam.com/api/food-database/v2/parser?' + new URLSearchParams({ app_id, app_key, ingr: query, nutritionType: 'cooking' }), { signal: AbortSignal.timeout(25000) });
    if (!response.ok) {
      saved.lastError = { key, status: response.status, checkedAt: new Date().toISOString() };
      fs.writeFileSync(file, JSON.stringify(saved, null, 2));
      console.log('Stopped at provider status ' + response.status); return;
    }
    const data = await response.json(), seen = new Set();
    const candidates = [...(data.parsed || []), ...(data.hints || [])].flatMap(item => {
      const f = item.food;
      if (!f || seen.has(f.foodId)) return [];
      seen.add(f.foodId);
      return [{ foodId: f.foodId, label: f.label, knownAs: f.knownAs, category: f.category, brand: f.brand, nutrientsPer100g: f.nutrients }];
    }).slice(0, 12);
    saved.rows.push({ key, query, status: 200, checkedAt: new Date().toISOString(), identityApproved: false, candidates });
    fs.writeFileSync(file, JSON.stringify(saved, null, 2));
    console.log(JSON.stringify({ key, candidates: candidates.slice(0, 2).map(c => c.label) }));
  }
}
main().catch(() => { console.error('Research stopped; cached evidence retained.'); process.exitCode = 1; });
