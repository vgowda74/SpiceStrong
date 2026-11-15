const { fal } = require('@fal-ai/client');
const { withCookingSettingReference } = require('../../src/prompts/recipeImagePrompts');

// Only earlier, successfully stored steps from this recipe are passed in.
async function generateCatalogStepImage(prompt, previousPhotos) {
  const latest = previousPhotos.at(-1);
  const first = previousPhotos[0];
  const references = latest && first !== latest ? [latest, first] : [latest];
  const result = latest
    ? await fal.subscribe('fal-ai/flux-2-pro/edit', {
      input: {
        prompt: references.length === 2 ? withCookingSettingReference(prompt) : prompt,
        image_urls: references, image_size: 'square_hd', output_format: 'jpeg',
      },
    })
    : await fal.subscribe('fal-ai/flux/dev', {
      input: { prompt, image_size: 'square_hd', num_images: 1, output_format: 'jpeg' },
    });
  const response = await fetch(result.data.images[0].url);
  if (!response.ok) throw new Error(`Failed to download cooking-step image: ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

module.exports = { generateCatalogStepImage };
