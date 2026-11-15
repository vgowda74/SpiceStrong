#!/usr/bin/env node
'use strict';

// Offline asset preparation only; this tool and its ONNX runtime are not app imports.
// References retrieved 2026-11-14:
// U2-Net (Apache-2.0): https://github.com/xuebinqin/U-2-Net
// rembg (MIT) model URLs/checksums and preprocessing:
// https://github.com/danielgatis/rembg/blob/main/rembg/sessions/u2netp.py
// https://github.com/danielgatis/rembg/blob/main/rembg/sessions/u2net.py
// https://github.com/danielgatis/rembg/blob/main/rembg/sessions/base.py
// Node runtime: https://onnxruntime.ai/docs/get-started/with-javascript/node.html
// Install separately, leaving the app's package.json/lock untouched:
// npm install --prefix .tmp-release-check/ingredient-cutout-tools --no-audit --no-fund onnxruntime-node@1.31.1
// Usage: node scripts/prepare-legacy-ingredient-cutouts.cjs [--only=red_onion,salt] [--model=auto|small|full]
// --only processes selected files without replacing the generated full-batch map.
// Default auto uses the full model for the five visually verified repairs below;
// all other files use the small model. Explicit small/full overrides this choice.
// Forcing small can erase the flour pile or retain distant background specks.

const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const sharp = require('sharp');

const ROOT = path.resolve(__dirname, '..');
const WORK = path.join(ROOT, '.tmp-release-check', 'ingredient-cutout-tools');
const SOURCE = path.join(ROOT, 'assets', 'images', 'Ingradients');
const DESTINATION = path.join(ROOT, 'assets', 'images', 'ingredients', 'cutouts', 'legacy');
const MAP_FILE = path.join(ROOT, 'src', 'data', 'legacyIngredientCutoutMap.ts');
const EXTRA_STEMS = ['bacon', 'coconut-oil', 'dried-parsley', 'hearts-of-palm', 'protein-powder'];
const MODELS = {
  small: { file: 'u2netp.onnx', md5: '8e83ca70e441ab06c318d82300c84806' },
  full: { file: 'u2net.onnx', md5: '60024c5c889badc19c04ad937298a77b' },
};
const FULL_MODEL_REPAIRS = new Set(['chickpea_flour', 'wheat_flour', 'pork', 'nihari_masala', 'lemon_juice']);
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

function option(name) {
  const argument = process.argv.slice(2).find(value => value.startsWith(`--${name}=`));
  return argument ? argument.slice(name.length + 3) : undefined;
}

async function fileExists(file) {
  try { await fs.access(file); return true; } catch { return false; }
}

async function verifyModel(file, expectedMd5) {
  const bytes = await fs.readFile(file);
  if (crypto.createHash('md5').update(bytes).digest('hex') !== expectedMd5) {
    throw new Error(`Model checksum mismatch: ${path.basename(file)}; refusing inference.`);
  }
}

async function prepareModel(model) {
  const destination = path.join(WORK, model.file);
  if (!await fileExists(destination)) {
    const url = `https://github.com/danielgatis/rembg/releases/download/v0.0.0/${model.file}`;
    console.log(`Downloading verified ${model.file}`);
    const response = await fetch(url, { signal: AbortSignal.timeout(120000) });
    if (!response.ok) throw new Error(`Model download failed: HTTP ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (crypto.createHash('md5').update(bytes).digest('hex') !== model.md5) {
      throw new Error('Downloaded model checksum mismatch; no model was saved.');
    }
    await fs.writeFile(destination, bytes);
  }
  await verifyModel(destination, model.md5);
  return destination;
}

async function makeCutout(source, destination, session, ort) {
  // Keep original RGB; the model changes only alpha. No photo is regenerated.
  const original = await sharp(source).rotate().toColourspace('srgb').ensureAlpha().raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = original.info;
  const resized = await sharp(original.data, { raw: { width, height, channels: 4 } })
    .resize(320, 320, { fit: 'fill', kernel: 'lanczos3' }).removeAlpha().raw().toBuffer();
  let maximum = 0;
  for (const value of resized) maximum = Math.max(maximum, value);
  maximum = Math.max(maximum, 1);
  const plane = 320 * 320;
  const input = new Float32Array(3 * plane);
  for (let index = 0; index < plane; index++) {
    for (let channel = 0; channel < 3; channel++) {
      input[channel * plane + index] = (resized[index * 3 + channel] / maximum - MEAN[channel]) / STD[channel];
    }
  }
  const outputs = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, 320, 320]) });
  const prediction = outputs[session.outputNames[0]];
  const maskValues = prediction.data;
  const maskHeight = prediction.dims[prediction.dims.length - 2];
  const maskWidth = prediction.dims[prediction.dims.length - 1];
  const count = maskWidth * maskHeight;
  let low = Infinity, high = -Infinity;
  for (let index = 0; index < count; index++) {
    if (!Number.isFinite(maskValues[index])) throw new Error('Non-finite segmentation output.');
    low = Math.min(low, maskValues[index]);
    high = Math.max(high, maskValues[index]);
  }
  if (high - low < 1e-6) throw new Error('Flat segmentation mask; original left untouched.');
  const smallMask = Buffer.alloc(count);
  for (let index = 0; index < count; index++) {
    // Clear low-confidence background/halos, keeping a soft transition at edges.
    const probability = (maskValues[index] - low) / (high - low);
    smallMask[index] = Math.round(Math.max(0, Math.min(1, (probability - 0.04) / 0.92)) * 255);
  }
  const mask = await sharp(smallMask, { raw: { width: maskWidth, height: maskHeight, channels: 1 } })
    .resize(width, height, { fit: 'fill', kernel: 'lanczos3' }).extractChannel(0).raw().toBuffer();
  if (mask.length !== width * height) throw new Error('Unexpected mask channel count; refusing to apply alpha.');
  const rgba = Buffer.from(original.data);
  let left = width, top = height, right = -1, bottom = -1, foreground = 0, edgeForeground = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pixel = y * width + x;
      const alphaIndex = pixel * 4 + 3;
      rgba[alphaIndex] = Math.round(rgba[alphaIndex] * mask[pixel] / 255);
      if (rgba[alphaIndex] > 12) {
        left = Math.min(left, x); right = Math.max(right, x);
        top = Math.min(top, y); bottom = Math.max(bottom, y);
        foreground++;
        if (x < 3 || y < 3 || x >= width - 3 || y >= height - 3) edgeForeground++;
      }
    }
  }
  const fraction = foreground / (width * height);
  if (right < left || fraction < 0.003 || fraction > 0.97) throw new Error(`Suspicious foreground coverage ${(fraction * 100).toFixed(1)}%; not accepted.`);
  const cutWidth = right - left + 1, cutHeight = bottom - top + 1;
  const pad = Math.max(2, Math.round(Math.max(cutWidth, cutHeight) * 0.02));
  const trimmed = await sharp(rgba, { raw: { width, height, channels: 4 } })
    .extract({ left, top, width: cutWidth, height: cutHeight })
    .extend({ top: pad, bottom: pad, left: pad, right: pad, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png().toBuffer();
  const output = await sharp(trimmed)
    .resize({ width: 256, height: 256, fit: 'inside', withoutEnlargement: true })
    .png().toFile(destination);
  return {
    width, height, outputWidth: output.width, outputHeight: output.height,
    foregroundFraction: Number(fraction.toFixed(4)), edgeForeground,
    // Automated flags are not a claim of manual visual approval.
    flags: edgeForeground > 0 ? ['foreground-touches-original-edge'] : [],
  };
}

async function main() {
  const selectedModel = option('model') || 'auto';
  if (selectedModel !== 'auto' && !MODELS[selectedModel]) throw new Error('Use --model=auto, --model=small or --model=full.');
  const only = option('only')?.split(',').filter(Boolean);
  const ort = require(path.join(WORK, 'node_modules', 'onnxruntime-node'));
  await fs.mkdir(WORK, { recursive: true });
  await fs.mkdir(DESTINATION, { recursive: true });
  // Lazily create and reuse one checksummed session per selected model. Retain a
  // rejected setup promise too, so a failed download is not retried for each file.
  const sessions = new Map();
  function getSession(modelName) {
    if (!sessions.has(modelName)) {
      sessions.set(modelName, (async () => {
        const modelPath = await prepareModel(MODELS[modelName]);
        return ort.InferenceSession.create(modelPath, {
          executionProviders: ['cpu'], intraOpNumThreads: Math.min(4, os.availableParallelism()),
        });
      })());
    }
    return sessions.get(modelName);
  }
  const legacyFiles = (await fs.readdir(SOURCE)).filter(file => /\.png$/i.test(file)).sort();
  let inputs = legacyFiles.map(file => ({ source: path.join(SOURCE, file), stem: path.parse(file).name }));
  inputs.push(...EXTRA_STEMS.map(stem => ({ source: path.join(ROOT, 'assets', 'images', 'ingredients', `${stem}.jpg`), stem })));
  if (only) inputs = inputs.filter(input => only.includes(input.stem));
  const report = { mode: selectedModel, createdAt: new Date().toISOString(), outputs: [], rejected: [] };
  try {
    for (const input of inputs) {
      const modelName = selectedModel === 'auto' ? (FULL_MODEL_REPAIRS.has(input.stem) ? 'full' : 'small') : selectedModel;
      const model = MODELS[modelName];
      try {
        const session = await getSession(modelName);
        const result = await makeCutout(input.source, path.join(DESTINATION, `${input.stem}.png`), session, ort);
        report.outputs.push({ stem: input.stem, source: path.relative(ROOT, input.source), model: model.file, ...result });
        console.log(`${input.stem} (${model.file}): ${result.outputWidth}x${result.outputHeight}${result.flags.length ? ` [${result.flags.join(', ')}]` : ''}`);
      } catch (error) {
        report.rejected.push({ stem: input.stem, model: model.file, error: String(error.message || error) });
        console.log(`REJECTED ${input.stem} (${model.file}): ${error.message || error}`);
      }
    }
  } finally {
    await Promise.allSettled([...sessions.values()].map(async pending => (await pending).release()));
  }
  const reportFile = path.join(WORK, `report-${selectedModel}${only ? '-selected' : ''}.json`);
  await fs.writeFile(reportFile, `${JSON.stringify(report, null, 2)}\n`);
  if (!only) {
    const entries = report.outputs.map(result => {
      const key = result.stem.replace(/[_-]+/g, ' ');
      return `  ${JSON.stringify(key)}: require(${JSON.stringify(`../../assets/images/ingredients/cutouts/legacy/${result.stem}.png`)}),`;
    });
    await fs.writeFile(MAP_FILE, [
      '/** Generated by scripts/prepare-legacy-ingredient-cutouts.cjs; original RGB with local U2-Net alpha masks. */',
      "import type { ImageSourcePropType } from 'react-native';", '',
      'export const LEGACY_INGREDIENT_CUTOUTS: Record<string, ImageSourcePropType> = {',
      ...entries, '};', '',
    ].join('\n'));
  }
  console.log(`Finished ${report.outputs.length}/${inputs.length}; rejected ${report.rejected.length}. Report: ${path.relative(ROOT, reportFile)}`);
}

main().catch(error => { console.error(error.message || error); process.exitCode = 1; });
