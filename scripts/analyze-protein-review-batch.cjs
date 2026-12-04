// Read-only provider lookups. Writes review evidence, never publishes recipes.
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const dir = path.resolve(__dirname, '../output/recipe-review-2026-12-01');
const cacheFile = path.join(dir, 'ingredient-nutrition-cache.json');
const cache = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile)) : {};
const aliases = {
  'skinless chicken breast, raw, thin cutlets': 'chicken breast skinless boneless raw',
  'lamb leg, raw, lean meat only, finely minced': 'lamb leg lean meat raw',
  'ground goat meat, raw, lean': 'goat raw',
  'pork tenderloin, raw, trimmed': 'pork tenderloin raw',
  'beef sirloin, raw, trimmed, thin strips': 'beef sirloin lean raw',
  'textured soy protein chunks, dry': 'textured vegetable protein dry',
  'low fat paneer, diced': 'low fat paneer',
  'whole eggs, raw, without shells': 'egg whole raw',
  'pasteurized liquid egg whites': 'egg white raw',
  'whey protein powder, chocolate flavored': 'whey protein powder',
};
const keys = { calories: 'ENERC_KCAL', protein: 'PROCNT', carbs: 'CHOCDF', fat: 'FAT',
  fiber: 'FIBTG', sugar: 'SUGAR', sodium: 'NA', cholesterol: 'CHOLE', saturatedFat: 'FASAT', iron: 'FE', calcium: 'CA' };
async function main() {
  const plan = JSON.parse(fs.readFileSync(path.join(dir, 'batch-plan.json')));
  const summaries = [];
  let rateLimited = false;
  for (const concept of plan.concepts) {
    const filename = path.join(dir, concept.protein + '.json');
    const record = JSON.parse(fs.readFileSync(filename));
    const evidence = [];
    for (const ingredient of record.recipe.ingredients) {
      const name = ingredient.name;
      const query = `${ingredient.qtySmall} ${aliases[name] || name}`;
      if (name === 'water') { evidence.push({ ...ingredient, query, nutrients: {} }); continue; }
      try {
        if (!cache[query]) {
          await new Promise(resolve => setTimeout(resolve, 1800));
          const response = await fetch('https://api.edamam.com/api/nutrition-data?' + new URLSearchParams({
            app_id: process.env.EDAMAM_APP_ID, app_key: process.env.EDAMAM_APP_KEY, ingr: query,
          }), { signal: AbortSignal.timeout(25000) });
          if (!response.ok) {
            if (response.status === 429) rateLimited = true;
            throw new Error(`Nutrition provider HTTP ${response.status}`);
          }
          const data = await response.json();
          if (!data.totalNutrients?.ENERC_KCAL) throw new Error('No nutrient match');
          cache[query] = { nutrients: Object.fromEntries(Object.entries(keys).map(([key, code]) =>
            [key, data.totalNutrients[code]?.quantity ?? 0])), weightG: data.totalWeight,
            matchedFoods: (data.ingredients || []).flatMap(item => item.parsed || []).map(item => ({ food: item.food, weight: item.weight })) };
          fs.writeFileSync(cacheFile, JSON.stringify(cache, null, 2));
        }
        evidence.push({ ...ingredient, query, ...cache[query] });
      } catch (error) {
        evidence.push({ ...ingredient, query, error: String(error.message).replace(/https?:\/\/\S+/g, '[provider]') });
        if (rateLimited) break;
      }
    }
    // This generic query currently resolves to a cottage-cheese-like profile
    // (81 kcal / 10.4 g protein per 100 g), not a verified low-fat paneer label.
    // Keep the raw evidence for review but withhold the recipe total.
    if (concept.protein === 'paneer') {
      const paneer = evidence.find(item => item.name === 'low fat paneer, diced');
      if (paneer) paneer.error = 'Unverified paneer identity: replace generic query with a named manufacturer label and drained weight';
    }
    if (concept.protein === 'whey') {
      const whey = evidence.find(item => item.name === 'whey protein powder, chocolate flavored');
      if (whey) whey.error = 'Generic whey query omits chocolate flavor and brand; choose a named product label';
    }
    const unresolved = evidence.filter(item => item.error);
    if (rateLimited) { console.log('Rate limit reached; cached evidence retained. Resume later.'); return; }
    // Never represent missing ingredients as zero and publish a partial batch total.
    const nutrition = unresolved.length ? null : Object.fromEntries(Object.keys(keys).map(key => [key,
      Math.round(evidence.reduce((sum, item) => sum + (item.nutrients?.[key] || 0), 0) / record.recipe.servings * 10) / 10]));
    const density = nutrition?.calories ? nutrition.protein / nutrition.calories * 100 : 0;
    const matchReviewRequired = evidence.filter(item => item.name !== 'water' && !item.matchedFoods?.length).map(item => item.name);
    const report = { protein: concept.protein, source: 'Edamam ingredient queries', portions: record.recipe.servings,
      status: unresolved.length ? 'unresolved_ingredient_matches' : 'provider_estimate_requires_match_review',
      nutritionEstimate: nutrition, proteinGramsPer100Calories: Math.round(density * 10) / 10,
      highProteinDensityPass: !unresolved.length && density >= 6.5,
      matchReviewRequired,
      publicationReady: false,
      note: 'Generic matches are estimates, not brand-specific or kitchen tested. Review matched foods, lean percentages, drained weights and cooking yield before publication.',
      ingredients: evidence };
    fs.writeFileSync(path.join(dir, concept.protein + '-nutrition.json'), JSON.stringify(report, null, 2));
    summaries.push({ protein: concept.protein, status: report.status, unresolved: unresolved.map(item => item.name),
      highProteinDensityPass: report.highProteinDensityPass, nutritionEstimate: nutrition });
    fs.writeFileSync(path.join(dir, 'protein-nutrition-summary.json'), JSON.stringify(summaries, null, 2));
    console.log(nutrition
      ? `${concept.protein}: ${Math.round(nutrition.calories)} kcal, ${nutrition.protein} g protein estimated per serving; ingredient identity still requires review`
      : `${concept.protein}: ${unresolved.length} unmatched ingredients; totals withheld`);
  }
}
main().catch(() => { console.error('Nutrition batch stopped; saved evidence can be resumed.'); process.exitCode = 1; });
