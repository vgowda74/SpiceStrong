#!/usr/bin/env node
/** Generate a preview outside the app bundle; never change the live audio resolver. */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { fal } = require('@fal-ai/client');
const dotenv = require('dotenv');

const ROOT = path.resolve(__dirname, '..');
const config = require('../_internal/design-reference/workout-coach-sample-v3.json');
const outputFolder = path.join(ROOT, 'output', 'workout-coaching');
const destination = path.join(outputFolder, config.sample.outputFile);

function validMp3(bytes) {
  return bytes.length >= 1024 && bytes.length <= 5 * 1024 * 1024
    && (bytes.toString('ascii', 0, 3) === 'ID3' || bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0);
}

async function main() {
  if (!process.argv.includes('--generate')) {
    console.log('One coach preview is prepared. --generate creates it outside the app bundle.');
    return;
  }
  if (fs.existsSync(destination)) {
    if (!validMp3(fs.readFileSync(destination))) throw new Error('Unexpected saved preview.');
    console.log('The existing coach preview is ready. No generation request was sent.');
    return;
  }
  const envPath = path.join(ROOT, '.env');
  const local = fs.existsSync(envPath) ? dotenv.parse(fs.readFileSync(envPath)) : {};
  const environment = { ...local, ...process.env };
  // User-entered credentials stay outside the workspace and the mobile bundle.
  const privateKeyPath = path.join(os.homedir(), '.codex', 'private', 'spicestrong-fal-key.txt');
  const privateKey = fs.existsSync(privateKeyPath) ? fs.readFileSync(privateKeyPath, 'utf8').trim() : '';
  const credential = privateKey || environment.FAL_KEY || environment.EXPO_PUBLIC_FAL_KEY;
  if (!credential) {
    console.error('Voice generation access is not configured. No audio or app changes were made.');
    process.exitCode = 1;
    return;
  }
  fal.config({ credentials: credential });
  const result = await fal.subscribe(config.model, {
    input: {
      text: [config.sample.deliveryTag, config.sample.text].filter(Boolean).join(' '),
      voice: config.voice, stability: config.stability, similarity_boost: config.similarity_boost,
      language_code: 'en', output_format: 'mp3_44100_128', apply_text_normalization: 'on',
      enable_safety_checker: true,
    },
    logs: false, pollInterval: 1500, timeout: 60000,
  });
  const url = new URL(result.data?.audio?.url || '');
  if (url.protocol !== 'https:' || !/(^|\.)fal\.media$/.test(url.hostname)) throw new Error('Unexpected audio destination.');
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error('Could not download the coach preview.');
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!validMp3(bytes)) throw new Error('Unexpected generated audio.');
  fs.mkdirSync(outputFolder, { recursive: true });
  fs.writeFileSync(destination, bytes, { flag: 'wx' });
  console.log(`Coach preview saved outside the app bundle (${Math.round(bytes.length / 1024)} KiB).`);
}

main().catch(error => {
  const status = Number(error?.status ?? error?.statusCode);
  console.error('The voice service could not generate the preview. No audio resolver or bundled assets were changed.');
  if (Number.isInteger(status) && status >= 400 && status <= 599) console.error(`Provider HTTP status: ${status}.`);
  console.error('No provider credentials or response bodies were printed.');
  process.exitCode = 1;
});
