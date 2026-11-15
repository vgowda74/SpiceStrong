#!/usr/bin/env node
/**
 * generate-images-for-recipe.js
 *
 * Generates hero + step images for an existing recipe that was inserted
 * directly into Supabase (without going through the onboard script).
 *
 * Usage:
 *   node scripts/generate-images-for-recipe.js <recipe-id>
 *
 * Example:
 *   node scripts/generate-images-for-recipe.js curated-eggs-highprotein-masala-oats-upma
 */

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

const { createClient } = require('@supabase/supabase-js');
const { fal } = require('@fal-ai/client');
const { generateCatalogStepImage } = require('./lib/generateCatalogStepImage');
const { buildRecipeHeroPrompt, buildRecipeStepPrompt } = require('../src/prompts/recipeImagePrompts');

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('ERROR: Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY in .env');
  process.exit(1);
}

const keyType = process.env.SUPABASE_SERVICE_ROLE_KEY ? 'service_role' : 'anon';
console.log(`Using Supabase key: ${keyType}`);

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

// ── Image Generation ──

async function generateImage(prompt) {
  console.log(`  Prompt: ${prompt.substring(0, 90)}...`);
  const result = await fal.subscribe('fal-ai/nano-banana-2', {
    input: { prompt, image_size: 'square_hd' },
  });
  const imageUrl = result.data.images[0].url;
  const response = await fetch(imageUrl);
  if (!response.ok) throw new Error(`Failed to download generated image: ${response.status}`);
  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

async function uploadImageBuffer(recipeId, buffer, imageType, stepIndex) {
  const storageName = imageType === 'hero' ? 'hero.jpg' : `step_${stepIndex}.jpg`;
  const storagePath = `${recipeId}/${storageName}`;
  const { error } = await supabase.storage
    .from('recipe-images')
    .upload(storagePath, buffer, { contentType: 'image/jpeg', upsert: true });
  if (error) throw new Error(`Storage upload failed: ${error.message}`);
  const { data: urlData } = supabase.storage.from('recipe-images').getPublicUrl(storagePath);
  return urlData.publicUrl;
}

async function insertImageMetadata(recipeId, publicUrl, imageType, stepIndex) {
  const { error } = await supabase
    .from('recipe_images')
    .insert({ recipe_id: recipeId, image_type: imageType, step_index: stepIndex ?? null, storage_url: publicUrl });
  if (error) throw new Error(`DB insert failed: ${error.message}`);
}

// ── Main ──

async function main() {
  const recipeId = process.argv[2];
  if (!recipeId) {
    console.error('Usage: node scripts/generate-images-for-recipe.js <recipe-id>');
    process.exit(1);
  }

  console.log(`\nFetching recipe: ${recipeId}`);
  const { data: recipe, error } = await supabase
    .from('recipes')
    .select('*')
    .eq('id', recipeId)
    .single();

  if (error || !recipe) {
    console.error('ERROR: Recipe not found:', error?.message);
    process.exit(1);
  }

  console.log(`Found: ${recipe.name} (${recipe.steps.length} steps)`);

  const { data: existingImages } = await supabase
    .from('recipe_images')
    .select('image_type, step_index, storage_url')
    .eq('recipe_id', recipeId);

  const hasHero = existingImages?.some(i => i.image_type === 'hero');
  const existingSteps = new Map((existingImages || []).filter(i => i.image_type === 'step').map(i => [i.step_index, i.storage_url]));

  const ingredients = recipe.ingredients?.['1 serving'] || recipe.ingredients?.['2-3 servings'] || [];

  // Hero image
  if (hasHero) {
    console.log('\n✓ Hero image already exists, skipping.');
  } else {
    console.log('\n→ Generating hero image...');
    try {
      const buffer = await generateImage(buildRecipeHeroPrompt(recipe.name, ingredients, recipe.steps));
      const publicUrl = await uploadImageBuffer(recipeId, buffer, 'hero', null);
      await insertImageMetadata(recipeId, publicUrl, 'hero', null);
      console.log(`  ✓ Hero uploaded: ${publicUrl}`);
    } catch (err) {
      console.error(`  ✗ Hero failed: ${err.message}`);
    }
  }

  // Step images
  const previousPhotos = [];
  console.log(`\n→ Generating ${recipe.steps.length} step images...`);
  for (let i = 0; i < recipe.steps.length; i++) {
    if (existingSteps.has(i)) {
      if (existingSteps.get(i)) previousPhotos.push(existingSteps.get(i));
      console.log(`  ✓ Step ${i} already exists, skipping.`);
      continue;
    }
    console.log(`\n  Step ${i}: ${recipe.steps[i].title}`);
    try {
      const buffer = await generateCatalogStepImage(buildRecipeStepPrompt(recipe.name, recipe.steps, i, ingredients), previousPhotos);
      const publicUrl = await uploadImageBuffer(recipeId, buffer, 'step', i);
      await insertImageMetadata(recipeId, publicUrl, 'step', i);
      previousPhotos.push(publicUrl);
      console.log(`  ✓ Step ${i} uploaded: ${publicUrl}`);
    } catch (err) {
      console.error(`  ✗ Step ${i} failed: ${err.message}`);
    }
  }

  console.log('\n✅ Done! All images generated and uploaded.');
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
