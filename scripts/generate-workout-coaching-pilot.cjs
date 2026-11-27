#!/usr/bin/env node
/** Generate one approved narration offline. No generation keys are shipped to the app. */
const fs = require('node:fs');
const path = require('node:path');
const { fal } = require('@fal-ai/client');
const dotenv = require('dotenv');

const ROOT = path.resolve(__dirname, '..');
const pilot = require('../src/workouts/benchPressCoachingAudio.json');
const destination = path.join(ROOT, 'assets/audio/workouts/dumbbell-bench-press-coach-v1.mp3');
const resolverPath = path.join(ROOT, 'src/workouts/workoutCoachingAudio.ts');

function enablePilot() {
  const bytes = fs.readFileSync(destination);
  const mp3 = bytes.toString('ascii', 0, 3) === 'ID3' || bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
  if (!mp3 || bytes.length < 1024 || bytes.length > 5 * 1024 * 1024) throw new Error('Unexpected saved recording.');
  const source = [
    "import pilot from './benchPressCoachingAudio.json';",
    '',
    '/** Only the reviewed bench-press script uses this generated audio pilot. */',
    'export function getWorkoutCoachingAudio(text: string): number | undefined {',
    "  return text.trim() === pilot.text ? require('@/assets/audio/workouts/dumbbell-bench-press-coach-v1.mp3') : undefined;",
    '}',
    '',
  ].join('\n');
  fs.writeFileSync(resolverPath, source);
}

async function main() {
  if (!process.argv.includes('--generate')) {
    console.log('One bench-press narration is prepared. --generate requests this single recording.');
    return;
  }
  if (fs.existsSync(destination)) {
    enablePilot();
    console.log('The saved bench-press pilot is enabled. No new generation request was sent.');
    return;
  }
  const envPath = path.join(ROOT, '.env');
  const fileEnv = fs.existsSync(envPath) ? dotenv.parse(fs.readFileSync(envPath)) : {};
  const environment = { ...fileEnv, ...process.env };
  const credential = environment.FAL_KEY || environment.EXPO_PUBLIC_FAL_KEY;
  if (!credential) throw new Error('Existing fal generation access is not configured.');
  fal.config({ credentials: credential });
  const result = await fal.subscribe(pilot.model, {
    input: { text: pilot.text, voice: pilot.voice, stability: 0.5, similarity_boost: 0.65,
      output_format: 'mp3_44100_128', apply_text_normalization: 'on', enable_safety_checker: true },
    logs: false,
    pollInterval: 1500,
    timeout: 180000,
  });
  const url = new URL(result.data?.audio?.url || '');
  if (url.protocol !== 'https:' || !/(^|\.)fal\.media$/.test(url.hostname)) {
    throw new Error('Generation did not return a recognized fal media download.');
  }
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`Could not retrieve the generated recording (HTTP ${response.status}).`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const mp3 = bytes.toString('ascii', 0, 3) === 'ID3' || bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
  if (!mp3 || bytes.length < 1024 || bytes.length > 5 * 1024 * 1024) {
    throw new Error('The provider returned an unexpected audio format or size.');
  }
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, bytes, { flag: 'wx' });
  enablePilot();
  console.log(`Saved one generated bench-press recording (${Math.round(bytes.length / 1024)} KiB).`);
}

main().catch(error => {
  const status = Number(error?.status ?? error?.statusCode);
  console.error('The bench-press audio could not be generated. No provider credentials or response bodies were printed.');
  if (Number.isInteger(status) && status >= 400 && status <= 599) console.error(`Provider HTTP status: ${status}.`);
  console.error(`Failure category: ${error?.name === 'ValidationError' ? 'input validation' : error?.name === 'ApiError' ? 'provider request' : 'generation or download'}.`);
  process.exitCode = 1;
});
