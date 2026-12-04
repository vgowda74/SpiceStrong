// Authors private review drafts from measured briefs; no generator or publication calls.
const fs = require('node:fs'), path = require('node:path');
const concepts = require('./salad-expansion-concepts.cjs');
const { generateRecipeFingerprint } = require('./lib/recipeFingerprint');
const dir = path.resolve(__dirname, '../output/recipe-expansion-2026-12-04');
const foods = JSON.parse(fs.readFileSync(path.join(dir, 'selected-ingredient-identities.json'), 'utf8')).ingredients;
const catalog = JSON.parse(fs.readFileSync(path.join(dir, 'catalog.json'), 'utf8'));
const labels = {
  chicken: 'Skinless boneless chicken breast, raw', tuna: 'Light tuna canned in water, drained solids',
  salmon: 'Atlantic farmed salmon fillet, raw, boneless', shrimp: 'Prawns, raw, peeled and deveined',
  pork: 'Pork tenderloin, raw, visible fat trimmed', eggs: 'Whole eggs, raw, weighed without shells',
  whites: 'Egg whites, raw', tofu: 'Firm calcium-set tofu, drained, about 17 g protein per 100 g',
  yogurt: 'Plain nonfat Greek yogurt', cottage: 'Low-fat cottage cheese, 2% milkfat',
  tvp: 'Plain dry textured soy protein granules, about 50 g protein per 100 g',
  lentils: 'Ready-cooked brown or green lentils, drained weight',
  chickpeas: 'Ready-cooked chickpeas, drained weight', whiteBeans: 'Ready-cooked white beans, drained weight',
  blackBeans: 'Ready-cooked black beans, drained weight', edamame: 'Frozen shelled edamame, weighed before cooking',
  quinoa: 'Quinoa, dry weight', rice: 'Long-grain brown rice, dry weight', soba: 'Soba noodles, dry weight',
  lettuce: 'Romaine lettuce, trimmed', cucumber: 'Cucumber with peel, trimmed', tomatoes: 'Ripe tomatoes',
  cabbage: 'Green cabbage, trimmed', carrots: 'Carrots, trimmed', pepper: 'Red bell pepper, stem and seeds removed',
  broccoli: 'Broccoli, trimmed florets and tender stems', spinach: 'Baby spinach', beet: 'Plain cooked beetroot, drained',
  apple: 'Apple with skin, core removed', orange: 'Orange, peel and seeds removed', mango: 'Mango flesh, peel and stone removed',
  corn: 'Frozen sweetcorn kernels, weighed before cooking', potato: 'Sweet potato, trimmed', onion: 'Onion, peeled',
  parsley: 'Fresh parsley', cilantro: 'Fresh cilantro', mint: 'Fresh mint leaves', lemon: 'Fresh lemon juice',
  lime: 'Fresh lime juice', garlic: 'Garlic, peeled', ginger: 'Fresh ginger, peeled', oil: 'Olive oil',
  peanuts: 'Unsalted dry-roasted peanuts', sesame: 'Sesame seeds', tahini: 'Tahini, roasted sesame paste',
  mustard: 'Prepared yellow mustard', soySauce: 'Reduced-sodium soy sauce', vinegar: 'Distilled white vinegar',
  cumin: 'Ground cumin', paprika: 'Ground paprika', peppercorn: 'Ground black pepper', oregano: 'Dried oregano',
  salt: 'Table salt', water: 'Water',
};
const round = n => Math.round(n * 10) / 10;
const step = (title, description, timerMinutes = 0) => ({ title, description, timerMinutes });
const storage = 'Divide promptly into shallow containers. Refrigerate within 2 hours, or within 1 hour above 32°C / 90°F, at 4°C / 40°F or colder. Use refrigerated portions within 3–4 days. Freeze portions for later days promptly, rather than keeping five days of food in the refrigerator. Label with the preparation date and thaw in the refrigerator.';
const allergens = c => [...new Set([
  ...(c.ingredients.tuna || c.ingredients.salmon ? ['fish'] : []), ...(c.ingredients.shrimp ? ['shellfish'] : []),
  ...(c.ingredients.eggs || c.ingredients.whites ? ['egg'] : []), ...(c.ingredients.yogurt || c.ingredients.cottage ? ['milk'] : []),
  ...(c.ingredients.tofu || c.ingredients.tvp || c.ingredients.edamame || c.ingredients.soySauce ? ['soy'] : []),
  ...(c.ingredients.soba || c.ingredients.soySauce ? ['wheat'] : []), ...(c.ingredients.peanuts ? ['peanut'] : []),
  ...(c.ingredients.sesame || c.ingredients.tahini ? ['sesame'] : []), ...(c.ingredients.mustard ? ['mustard'] : []),
])];
function nutrition(c) {
  const amounts = Object.entries(c.ingredients), portions = c.mealPrep ? 5 : 2.5, perServing = {};
  for (const [key, code] of Object.entries({ calories: 'ENERC_KCAL', proteinG: 'PROCNT', carbsG: 'CHOCDF', fatG: 'FAT' })) {
    for (const [food] of amounts) if (!foods[food]?.reviewed || !Number.isFinite(foods[food].nutrientsPer100g[code])) throw Error(`Unverified ${food}/${code}`);
    perServing[key] = round(amounts.reduce((sum, [food, grams]) => sum + grams * foods[food].nutrientsPer100g[code] / 100, 0) / portions);
  }
  // Optional nutrients are never completed with zeros for missing provider fields.
  if (amounts.every(([food]) => Number.isFinite(foods[food].nutrientsPer100g.FIBTG)))
    perServing.fiberG = round(amounts.reduce((sum, [food, grams]) => sum + grams * foods[food].nutrientsPer100g.FIBTG / 100, 0) / portions);
  return perServing;
}
function saladSteps(c) {
  const q = c.ingredients, result = [];
  result.push(step('Weigh and prepare', 'Wash hands and use clean utensils. Weigh every listed ingredient for the complete small-tier batch. Rinse produce under running water and dry leafy greens. Shred cabbage, grate carrots, slice pepper and onion thinly, and dice cucumber, tomatoes and fruit into bite-size pieces where listed. Chop herbs finely. All beans, lentils and beetroot must already be cooked; weigh them drained. Do not substitute dry legumes gram for gram. Keep raw meat, seafood and eggs and their utensils separate from salad ingredients.', 10));
  const starch = [];
  if (q.quinoa) starch.push(`Rinse all ${q.quinoa} g dry quinoa. Add to a saucepan with ${q.quinoa * 2.5} ml water, bring to a boil, cover and simmer gently for 15–18 minutes until tender and the water is absorbed. Rest off the heat for 5 minutes, then fluff.`);
  if (q.soba) starch.push(`Cook all ${q.soba} g dry soba in a large pan of boiling water for the packet time, usually 4–6 minutes. Drain, rinse under cold running water and drain thoroughly. Do not add unlisted oil.`);
  if (q.edamame) starch.push(`Cook all ${q.edamame} g frozen shelled edamame in boiling water according to its packet, typically 4–6 minutes; drain. Frozen edamame is not ready to eat without cooking unless its label explicitly says so.`);
  if (q.corn) starch.push(`Cook all ${q.corn} g frozen corn according to its packet, usually 4–6 minutes in boiling water, then drain.`);
  if (q.broccoli) starch.push(`Steam all ${q.broccoli} g broccoli for 4–6 minutes until crisp-tender. Spread briefly on a clean tray so residual steam escapes.`);
  if (starch.length) result.push(step('Cook the grains and vegetables', starch.join(' ') + ' Spread hot components in shallow dishes and cool promptly before mixing with raw greens. Do not leave them at room temperature beyond 2 hours.', q.quinoa ? 23 : q.soba ? 12 : 8));
  const oilHalf = q.oil / 2;
  if (q.chicken) result.push(step('Cook the chicken', `Cut all ${q.chicken} g raw chicken into even strips about 2 cm thick. Heat ${oilHalf} g of the listed oil in a wide nonstick skillet over medium-high heat. Cook in two batches for approximately 6–8 minutes each, turning; the thickest pieces must reach 74°C / 165°F on a food thermometer. Time and color alone do not establish doneness. Transfer to a clean plate and rest for 5 minutes. Wash hands and clean equipment that touched raw chicken.`, 18));
  if (q.salmon) result.push(step('Bake the salmon', `Heat the oven to 200°C / 390°F. Pat all ${q.salmon} g salmon dry and place on a lined baking tray. Brush with ${oilHalf} g of the listed oil. Bake for approximately 12–18 minutes, depending on thickness, until the center reaches 63°C / 145°F. Check for bones, then flake into large pieces on a clean plate.`, 18));
  if (q.shrimp) result.push(step('Cook the prawns', `Pat all ${q.shrimp} g peeled, deveined raw prawns dry. Heat ${oilHalf} g of the listed oil in a wide nonstick pan over medium-high heat. Cook in two batches for roughly 3–5 minutes each, turning, until firm and opaque and the thickest prawns reach 63°C / 145°F. Move to a clean plate and clean all equipment that touched raw seafood.`, 10));
  if (q.pork) result.push(step('Cook and rest the pork', `Slice all ${q.pork} g trimmed raw pork tenderloin into 2 cm medallions. Heat ${oilHalf} g of the listed oil in a wide pan over medium heat. Cook in two batches for about 4–5 minutes per side, until each thickest medallion reaches at least 63°C / 145°F. Rest for 3 minutes on a clean plate before slicing into strips. Clean equipment that contacted raw pork.`, 23));
  if (q.eggs) result.push(step('Make and slice the egg omelet', `Crack whole eggs into a bowl and weigh ${q.eggs} g without shells; beat with all ${q.whites} g raw egg whites. Heat ${oilHalf} g of the listed oil in a large nonstick skillet over medium-low heat. Pour in the eggs, cover and cook gently for about 8–12 minutes until fully set and at least 71°C / 160°F in the center. If too thick for your pan, cook in two batches. Transfer to a clean board, cool briefly and cut into bite-size squares. No raw egg is used in the dressing.`, 15));
  if (q.tofu) result.push(step('Brown the tofu', `Drain the tofu before weighing all ${q.tofu} g; use firm calcium-set tofu with approximately 17 g protein per 100 g, not silken tofu. Pat dry and cut into 2 cm cubes. Heat ${oilHalf} g of the listed oil in a large nonstick pan over medium heat. Cook in two batches for about 8–10 minutes each, turning gently until several sides are lightly browned and the tofu is hot throughout. Transfer to a clean dish.`, 20));
  if (q.tvp) result.push(step('Hydrate and cook the soy', `Place all ${q.tvp} g dry plain textured soy protein granules in a heatproof bowl and cover with boiling water. Leave for the packet time, usually 5–10 minutes, then drain and press out excess water in a sieve. Heat ${oilHalf} g of the listed oil in a nonstick skillet and cook the hydrated soy over medium heat for 5–7 minutes, stirring until hot and lightly browned. Use dry-weight nutrition, not the hydrated weight.`, 17));
  if (q.tuna) result.push(step('Prepare the tuna', `Open the tuna and drain off the packing water. Weigh exactly ${q.tuna} g drained tuna flesh, then flake into a clean bowl. Use light tuna canned in water; oil-packed tuna or a different drained amount changes the nutrition. Keep chilled while finishing the salad.`, 3));
  if (!q.chicken && !q.salmon && !q.shrimp && !q.pork && !q.eggs && !q.tofu && !q.tvp && !q.tuna) result.push(step('Prepare the protein base', 'Check that the ready-cooked beans and lentils are tender and fully drained. Cool any cooked edamame promptly in a shallow dish. Keep cottage cheese chilled until assembly if listed. Use the full measured quantities; do not replace the cooked legumes with raw or sprouted legumes.', 3));
  const cooked = !!(q.chicken || q.salmon || q.shrimp || q.pork || q.eggs || q.tofu || q.tvp);
  result.push(step('Mix the measured dressing', `Finely mince all listed garlic and ginger and finely chop all herbs if not already prepared. Whisk together all listed citrus juice, vinegar, yogurt, mustard, tahini or soy sauce, using only the ingredients present in this recipe. Whisk in ${cooked ? 'the remaining half of' : 'all'} the measured olive oil and all the listed ground spices and salt. If peanuts are listed, finely chop them and stir half into the dressing, reserving half for the finish. Keep sesame seeds and cottage cheese for assembly. Do not add unmeasured oil, sugar, mayonnaise or extra sauces.`, 4));
  result.push(step('Assemble and portion', 'Combine the prepared vegetables, cooked grains and legumes where listed, and the cooled or just-warm protein in a large clean bowl. Add all measured dressing, scraping the bowl so its nutrition is included. Gently fold in cottage cheese and sesame seeds if listed; finish with the reserved peanuts if present. Small-tier quantities make exactly 2.5 servings; the doubled large tier makes 5. For an accurate portion, weigh the finished salad and divide its net weight by 2.5 or 5 respectively. A half serving is half that portion weight.', 3));
  result.push(step('Serve or chill safely', 'Serve promptly. Keep any perishable salad chilled at 4°C / 40°F or below and refrigerate within 2 hours, or 1 hour above 32°C / 90°F. Store dressing and leafy greens separately if preparing ahead, allocating each component evenly between portions. Use within 3 days for best quality and no later than 3–4 days. These assembled salads do not freeze well. Nutrition is an ingredient-based estimate, not a kitchen-tested measurement.'));
  return result;
}
function prepSteps(c) {
  const q = c.ingredients;
  const result = [step('Prepare the full five-portion batch', 'Wash hands and set out five shallow freezer-safe containers. Wash and cut all vegetables into 2 cm pieces, mince garlic and ginger where listed, and weigh every ingredient. Weigh meat raw after trimming and tofu after draining. Beans and lentils are ready-cooked drained weights; rice and soy granules are dry weights. Keep raw meat and its utensils separate from cooked food.', 12)];
  if (q.rice) result.push(step('Cook the brown rice', `Rinse all ${q.rice} g dry brown rice. Put in a saucepan with 650 ml of the listed water. Bring to a boil, cover and simmer gently for 35–45 minutes until tender; check the packet because varieties vary. Rest covered for 5 minutes. If needed, add a little extra boiling water to prevent the pan drying out; water has no nutrition. You may prepare later components while the rice simmers if you can supervise both safely.`, 45));
  if (c.method === 'prep-chicken') {
    result.push(step('Sear the fajita chicken', `Cut all ${q.chicken} g chicken into 2 cm strips. Toss with all cumin and paprika and half the salt. Heat 15 g of the listed oil in a wide nonstick skillet. Cook chicken in three uncrowded batches over medium-high heat, about 6–8 minutes each, using part of that 15 g oil for each batch. Confirm at least 74°C / 165°F in the thickest pieces; remove to a clean dish.`, 24));
    result.push(step('Cook peppers, onion and beans', `In the same skillet add the remaining 10 g oil and all onion and pepper. Cook for 10–12 minutes until tender-crisp, adding all garlic for the last minute. Stir in all ready-cooked black beans and the remaining salt; heat for 3–4 minutes. Stir in all lime juice off the heat. Return all cooked chicken and its juices and mix thoroughly.`, 16));
  } else if (c.method === 'prep-pork') {
    result.push(step('Roast the sweet potatoes', `Heat the oven to 220°C / 425°F. Toss all ${q.potato} g 2 cm sweet-potato cubes with 15 g oil, all paprika and half the salt. Spread across two lined trays without crowding. Roast for about 30–35 minutes, turning halfway, until tender when pierced. Reserve the remaining oil and seasonings for the next step.`, 35));
    result.push(step('Cook pork and broccoli', `Slice all ${q.pork} g pork into 2 cm medallions. Use the remaining 15 g oil across three pan batches and sear over medium heat, roughly 4–5 minutes per side, until each thickest piece reaches 63°C / 145°F. Rest for 3 minutes. Steam all broccoli for 5–7 minutes until tender-crisp. Mix all mustard, lemon juice, minced garlic, oregano, pepper and remaining salt and warm in the pan for 2 minutes, adding a splash of water if necessary. Toss the cooked pork and broccoli through this measured sauce.`, 35));
  } else if (c.method === 'prep-tvp') {
    result.push(step('Hydrate the soy and prepare tomatoes', `Hydrate all ${q.tvp} g dry soy granules in 550 ml of the listed boiling water for the packet time, usually 5–10 minutes, then drain excess water. Finely chop all tomatoes, carrot, onion and garlic. The remaining 650 ml of the listed water belongs to the rice.`, 12));
    result.push(step('Simmer the soy-lentil ragu', `Heat all ${q.oil} g oil in a large pot. Soften all onion and carrots over medium heat for 10–12 minutes, stirring. Add all garlic, oregano and paprika and cook 1 minute. Add all chopped tomatoes, hydrated soy, ready-cooked lentils and salt. Simmer gently, partly covered, for 20–25 minutes until carrots are tender and tomatoes have become a thick sauce. Stir frequently and add small splashes of water only if needed to prevent sticking.`, 38));
  } else {
    result.push(step('Roast sweet potato and tofu', `Heat the oven to 220°C / 425°F. Pat all ${q.tofu} g tofu dry and cut into 2 cm cubes. Toss tofu and all sweet-potato cubes with all ${q.oil} g oil and spread across three lined trays so they roast rather than steam. Roast for 30–35 minutes, turning halfway, until potato is tender and tofu edges are golden. Rotate tray positions if your oven heats unevenly.`, 35));
    result.push(step('Cook greens and peanut-lime sauce', `Steam all broccoli for 5–7 minutes until tender-crisp. Cook all frozen edamame according to its packet, usually 4–6 minutes in boiling water; drain. Finely chop all peanuts. In a saucepan combine all soy sauce, lime juice, grated ginger, minced garlic, chopped peanuts and the listed 100 ml water. Simmer gently for 3–4 minutes. Toss the cooked edamame, broccoli, tofu and potato with all the sauce. No extra oil or sweetener is included.`, 15));
  }
  result.push(step('Divide into five complete meals', 'Divide each cooked component by net weight into five equal portions, including rice where present and all measured sauce. One container is one serving. Small-tier quantities make five containers; the doubled large tier makes ten. To scale up, use additional pans and allow more cooking time instead of crowding or doubling pan depth.', 8));
  result.push(step('Chill and freeze later portions', storage));
  result.push(step('Reheat one portion', 'Thaw frozen portions in the refrigerator. Reheat only the portion needed in a loosely covered microwave-safe container or pan. Stir or rotate during reheating and check several places with a food thermometer: every component must reach 74°C / 165°F. Never microwave a tightly sealed jar. Eat promptly. Nutrition is an ingredient-based estimate; this recipe has not been kitchen tested.'));
  return result;
}
const existingNames = new Set(catalog.map(r => r.name.toLowerCase().replace(/[^a-z0-9]/g, '')));
const existingFingerprints = new Set(catalog.map(generateRecipeFingerprint));
const manifest = [];
for (const c of concepts) {
  const portions = c.mealPrep ? 5 : 2.5;
  const ingredients = Object.entries(c.ingredients).map(([key, grams]) => ({ key, name: labels[key], quantity: `${grams} ${key === 'water' ? 'ml' : 'g'}` }));
  if (ingredients.some(i => !i.name)) throw Error('Missing ingredient label');
  const steps = c.mealPrep ? prepSteps(c) : saladSteps(c);
  // Instructions contain explicit small-tier amounts. Make scaling unambiguous
  // without pretending that a crowded pan cooks twice as much in the same time.
  steps[0].description += ' All numeric amounts in these instructions refer to the small tier. For the large tier, double every ingredient and cooking-water amount, use ' + (c.mealPrep ? 'ten containers' : 'five servings') + ', and cook in extra uncrowded batches. Allow additional cooking time; keep all food-safety temperatures unchanged.';
  if (!c.mealPrep) {
    const present = keys => keys.filter(key => c.ingredients[key]).map(key => labels[key].toLowerCase());
    const dressing = steps.find(s => s.title === 'Mix the measured dressing');
    const liquids = present(['lemon', 'lime', 'vinegar', 'yogurt', 'mustard', 'tahini', 'soySauce']);
    const aromatics = present(['garlic', 'ginger', 'parsley', 'cilantro', 'mint']);
    const seasonings = present(['cumin', 'paprika', 'oregano', 'salt', 'peppercorn']);
    const cooked = ['chicken', 'salmon', 'shrimp', 'pork', 'eggs', 'tofu', 'tvp'].some(key => c.ingredients[key]);
    dressing.description = [
      aromatics.length ? 'Finely mince or chop the measured ' + aromatics.join(', ') + '.' : '',
      'Whisk together all the measured ' + liquids.join(', ') + '.',
      'Whisk in ' + (cooked ? 'the remaining half of' : 'all') + ' the listed olive oil' + (seasonings.length ? ' and all the measured ' + seasonings.join(', ') : '') + '.',
      c.ingredients.tahini ? 'Whisk thoroughly until the tahini is smooth; thin with a spoonful of water if needed.' : '',
      c.ingredients.peanuts ? 'Finely chop the peanuts; stir half into the dressing and reserve half to finish.' : '',
      'Taste before assembly. No additional oil, sugar or sauces are included in the nutrition estimate.'
    ].filter(Boolean).join(' ');
  }
  if (steps.length < 4 || steps.length > 8) throw Error('Step count ' + c.key);
  const fingerprint = generateRecipeFingerprint({ ingredients, steps });
  if (existingNames.has(c.name.toLowerCase().replace(/[^a-z0-9]/g, '')) || existingFingerprints.has(fingerprint)) throw Error('Duplicate ' + c.key);
  const perServing = nutrition(c), density = perServing.proteinG / perServing.calories * 100;
  if (density < 6.5) throw Error('Protein density below threshold ' + c.key);
  const record = { id: 'spicestrong-' + c.key, status: 'authored_draft_pending_instruction_image_and_duplicate_review', title: c.name,
    protein: c.protein, cuisine: c.cuisine, portions, mealPrep: !!c.mealPrep, fingerprint,
    description: `${c.mealPrep ? 'Five portioned meals' : 'A complete protein-rich salad'} with measured ingredients and ${c.cuisine.toLowerCase()} flavors. All quantities are for the full batch; nutrition is estimated per ${c.mealPrep ? 'container' : 'serving'}.`,
    ingredients, doubledIngredients: ingredients.map(i => ({ ...i, quantity: `${c.ingredients[i.key] * 2} ${i.key === 'water' ? 'ml' : 'g'}` })),
    steps, perServing, proteinGramsPer100Calories: round(density), allergens: allergens(c),
    estimatedMinutes: steps.reduce((sum, s) => sum + s.timerMinutes, 0),
    storage: c.mealPrep ? storage : steps.at(-1).description,
    sources: ['https://www.fda.gov/food/buy-store-serve-safe-food/safe-food-handling', 'https://www.foodsafety.gov/food-safety-charts/cold-food-storage-charts', 'https://www.foodsafety.gov/food-safety-charts/safe-minimum-internal-temperatures'],
    nutritionEvidence: ingredients.map(i => ({ key: i.key, foodId: foods[i.key].foodId, label: foods[i.key].label, grams: c.ingredients[i.key] })),
    duplicateCheck: { catalogSize: catalog.length, exactNameMatch: false, fingerprintMatch: false, semanticReviewed: false },
    instructionsReviewed: false, imagesReviewed: false, publicationReady: false };
  const file = path.join(dir, c.key + '.json');
  if (fs.existsSync(file)) {
    const old = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (old.status !== record.status) throw Error('Refusing to overwrite reviewed record ' + c.key);
  }
  fs.writeFileSync(file, JSON.stringify(record, null, 2));
  manifest.push({ key: c.key, id: record.id, title: c.name, mealPrep: !!c.mealPrep, status: record.status, publicationReady: false });
}
fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ authoredAt: new Date().toISOString(), salads: 20, mealPrep: 4, validated: 0, published: 0, rows: manifest }, null, 2));
console.log(JSON.stringify({ drafts: manifest.length, salads: 20, mealPrep: 4, validated: 0, published: 0 }));
