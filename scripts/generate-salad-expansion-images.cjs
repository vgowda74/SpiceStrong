// Resumable image preparation. No recipe rows are inserted or published here.
require('dotenv').config({ quiet: true });
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { fal } = require('@fal-ai/client');
const { coachingAdmin } = require('./lib/workoutCoachingAdmin.cjs');
const { generateCatalogStepImage } = require('./lib/generateCatalogStepImage');
const { buildRecipeHeroPrompt, buildRecipeStepPrompt } = require('../src/prompts/recipeImagePrompts');
const dir = path.resolve(__dirname, '../output/recipe-expansion-2026-12-04');
fal.config({ credentials: process.env.FAL_KEY || process.env.EXPO_PUBLIC_FAL_KEY });
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
const limit = Number(process.argv.find(arg => arg.startsWith('--limit='))?.split('=')[1] || 1);
const only = process.argv.find(arg => arg.startsWith('--only='))?.slice(7);
async function main() {
  const admin = await coachingAdmin();
  for (const entry of manifest.rows.filter(row => !only || row.key === only).slice(0, limit)) {
    const draft = JSON.parse(fs.readFileSync(path.join(dir, entry.key + '.json'), 'utf8'));
    const folder = path.join(dir, 'images', entry.key);
    fs.mkdirSync(folder, { recursive: true });
    const journalFile = path.join(folder, 'manifest.json');
    const images = fs.existsSync(journalFile) ? JSON.parse(fs.readFileSync(journalFile, 'utf8')) : { recipeId: draft.id, reviewed: false, rows: [] };
    const previous = [];
    for (let index = -1; index < draft.steps.length; index++) {
      const old = images.rows.find(row => row.index === index);
      if (old && fs.existsSync(old.localFile)) { if (index >= 0) previous.push(old.publicUrl); continue; }
      const kind = index < 0 ? 'hero' : `step-${index}`;
      const localFile = path.join(folder, kind + '.jpg');
      let bytes;
      if (fs.existsSync(localFile)) bytes = fs.readFileSync(localFile);
      else if (index < 0) {
        const result = await fal.subscribe('fal-ai/nano-banana-2', { input: { prompt: buildRecipeHeroPrompt(draft.title, draft.ingredients, draft.steps), image_size: 'square_hd' } });
        const response = await fetch(result.data.images[0].url, { signal: AbortSignal.timeout(60000) });
        if (!response.ok) throw Error('Hero download failed');
        bytes = Buffer.from(await response.arrayBuffer());
      } else bytes = await generateCatalogStepImage(buildRecipeStepPrompt(draft.title, draft.steps, index, draft.ingredients), previous);
      fs.writeFileSync(localFile, bytes);
      const digest = crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 16);
      const storagePath = `${draft.id}/review-20261204/${kind}-${digest}.jpg`;
      const { error } = await admin.client.storage.from('recipe-images').upload(storagePath, bytes, { contentType: 'image/jpeg', upsert: false });
      if (error && error.statusCode !== '409' && !/already exists/i.test(error.message)) throw Error('Recipe image upload failed');
      const { data } = admin.client.storage.from('recipe-images').getPublicUrl(storagePath);
      const response = await fetch(data.publicUrl, { method: 'HEAD', signal: AbortSignal.timeout(20000) });
      if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) throw Error('Public image verification failed');
      images.rows = images.rows.filter(row => row.index !== index).concat({ index, kind, localFile, publicUrl: data.publicUrl, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), publicReadVerified: true });
      fs.writeFileSync(journalFile, JSON.stringify(images, null, 2));
      if (index >= 0) previous.push(data.publicUrl);
      console.log(JSON.stringify({ recipe: draft.title, image: kind, stored: true }));
    }
  }
}
main().catch(error => { console.error('Image preparation stopped: ' + String(error.message).replace(/https?:\/\/\S+/g, '[provider]')); process.exitCode = 1; });
