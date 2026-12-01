/** Import only the four completed local meal-prep recipes and their existing images.
 * Default is read-only preflight. --apply uploads versioned assets, then inserts
 * missing recipe rows and image metadata together in one database transaction.
 * Never generates content or processes unrelated recipe input folders.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const ts = require('typescript');
const { coachingAdmin } = require('./lib/workoutCoachingAdmin.cjs');
const { generateRecipeFingerprint } = require('./lib/recipeFingerprint');
const ROOT = path.resolve(__dirname, '..');
const IDS = ['spicestrong-meal-prep-beef-bean-chili', 'spicestrong-meal-prep-ginger-tofu-edamame', 'spicestrong-meal-prep-lemon-chicken', 'spicestrong-meal-prep-overnight-oats'];
const output = path.join(ROOT, 'output/recipe-review-2026-12-01/import-result.json');
const sql = value => `'${String(value).replace(/'/g, "''")}'`;

// Interpret literal data through the TypeScript AST; do not compile or execute app code.
function constants(file) {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const values = new Map();
  for (const statement of source.statements) if (ts.isVariableStatement(statement)) {
    for (const declaration of statement.declarationList.declarations) if (ts.isIdentifier(declaration.name)) values.set(declaration.name.text, declaration.initializer);
  }
  return values;
}
function literal(node, scope, file) {
  if (!node) throw new Error('Missing recipe data');
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
  if (ts.isIdentifier(node) && scope.has(node.text)) return literal(scope.get(node.text), scope, file);
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(item => literal(item, scope, file));
  if (ts.isObjectLiteralExpression(node)) return Object.fromEntries(node.properties.map(property => {
    if (ts.isShorthandPropertyAssignment(property)) return [property.name.text, literal(property.name, scope, file)];
    if (!ts.isPropertyAssignment(property)) throw new Error('Only literal properties may be imported');
    return [property.name.text, literal(property.initializer, scope, file)];
  }));
  if (ts.isTemplateExpression(node)) return node.head.text + node.templateSpans.map(span => literal(span.expression, scope, file) + span.literal.text).join('');
  if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'require' && node.arguments.length === 1) {
    const asset = path.resolve(path.dirname(file), literal(node.arguments[0], scope, file));
    if (!asset.startsWith(path.join(ROOT, 'assets') + path.sep) || !fs.statSync(asset).isFile()) throw new Error('Missing or unexpected recipe asset');
    return asset;
  }
  throw new Error('Unsupported recipe data expression; no application code was executed');
}
function loadRecipes() {
  const file = path.join(ROOT, 'src/data/mealPrepRecipes.ts');
  const scope = constants(file);
  const recipes = literal(scope.get('MEAL_PREP_RECIPES'), scope, file).filter(recipe => IDS.includes(recipe.id));
  if (recipes.length !== IDS.length || new Set(recipes.map(r => r.id)).size !== IDS.length) throw new Error('Expected four complete recipe records');
  const imageFile = path.join(ROOT, 'src/data/recipeImages.ts');
  const imageScope = constants(imageFile);
  const imageEntries = imageScope.get('RECIPE_IMAGES').properties;
  return recipes.map(recipe => {
    const entry = imageEntries.find(property => property.name.text === recipe.id);
    if (!entry) throw new Error('Recipe image mapping is missing');
    const images = literal(entry.initializer, imageScope, imageFile);
    if (recipe.mealPrep.portions !== 5 || recipe.servingBasis.ingredients !== 5 || recipe.servingBasis.nutrition !== 5) throw new Error('Meal prep batch denominator must be five');
    if (recipe.steps.length < 4 || recipe.steps.length > 8 || recipe.ingredients['2-3 servings'].length > 15) throw new Error('Recipe instructions need review');
    for (let i = 0; i < recipe.steps.length; i++) if (!images.steps[i]) throw new Error('Every cooking step must have an image');
    const nutrition = recipe.mealPrep.nutritionEstimate;
    if (!Object.values(nutrition).every(value => Number.isFinite(value) && value >= 0) || nutrition.calories <= 0 || nutrition.proteinG / nutrition.calories * 100 < 6.4) throw new Error('Nutrition estimate fails the high-protein threshold');
    return { recipe, images, fingerprint: generateRecipeFingerprint(recipe) };
  });
}

async function main() {
  const records = loadRecipes();
  const admin = await coachingAdmin();
  const { data: catalog, error } = await admin.client.from('recipes').select('id,name,fingerprint').limit(10000);
  if (error) throw new Error('Could not check catalog for duplicates');
  const pending = records.filter(record => !catalog.some(row => row.id === record.recipe.id));
  for (const record of pending) if (catalog.some(row => row.fingerprint === record.fingerprint || row.name.toLowerCase() === record.recipe.name.toLowerCase())) throw new Error('A matching recipe exists under a different ID; no writes performed');
  console.log(JSON.stringify({ completedLocal: records.length, missingFromDatabase: pending.length, imagesForMissing: pending.reduce((sum, r) => sum + 1 + r.recipe.steps.length, 0), applying: process.argv.includes('--apply') }));
  if (!process.argv.includes('--apply')) return;
  const prepared = [];
  for (const { recipe, images, fingerprint } of pending) {
    const imageRows = [];
    for (const [kind, index, file] of [['hero', null, images.card], ...Object.entries(images.steps).map(([index, file]) => ['step', Number(index), file])]) {
      const buffer = fs.readFileSync(file);
      const digest = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 16);
      const ext = path.extname(file).toLowerCase();
      const storagePath = `${recipe.id}/import-v1/${kind}-${index ?? 'card'}-${digest}${ext}`;
      const mime = ext === '.png' ? 'image/png' : 'image/jpeg';
      let uploadError;
      for (let attempt = 0; attempt < 3; attempt++) {
        ({ error: uploadError } = await admin.client.storage.from('recipe-images').upload(storagePath, buffer, { contentType: mime, upsert: true }));
        if (!uploadError) break;
        if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
      }
      if (uploadError) throw new Error(`Recipe image upload failed for ${path.basename(file)} (${uploadError.statusCode || uploadError.status || uploadError.name || 'storage'}); recipe rows have not been inserted`);
      const { data: url } = admin.client.storage.from('recipe-images').getPublicUrl(storagePath);
      const check = await fetch(url.publicUrl, { method: 'HEAD', signal: AbortSignal.timeout(20000) });
      if (!check.ok || !check.headers.get('content-type')?.startsWith('image/')) throw new Error('Uploaded recipe image is not publicly readable');
      imageRows.push({ recipe_id: recipe.id, image_type: kind, step_index: index, storage_url: url.publicUrl });
    }
    const reportFile = path.join(ROOT, `output/recipe-review-2026-12-01/${recipe.id}-nutrition.json`);
    const providerNutrition = fs.existsSync(reportFile) ? JSON.parse(fs.readFileSync(reportFile, 'utf8')).perContainer : {};
    const nutrition = { ...providerNutrition, ...recipe.mealPrep.nutritionEstimate };
    const row = {
      id: recipe.id, name: recipe.name, protein_id: recipe.proteinId, protein_name: recipe.proteinName, protein_emoji: recipe.proteinEmoji,
      description: recipe.description, chef_tip: recipe.chefTip, meal_type: recipe.mealType,
      ingredients: { ...recipe.ingredients, _mealPrep: recipe.mealPrep, _servingBasis: recipe.servingBasis },
      steps: recipe.steps, gradient: recipe.gradient, nutrition, time_minutes: recipe.timeMinutes, difficulty: recipe.difficulty,
      protein_per_100g: recipe.proteinPer100g, source: 'curated', is_active: true, is_published: true, is_pro: false, status: 'ready',
      cuisine_type: recipe.cuisine, storage_tags: recipe.storageTags, tags: ['high-protein', 'meal-prep'],
      calories: Math.round(nutrition.calories), protein_g: nutrition.proteinG, carbs_g: nutrition.carbsG, fat_g: nutrition.fatG,
      ...(nutrition.fiberG !== undefined ? { fiber_g: nutrition.fiberG } : {}),
      serving_size: '1 of 5 containers', recipe_source: 'SpiceStrong original meal-prep recipe; nutrition estimated', fingerprint,
      allergen_tags: recipe.proteinId === 'tofu' ? ['soy', 'sesame', 'wheat'] : recipe.proteinId === 'milk' ? ['milk'] : [],
    };
    prepared.push({ row, imageRows });
    console.log(`Prepared images for ${recipe.name}`);
  }
  if (prepared.length) {
    const statements = ['BEGIN;'];
    for (const { row, imageRows } of prepared) {
      const columns = Object.keys(row);
      statements.push(`INSERT INTO public.recipes (${columns.join(',')}) SELECT ${columns.map(key => `r.${key}`).join(',')} FROM jsonb_populate_record(NULL::public.recipes, ${sql(JSON.stringify(row))}::jsonb) r;`);
      statements.push(`INSERT INTO public.recipe_images (recipe_id,image_type,step_index,storage_url) SELECT r.recipe_id,r.image_type,r.step_index,r.storage_url FROM jsonb_populate_recordset(NULL::public.recipe_images, ${sql(JSON.stringify(imageRows))}::jsonb) r;`);
    }
    statements.push('COMMIT;');
    await admin.query(statements.join('\n'));
  }
  const { data: verified, error: verificationError } = await admin.client.from('recipes').select('id,name,is_active,is_published,ingredients,steps,nutrition,recipe_images(image_type,step_index,storage_url)').in('id', IDS);
  if (verificationError || verified.length !== IDS.length) throw new Error('Import verification needs attention');
  const result = verified.map(row => {
    const steps = row.steps.length;
    if (!row.is_active || !row.is_published || row.ingredients._mealPrep?.portions !== 5 || row.recipe_images.filter(image => image.image_type === 'hero').length !== 1 || !Array.from({ length: steps }, (_, i) => i).every(index => row.recipe_images.some(image => image.image_type === 'step' && image.step_index === index))) throw new Error('Imported recipe or image metadata is incomplete');
    return { id: row.id, name: row.name, published: true, portions: 5, steps, images: row.recipe_images.length, nutrition: row.nutrition };
  });
  fs.writeFileSync(output, JSON.stringify({ importedThisRun: prepared.length, verified: result }, null, 2));
  console.log(JSON.stringify({ importedThisRun: prepared.length, verifiedRecipes: result.length, imageRecords: result.reduce((sum, row) => sum + row.images, 0), names: result.map(row => row.name) }));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
