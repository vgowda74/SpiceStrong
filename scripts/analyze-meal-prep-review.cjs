// Read-only nutrition lookup; saves evidence without publishing or changing recipes.
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const source = fs.readFileSync(path.resolve(__dirname, '../src/data/mealPrepRecipes.ts'), 'utf8');
const output = path.resolve(__dirname, '../output/recipe-review-2026-12-01');
const foodNames = {
  'Raw ground beef, 95% lean': 'beef ground 95% lean 5% fat raw',
  'Canned kidney beans, drained and rinsed weight': 'kidney beans canned drained',
  'Canned crushed tomatoes, including juice': 'tomatoes crushed canned',
  'Yellow onion, peeled and diced': 'onion raw',
  'Red bell peppers, trimmed and diced': 'red bell pepper raw',
  'Garlic, peeled and minced': 'garlic raw',
  'Ground mild chili powder': 'chili powder',
  'Smoked paprika': 'paprika',
  'Firm tofu, drained weight, approximately 17 g protein per 100 g': 'firm tofu',
  'Frozen shelled edamame': 'edamame frozen prepared',
  'Dry long-grain white rice': 'rice white long grain raw',
  'Carrots, trimmed and thinly sliced': 'carrots raw',
  'Reduced-sodium soy sauce': 'soy sauce reduced sodium',
  'Fresh ginger, peeled and finely grated': 'ginger root raw',
};
async function main() {
  fs.mkdirSync(output, { recursive: true });
  for (const block of source.split("    id: '").slice(1, 3)) {
    const id = block.split("'")[0];
    const section = block.split("ingredients: { '2-3 servings': [")[1].split("], '4-6 servings'")[0];
    const rows = [...section.matchAll(/name: '([^']+)', quantity: '([^']+)'/g)].map(m => ({ name: m[1], quantity: m[2] }));
    const evidence = [];
    for (const row of rows) {
      if (row.name.startsWith('Water')) { evidence.push({ ...row, water: true }); continue; }
      const query = `${row.quantity} ${foodNames[row.name] || row.name}`;
      const response = await fetch('https://api.edamam.com/api/nutrition-data?' + new URLSearchParams({ app_id: process.env.EDAMAM_APP_ID, app_key: process.env.EDAMAM_APP_KEY, ingr: query }), { signal: AbortSignal.timeout(25000) });
      if (!response.ok) throw new Error(`Nutrition provider returned HTTP ${response.status}`);
      const data = await response.json();
      const nutrients = data.totalNutrients;
      if (!nutrients || !Object.keys(nutrients).length) throw new Error(`No nutrition returned for ${row.name}`);
      evidence.push({ ...row, query, calories: nutrients.ENERC_KCAL?.quantity ?? data.calories, proteinG: nutrients.PROCNT?.quantity ?? 0, carbsG: nutrients.CHOCDF?.quantity ?? 0, fatG: nutrients.FAT?.quantity ?? 0, fiberG: nutrients.FIBTG?.quantity ?? 0, sodiumMg: nutrients.NA?.quantity ?? 0 });
    }
    const perContainer = {};
    for (const key of ['calories', 'proteinG', 'carbsG', 'fatG', 'fiberG', 'sodiumMg']) {
      perContainer[key] = Math.round(evidence.reduce((sum, row) => sum + (row[key] || 0), 0) / 5 * 10) / 10;
    }
    const report = { id, provider: 'Edamam Nutrition Data', portions: 5, status: 'provider_calculated_estimate_not_kitchen_tested', note: 'Generic ingredient matches; brands and cooked yield vary. Ingredient queries retained for review.', ingredients: evidence, perContainer };
    fs.writeFileSync(path.join(output, `${id}-nutrition.json`), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ id, perContainer }));
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
