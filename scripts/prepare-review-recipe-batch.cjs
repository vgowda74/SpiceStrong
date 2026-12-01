/** Creates isolated JSON drafts only. Never inserts recipes or uploads images. */
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');
const { callClaude, validateProtein } = require('./generate-recipes');
const { generateRecipeFingerprint } = require('./lib/recipeFingerprint');

const output = path.resolve(__dirname, '../output/recipe-review-2026-12-01');
const concepts = [
  ['chicken', 'Chicken Piccata with White Beans', 'Italian-inspired lemon-caper skillet, no cream'],
  ['fish', 'Mustard Dill Cod with Warm Lentil Salad', 'Baked cod with mustard and dill; ready-cooked lentil and cucumber salad; no tomato-olive fish stew'],
  ['lamb', 'Lean Lamb and Red Lentil Soup', 'One-pot lean minced lamb with quick-cooking red lentils and carrots; no kofta, kebab or slow braise'],
  ['goat', 'Goat Burger Patties with Mint Yogurt', 'Lean minced goat patties seared in a skillet; mint yogurt and crunchy vegetables, no curry or keema with peas'],
  ['pork', 'Pork Tenderloin with Apples and Caraway', 'Lean pork medallions with softened apple, caraway and cabbage; no mustard cream sauce'],
  ['beef', 'Beef and Cabbage Ginger Skillet', 'East Asian-inspired lean beef strips and shredded cabbage, not chili'],
  ['prawns', 'Prawn and Chickpea Tomato Skillet', 'Spanish-inspired paprika, chickpeas and peeled prawns'],
  ['eggs', 'Egg Drop Soup with Silken Tofu and Spinach', 'Brothy soup with whole eggs and egg whites streamed into simmering stock, silken tofu cubes and spinach; no steamed custard or shakshuka'],
  ['paneer', 'Low-Fat Paneer and Green Pea Lettuce Cups', 'Indian-inspired warm paneer filling and crisp lettuce, low-fat paneer'],
  ['tofu', 'Tofu Red Lentil Coconut Curry', 'South Asian-inspired extra-firm tofu, red lentils and measured light coconut milk'],
  ['soy', 'Soy Chunk Stuffed Bell Peppers', 'Mediterranean-inspired tomato-herb soy chunks, oven baked pepper halves'],
  ['beans', 'Lentil and Edamame Stuffed Portobello Caps', 'Vegetarian, cooked lentils and shelled edamame are primary proteins; baked mushroom caps, nonfat Greek yogurt supports protein density'],
  ['milk', 'Savory Greek Yogurt Chickpea Breakfast Bowl', 'Cold Mediterranean-inspired savory breakfast, cucumber, chickpeas, herbs, measured oil'],
  ['whey', 'Chocolate Whey Baked Oat Cups', 'Breakfast; baked, no raw egg or raw flour serving, no supplement health claims'],
];

async function main() {
  fs.mkdirSync(output, { recursive: true });
  const client = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL, process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data: catalog, error } = await client.from('recipes').select('id,name,protein_id,ingredients,steps').limit(10000);
  if (error) throw new Error('Cannot read existing recipe catalog for duplicate review');
  fs.writeFileSync(path.join(output, 'batch-plan.json'), JSON.stringify({
    status: 'planned_not_generated',
    catalogSize: catalog.length,
    concepts: concepts.map(([protein, title, direction]) => ({ protein, title, direction })),
  }, null, 2));
  if (process.argv.includes('--plan-only')) {
    console.log(`Prepared ${concepts.length} recipe concepts against ${catalog.length} existing catalog records; no generation requested.`);
    return;
  }
  const normalized = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const names = new Set(catalog.map(r => normalized(r.name)));
  const fingerprints = new Set(catalog.map(generateRecipeFingerprint));
  const summary = [];
  for (const [protein, title, direction] of concepts) {
    const file = path.join(output, `${protein}.json`);
    if (fs.existsSync(file)) {
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      summary.push({ protein, name: saved.recipe.recipeName, status: saved.status });
      continue;
    }
    const avoid = catalog.filter(r => r.protein_id === protein).map(r => r.name).join('; ');
    try {
      const recipe = validateProtein(await callClaude(`Create an original easy high-protein recipe for proteinType=${protein}. Concept: ${title}. Direction: ${direction}. The name MUST identify its protein. Existing names to avoid: ${avoid}. Do not create a renamed duplicate of those dishes. Prefer familiar grocery ingredients, 35 minutes maximum active+serial cooking, 4–8 clear steps, at most 15 ingredients. Small-tier quantities make EXACTLY 2.5 servings, large tier exactly doubles EVERY quantity to 5 servings; explicitly state this yield. Identify raw/dry/drained weights. Account for all oil and sauces. Never claim nutrition is exact or kitchen-tested. Include ingredient-specific cooking temperatures where relevant and explain parallel cooking honestly. State allergen ingredients. Return the usual recipe JSON only.`));
      if (recipe.proteinType !== protein) throw new Error('Wrong protein category');
      const fingerprint = generateRecipeFingerprint({ ingredients: recipe.ingredients.map(i => ({ name: i.name })), steps: recipe.steps });
      if (names.has(normalized(recipe.recipeName)) || fingerprints.has(fingerprint)) throw new Error('Duplicate recipe candidate');
      if (recipe.ingredients.length > 15 || recipe.steps.length < 4 || recipe.steps.length > 8) throw new Error('Ingredient or step limit exceeded');
      const record = { status: 'draft_requires_nutrition_and_image_review', expectedProtein: protein, concept: title, duplicateCheck: { catalogSize: catalog.length, exactNameMatch: false, fingerprintMatch: false, semanticReviewRequired: true }, recipe };
      fs.writeFileSync(file, JSON.stringify(record, null, 2));
      names.add(normalized(recipe.recipeName)); fingerprints.add(fingerprint);
      summary.push({ protein, name: recipe.recipeName, status: record.status });
      console.log(`Prepared ${protein}: ${recipe.recipeName}`);
    } catch (error) {
      summary.push({ protein, status: 'failed', error: String(error.message).replace(/https?:\/\/\S+/g, '[service]') });
      console.log(`Failed ${protein}: ${error.message.slice(0, 150)}`);
      if ([401, 403, 429].includes(error.status)) {
        fs.writeFileSync(path.join(output, 'summary.json'), JSON.stringify(summary, null, 2));
        throw new Error('Generation service needs attention before retrying the batch');
      }
    }
    fs.writeFileSync(path.join(output, 'summary.json'), JSON.stringify(summary, null, 2));
  }
  console.log(`Prepared ${summary.filter(r => r.status !== 'failed').length} of ${concepts.length} drafts`);
}
main().catch(() => { console.error('Recipe batch stopped before completion; check catalog access and configured services.'); process.exitCode = 1; });
