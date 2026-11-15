#!/usr/bin/env node
/**
 * regenerate-step-images.js — SpiceStrong Step Image Regenerator
 *
 * Fetches existing recipes from Supabase and regenerates AI step images
 * using context-aware progressive prompts that:
 *   - Show exact ingredients with quantities for each step
 *   - Remember previous steps (accumulated cooking state)
 *   - Use correct cooking vessel and method
 *   - Describe realistic visual state (color, texture, doneness)
 *
 * Usage:
 *   node scripts/regenerate-step-images.js                  # All curated recipes
 *   node scripts/regenerate-step-images.js --recipe=<id>    # Single recipe by ID
 *   node scripts/regenerate-step-images.js --protein=chicken # All recipes for a protein
 *   node scripts/regenerate-step-images.js --dry-run         # Preview prompts only, no generation
 *   node scripts/regenerate-step-images.js --hero            # Also regenerate hero images
 *   node scripts/regenerate-step-images.js --skip-existing   # Skip steps that already have images
 *   node scripts/regenerate-step-images.js --classify        # Also run classification pipeline
 */

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

const { createClient } = require('@supabase/supabase-js');
const { fal } = require('@fal-ai/client');
const { generateCatalogStepImage } = require('./lib/generateCatalogStepImage');

// Optional: classification pipeline
let classifyRecipe, getNutrition;
try {
  classifyRecipe = require('./pipeline/classifyRecipe').classifyRecipe;
  getNutrition = require('./pipeline/getNutrition').getNutrition;
} catch {
  // Pipeline modules not available — classification flag won't work
}

// ─── Config ───
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('ERROR: Missing EXPO_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

// ─── Parse CLI args ───
const args = process.argv.slice(2);
const isDryRun = args.includes('--dry-run');
const regenHero = args.includes('--hero');
const skipExisting = args.includes('--skip-existing');
const doClassify = args.includes('--classify');
const recipeIdArg = args.find(a => a.startsWith('--recipe='))?.split('=')[1] || null;
const proteinArg = args.find(a => a.startsWith('--protein='))?.split('=')[1] || null;

// Difficulty mapping for classification
const DIFFICULTY_MAP = {
  'Beginner': 'Easy', 'Intermediate': 'Medium',
  'Advanced': 'Hard', 'Chef level': 'Hard',
};

// ─── AI Image Generation ───

async function generateImage(prompt) {
  const result = await fal.subscribe('fal-ai/nano-banana-2', {
    input: { prompt, image_size: 'square_hd' },
  });
  const imageUrl = result.data.images[0].url;
  const response = await fetch(imageUrl);
  if (!response.ok) throw new Error(`Failed to download generated image: ${response.status}`);
  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

// ─── Context-Aware Step Image Prompt Builder ───

/**
 * Build a context-aware, progressive prompt for AI step image generation.
 *
 * @param {string} recipeName - Full recipe name
 * @param {Object[]} allSteps - All cooking steps [{title, description, ingredientsUsed?, cookingMethod?}]
 * @param {number} stepIndex - Current step index (0-based)
 * @param {Object[]} ingredients - Ingredients list [{name, quantity}]
 * @param {string|null} cuisineType - Cuisine classification (e.g., "Indian", "Thai")
 * @returns {string} Detailed AI image generation prompt
 */
function buildStepImagePrompt(recipeName, allSteps, stepIndex, ingredients) {
  return require('../src/prompts/recipeImagePrompts').buildRecipeStepPrompt(recipeName, allSteps, stepIndex, ingredients);
}

function buildHeroImagePrompt(recipeName, ingredients, steps) {
  return require('../src/prompts/recipeImagePrompts').buildRecipeHeroPrompt(recipeName, ingredients, steps);
}

// ─── Supabase Storage Operations ───

async function uploadImageBuffer(recipeId, buffer, imageType = 'hero', stepIndex = null) {
  const storageName = imageType === 'hero' ? 'hero.jpg' : `step_${stepIndex}.jpg`;
  const storagePath = `${recipeId}/${storageName}`;

  // Delete existing file first (upsert for storage)
  await supabase.storage.from('recipe-images').remove([storagePath]);

  const { error } = await supabase.storage
    .from('recipe-images')
    .upload(storagePath, buffer, { contentType: 'image/jpeg', upsert: true });

  if (error) throw new Error(`Storage upload failed: ${error.message}`);

  const { data: urlData } = supabase.storage.from('recipe-images').getPublicUrl(storagePath);
  return urlData.publicUrl;
}

async function upsertImageMetadata(recipeId, publicUrl, imageType = 'hero', stepIndex = null) {
  // Try to update first, then insert if no row exists
  const matchFilter = { recipe_id: recipeId, image_type: imageType, step_index: stepIndex };

  const { data: existing } = await supabase
    .from('recipe_images')
    .select('id')
    .match(matchFilter)
    .maybeSingle();

  if (existing) {
    const { error } = await supabase
      .from('recipe_images')
      .update({ storage_url: publicUrl })
      .eq('id', existing.id);
    if (error) throw new Error(`Image metadata update failed: ${error.message}`);
  } else {
    const { error } = await supabase
      .from('recipe_images')
      .insert({ recipe_id: recipeId, image_type: imageType, step_index: stepIndex, storage_url: publicUrl });
    if (error) throw new Error(`Image metadata insert failed: ${error.message}`);
  }
}

// ─── Extract ingredients from Supabase recipe data ───

/**
 * Extract a flat [{name, quantity}] array from a recipe's ingredients column.
 * Handles both tiered format and flat array format.
 */
function extractIngredients(ingredientsData) {
  if (!ingredientsData) return [];

  // Tiered format: { "2-3 servings": [{name, quantity}], "4-6 servings": [...] }
  if (typeof ingredientsData === 'object' && !Array.isArray(ingredientsData)) {
    // Try "2-3 servings" first, then first available tier
    const tier = ingredientsData['2-3 servings']
      || ingredientsData['4-6 servings']
      || Object.values(ingredientsData)[0];

    if (Array.isArray(tier)) {
      return tier.map(ing => ({
        name: ing.name || ing.ingredient_name || '',
        quantity: ing.quantity || '',
      })).filter(ing => ing.name);
    }
  }

  // Flat string array format (from pipeline): ["400g chicken breast", "2 tsp black pepper"]
  if (Array.isArray(ingredientsData)) {
    return ingredientsData.map(item => {
      if (typeof item === 'string') {
        return { name: item, quantity: '' };
      }
      return {
        name: item.name || item.ingredient_name || '',
        quantity: item.quantity || '',
      };
    }).filter(ing => ing.name);
  }

  return [];
}

/**
 * Extract flat ingredient strings for classification API.
 */
function extractFlatIngredientStrings(ingredients) {
  return ingredients.map(ing =>
    ing.quantity ? `${ing.quantity} ${ing.name}` : ing.name
  );
}

// ─── Main Processing ───

async function processRecipe(recipe) {
  const { id, name, steps, ingredients: ingredientsData, cuisine_type } = recipe;

  console.log(`\n${'═'.repeat(50)}`);
  console.log(`  ${name} (${id})`);
  console.log(`${'═'.repeat(50)}`);

  if (!steps || !Array.isArray(steps) || steps.length === 0) {
    console.log('  ⚠ No steps found — skipping');
    return { status: 'skipped', reason: 'no steps' };
  }

  const ingredients = extractIngredients(ingredientsData);
  console.log(`  Steps: ${steps.length} | Ingredients: ${ingredients.length} | Cuisine: ${cuisine_type || 'unknown'}`);

  // ─── Optional: Run classification pipeline ───
  if (doClassify && classifyRecipe) {
    try {
      const flatIngredients = extractFlatIngredientStrings(ingredients);
      const flatInstructions = steps.map(s => s.description || '');

      if (flatIngredients.length > 0 && flatInstructions.length > 0) {
        console.log(`\n  Classifying recipe...`);

        let classificationData = null;
        let nutritionData = null;

        try {
          const promises = [classifyRecipe(name, flatIngredients, flatInstructions)];
          if (getNutrition) promises.push(getNutrition(flatIngredients, 2));
          const results = await Promise.all(promises);
          classificationData = results[0];
          nutritionData = results[1] || null;
        } catch (err) {
          console.warn(`  WARN: Classification/nutrition failed: ${err.message}`);
        }

        const pipelineUpdate = {};

        if (classificationData) {
          console.log(`  Classification: cuisine=${classificationData.cuisine_type}, spice=${classificationData.spice_level}`);
          Object.assign(pipelineUpdate, {
            cuisine_type: classificationData.cuisine_type,
            spice_level: classificationData.spice_level,
            difficulty: DIFFICULTY_MAP[classificationData.difficulty] || classificationData.difficulty,
            cook_time_bucket: classificationData.cook_time_bucket,
            meal_type_tags: classificationData.meal_type,
            dietary_tags: classificationData.dietary_tags,
            allergen_tags: classificationData.allergen_tags,
            cooking_method: classificationData.cooking_method,
            fitness_goal: classificationData.fitness_goal,
            storage_tags: classificationData.storage_tags,
          });
          // Update local cuisine_type for image prompts
          recipe.cuisine_type = classificationData.cuisine_type;
        }

        if (nutritionData) {
          console.log(`  Nutrition: ${nutritionData.calories} kcal, ${nutritionData.protein_g}g protein`);
          Object.assign(pipelineUpdate, {
            calories: nutritionData.calories,
            protein_g: nutritionData.protein_g,
            carbs_g: nutritionData.carbs_g,
            fat_g: nutritionData.fat_g,
            fiber_g: nutritionData.fiber_g,
          });
        }

        if (Object.keys(pipelineUpdate).length > 0 && !isDryRun) {
          const { error } = await supabase.from('recipes').update(pipelineUpdate).eq('id', id);
          if (error) {
            console.warn(`  WARN: Classification update failed: ${error.message}`);
          } else {
            console.log(`  ✅ Classification saved: ${Object.keys(pipelineUpdate).length} fields`);
          }
        }
      }
    } catch (err) {
      console.warn(`  WARN: Classification skipped: ${err.message}`);
    }
  }

  // ─── Get existing step images ───
  let existingImages = {};
  if (skipExisting) {
    const { data: imgData } = await supabase
      .from('recipe_images')
      .select('step_index, storage_url')
      .eq('recipe_id', id)
      .eq('image_type', 'step');

    if (imgData) {
      for (const img of imgData) {
        if (img.step_index != null) existingImages[img.step_index] = img.storage_url;
      }
    }
  }

  let generatedCount = 0;
  let skippedCount = 0;

  // ─── Regenerate hero image ───
  if (regenHero) {
    console.log(`\n  🖼️  Hero image:`);
    const heroPrompt = buildHeroImagePrompt(name, ingredients, steps);

    if (isDryRun) {
      console.log(`    PROMPT: ${heroPrompt.substring(0, 150)}...`);
    } else {
      try {
        console.log(`    Generating hero image...`);
        const buffer = await generateImage(heroPrompt);
        const publicUrl = await uploadImageBuffer(id, buffer, 'hero');
        await upsertImageMetadata(id, publicUrl, 'hero');
        console.log(`    ✅ Hero image uploaded: ${publicUrl.substring(0, 80)}...`);
        generatedCount++;
      } catch (err) {
        console.warn(`    ❌ Hero image failed: ${err.message}`);
      }
    }
  }

  // ─── Regenerate step images ───
  const previousPhotos = [];
  for (let s = 0; s < steps.length; s++) {
    const stepNum = s + 1;
    const step = steps[s];

    if (skipExisting && Object.hasOwn(existingImages, s)) {
      if (existingImages[s]) previousPhotos.push(existingImages[s]);
      console.log(`  Step ${stepNum}: ⏭ Already has image — skipping`);
      skippedCount++;
      continue;
    }

    const prompt = buildStepImagePrompt(name, steps, s, ingredients, recipe.cuisine_type);

    console.log(`\n  Step ${stepNum}/${steps.length}: ${step.title || step.description?.substring(0, 50) || ''}...`);

    if (isDryRun) {
      console.log(`    PROMPT: ${prompt.substring(0, 200)}...`);
      // Show matched ingredients
      const descLower = (step.description || '').toLowerCase();
      const matched = ingredients.filter(ing => {
        const ingName = (ing.name || '').toLowerCase();
        const words = ingName.split(/\s+/).filter(w => w.length > 2);
        return words.some(w => descLower.includes(w));
      });
      if (step.ingredientsUsed) {
        console.log(`    INGREDIENTS (from sheet): ${step.ingredientsUsed}`);
      } else if (matched.length > 0) {
        console.log(`    INGREDIENTS (auto-matched): ${matched.map(i => `${i.quantity} ${i.name}`).join(', ')}`);
      } else {
        console.log(`    INGREDIENTS: (none matched for this step)`);
      }
      generatedCount++;
    } else {
      try {
        const buffer = await generateCatalogStepImage(prompt, previousPhotos);
        const publicUrl = await uploadImageBuffer(id, buffer, 'step', s);
        await upsertImageMetadata(id, publicUrl, 'step', s);
        previousPhotos.push(publicUrl);
        console.log(`    ✅ Step ${stepNum} image uploaded`);
        generatedCount++;
      } catch (err) {
        console.warn(`    ❌ Step ${stepNum} image failed: ${err.message}`);
      }
    }
  }

  const action = isDryRun ? 'previewed' : 'generated';
  console.log(`\n  Done: ${generatedCount} images ${action}, ${skippedCount} skipped`);
  return { status: 'success', generated: generatedCount, skipped: skippedCount };
}

// ─── Main ───

async function main() {
  console.log('╔══════════════════════════════════════════════════════╗');
  console.log('║  SpiceStrong Step Image Regenerator                 ║');
  console.log('╚══════════════════════════════════════════════════════╝\n');

  if (isDryRun) console.log('🔸 DRY RUN mode — will preview prompts only, no images generated\n');
  if (regenHero) console.log('🖼️  Hero images will also be regenerated\n');
  if (skipExisting) console.log('⏭  Skipping steps that already have images\n');
  if (doClassify) console.log('🏷️  Classification pipeline will run for each recipe\n');

  // Build query
  let query = supabase
    .from('recipes')
    .select('id, name, protein_id, steps, ingredients, cuisine_type, cooking_method')
    .eq('is_active', true)
    .order('created_at', { ascending: true });

  if (recipeIdArg) {
    query = query.eq('id', recipeIdArg);
  } else if (proteinArg) {
    query = query.eq('protein_id', proteinArg);
  }

  const { data: recipes, error } = await query;

  if (error) {
    console.error(`ERROR: Failed to fetch recipes: ${error.message}`);
    process.exit(1);
  }

  if (!recipes || recipes.length === 0) {
    console.log('No recipes found matching criteria.');
    process.exit(0);
  }

  console.log(`Found ${recipes.length} recipe(s) to process:\n`);
  recipes.forEach(r => console.log(`  - ${r.name} (${r.id})`));

  let totalGenerated = 0;
  let totalSkipped = 0;
  let totalFailed = 0;

  for (const recipe of recipes) {
    try {
      const result = await processRecipe(recipe);
      if (result.status === 'success') {
        totalGenerated += result.generated;
        totalSkipped += result.skipped;
      } else {
        totalSkipped++;
      }
    } catch (err) {
      console.error(`\n  ❌ FAILED: ${recipe.name} — ${err.message}`);
      totalFailed++;
    }
  }

  console.log(`\n${'═'.repeat(50)}`);
  console.log(`  REGENERATION COMPLETE`);
  console.log(`${'═'.repeat(50)}`);
  console.log(`  Recipes processed:  ${recipes.length}`);
  console.log(`  Images ${isDryRun ? 'previewed' : 'generated'}:  ${totalGenerated}`);
  console.log(`  Steps skipped:      ${totalSkipped}`);
  console.log(`  Failures:           ${totalFailed}`);
  console.log();

  if (totalFailed > 0) process.exit(1);
}

main().catch(err => {
  console.error('FATAL ERROR:', err);
  process.exit(1);
});
