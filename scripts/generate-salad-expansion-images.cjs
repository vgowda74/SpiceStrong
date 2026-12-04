// Resumable image preparation. No recipe rows are inserted or published here.
require('dotenv').config({ quiet: true });
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { fal } = require('@fal-ai/client');
const { coachingAdmin } = require('./lib/workoutCoachingAdmin.cjs');
const { buildRecipeHeroPrompt } = require('../src/prompts/recipeImagePrompts');
const dir = path.resolve(__dirname, '../output/recipe-expansion-2026-12-04');
const privateKeyFile = path.join(require('node:os').homedir(), '.codex/private/spicestrong-fal-key.txt');
fal.config({ credentials: fs.existsSync(privateKeyFile) ? fs.readFileSync(privateKeyFile, 'utf8').trim() : process.env.FAL_KEY || process.env.EXPO_PUBLIC_FAL_KEY });
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
const limit = Number(process.argv.find(arg => arg.startsWith('--limit='))?.split('=')[1] || 1);
const only = process.argv.find(arg => arg.startsWith('--only='))?.slice(7);
function scenePrompt(draft, index) {
  const step = draft.steps[index], title = step.title;
  const names = keys => draft.ingredients.filter(i => keys.includes(i.key)).map(i => i.name).join(', ');
  let moment;
  if (/^Weigh|^Prepare the full/.test(title)) moment = `Close view of a cook slicing ${names(['cucumber', 'cabbage', 'carrots', 'pepper', 'potato', 'lettuce', 'tomatoes', 'spinach', 'beet']).split(', ')[0]} on a clean cutting board. Only this listed vegetable and the knife are visible. This is initial preparation: no cooked protein, dressing, finished salad, serving bowls or frying pan.`;
  else if (/dressing/.test(title)) moment = `A small clean glass mixing bowl on a wooden counter. A whisk mixes ONLY the measured dressing ingredients: ${names(['lemon','lime','vinegar','yogurt','mustard','tahini','soySauce','oil','garlic','ginger','parsley','cilantro','mint','cumin','paprika','oregano','salt','peppercorn','peanuts'])}. No protein, salad vegetables, frying pan or finished dish is visible. The dressing is still separate from the salad.`;
  else if (/Assemble/.test(title)) moment = `In a large clean mixing bowl, a cook folds the fully cooked protein and prepared vegetables together with dressing. Recognizable ingredients: ${draft.ingredients.map(i=>i.name).join(', ')}. Protein is fully cooked. No heat or stovetop: this is salad assembly, with tongs above the bowl. Do not add ingredients absent from this list.`;
  else if (/Serve or chill|Chill and freeze/.test(title)) moment = `A closed clear food-storage container on a refrigerator shelf containing ${draft.title}, matching its ingredients. The food is already fully prepared and safely chilled. No raw food, hands touching food or food spills. No unrelated dishes.`;
  else if (/Cook the chicken|Sear the fajita/.test(title)) moment = 'A wide nonstick skillet with only chicken strips about 2 cm thick being turned with clean tongs. Chicken has light golden browning and opaque cooked surfaces. No salad, lettuce, tomatoes, beans, dressing or serving plates.';
  else if (/Bake the salmon/.test(title)) moment = 'A lined oven tray holding only baked salmon fillets, lightly browned and opaque, a cook gently testing a thick fillet with a food thermometer. No salad or plated finished meal.';
  else if (/Cook the prawns/.test(title)) moment = 'Peeled prawns in a nonstick skillet being turned with tongs; pearly opaque curled cooked prawns, no salad vegetables, noodles, dressing or plating.';
  else if (/Cook and rest the pork/.test(title)) moment = 'Cooked pork tenderloin medallions resting on a clean plate beside an idle skillet; lightly browned outside and moist inside. No cabbage, salad dressing, finished salad or raw pork.';
  else if (/egg omelet/.test(title)) moment = 'A fully set plain egg and egg-white omelet cut into bite-size squares on a clean cutting board. No raw eggs, runny egg, vegetables, salad or dressing.';
  else if (/Brown the tofu/.test(title)) moment = 'Firm tofu cut into 2 cm cubes browning in a wide nonstick skillet, a spatula turning the cubes. Only tofu and a light oil sheen, no salad, vegetables, noodles or dressing.';
  else if (/Hydrate and cook the soy/.test(title)) moment = 'Hydrated textured soy granules lightly browning in a nonstick skillet, stirred with a wooden spoon. Only small soy crumbles, no beans, grains, salad or dressing.';
  else if (/Prepare the tuna/.test(title)) moment = 'Drained canned light tuna flakes in a fine mesh sieve over a clean bowl, packing water drained away. No fresh raw tuna steak, salad vegetables, mayonnaise or completed salad.';
  else if (/Cook the grains and vegetables/.test(title)) moment = `A clean saucepan containing only ${names(['quinoa','soba','edamame','corn','broccoli'])}; focus on the first listed component being cooked according to the instruction, without inventing a combined dish. Edamame, if shown, MUST be individual shelled oval green beans, removed from the pods. No pods, pea pods, green peas, cooked meat, salad, dressing or final plating.`;
  else if (/Prepare the protein base/.test(title)) moment = `Drained ready-cooked ${names(['lentils','whiteBeans','blackBeans','chickpeas','edamame'])} in a clean sieve over a bowl. No raw dried beans, salad assembly, dressing or serving plate.`;
  else moment = `One exact cooking moment described here: ${step.description}. Do not show actions from later steps. ${/Reheat/.test(title) ? 'Use one microwave-safe food container, lid loose, already fully cooked food.' : ''}`;
  return `Realistic documentary home cooking photograph. ${moment} Consistent neutral daylight from the left, clean wooden worktop, practical utensils, natural food textures, clear close three-quarter overhead view. One photograph, no text, no collage, no labels, no invented side dishes. Recipe name is context only: ${draft.title}. Depict only the current action, not a hero image of the completed recipe.`;
}
async function main() {
  const admin = await coachingAdmin();
  for (const entry of manifest.rows.filter(row => !only || row.key === only).slice(0, limit)) {
    const draft = JSON.parse(fs.readFileSync(path.join(dir, entry.key + '.json'), 'utf8'));
    const folder = path.join(dir, 'images', entry.key);
    fs.mkdirSync(folder, { recursive: true });
    const journalFile = path.join(folder, 'manifest-v2.json');
    const images = fs.existsSync(journalFile) ? JSON.parse(fs.readFileSync(journalFile, 'utf8')) : { recipeId: draft.id, reviewed: false, rows: [] };
    const oldJournal = path.join(folder, 'manifest.json');
    if (!images.rows.length && fs.existsSync(oldJournal)) {
      const hero = JSON.parse(fs.readFileSync(oldJournal, 'utf8')).rows.find(row => row.index === -1);
      if (hero) images.rows.push(hero);
    }
    for (let index = -1; index < draft.steps.length; index++) {
      const old = images.rows.find(row => row.index === index);
      if (old && fs.existsSync(old.localFile)) continue;
      const kind = index < 0 ? 'hero' : `step-${index}`;
      const localFile = path.join(folder, index < 0 ? kind + '.jpg' : kind + '-v2.jpg');
      let bytes;
      if (fs.existsSync(localFile)) bytes = fs.readFileSync(localFile);
      else if (index < 0) {
        const result = await fal.subscribe('fal-ai/nano-banana-2', { input: { prompt: buildRecipeHeroPrompt(draft.title, draft.ingredients, draft.steps), aspect_ratio: '1:1', resolution: '1K', output_format: 'jpeg' } });
        const response = await fetch(result.data.images[0].url, { signal: AbortSignal.timeout(60000) });
        if (!response.ok) throw Error('Hero download failed');
        bytes = Buffer.from(await response.arrayBuffer());
      } else {
        const result = await fal.subscribe('fal-ai/nano-banana-2', { input: { prompt: scenePrompt(draft, index), aspect_ratio: '1:1', resolution: '1K', output_format: 'jpeg' } });
        const response = await fetch(result.data.images[0].url, { signal: AbortSignal.timeout(60000) });
        if (!response.ok) throw Error('Step download failed');
        bytes = Buffer.from(await response.arrayBuffer());
      }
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
      console.log(JSON.stringify({ recipe: draft.title, image: kind, stored: true }));
    }
  }
}
main().catch(error => { console.error('Image preparation stopped: ' + String(error.message).replace(/https?:\/\/\S+/g, '[provider]')); process.exitCode = 1; });
