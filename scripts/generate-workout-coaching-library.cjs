#!/usr/bin/env node
/** Generate immutable reviewed cues once, outside the app bundle. Safe to resume. */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const dotenv = require('dotenv');
const { fal } = require('@fal-ai/client');
const { ROOT, folder, plan, validMp3 } = require('./lib/workoutCoachingPlan.cjs');

async function main() {
  const catalog = plan();
  const characters = catalog.entries.reduce((total, item) => total + item.text.length, 0);
  console.log(`Reviewed exercises: ${catalog.exerciseCount}; unique coach/transition clips: ${catalog.entries.length}; characters: ${characters}.`);
  console.log(`Estimated generation at $0.04/1000 characters: $${(characters * 0.04 / 1000).toFixed(2)}, before retakes.`);
  if (!process.argv.includes('--generate')) return;
  const argument = (name, fallback) => {
    const value = process.argv.find(arg => arg.startsWith(`--${name}=`));
    const parsed = value ? Number(value.slice(name.length + 3)) : fallback;
    if (!Number.isInteger(parsed)) throw new Error('Invalid generation range.');
    return parsed;
  };
  const start = argument('start', 0), end = argument('end', catalog.entries.length), workers = argument('workers', 2);
  if (start < 0 || end > catalog.entries.length || end <= start || workers < 1 || workers > 6) throw new Error('Invalid generation range.');
  const workItems = catalog.entries.slice(start, end);
  const envPath = path.join(ROOT, '.env');
  const env = { ...(fs.existsSync(envPath) ? dotenv.parse(fs.readFileSync(envPath)) : {}), ...process.env };
  const keyFile = path.join(os.homedir(), '.codex', 'private', 'spicestrong-fal-key.txt');
  const privateKey = fs.existsSync(keyFile) ? fs.readFileSync(keyFile, 'utf8').trim() : '';
  const credential = privateKey || env.FAL_KEY || env.EXPO_PUBLIC_FAL_KEY;
  if (!credential) throw new Error('Voice generation access is not configured.');
  fal.config({ credentials: credential });
  fs.mkdirSync(folder, { recursive: true });
  let cursor = 0, completed = 0, stopped = false;
  const worker = async () => {
    while (!stopped && cursor < workItems.length) {
      const item = workItems[cursor++];
      try {
        if (fs.existsSync(item.local) && !validMp3(fs.readFileSync(item.local))) throw new Error('Invalid saved audio.');
        if (!fs.existsSync(item.local)) {
          const result = await fal.subscribe(catalog.voice.model, {
            input: { text: item.text, voice: catalog.voice.voice, stability: catalog.voice.stability,
              similarity_boost: catalog.voice.similarity_boost, language_code: 'en', output_format: 'mp3_44100_128',
              apply_text_normalization: 'on', enable_safety_checker: true },
            logs: false, pollInterval: 1500, timeout: 90000,
          });
          const url = new URL(result.data?.audio?.url || '');
          if (url.protocol !== 'https:' || !/(^|\.)fal\.media$/.test(url.hostname)) throw new Error('Unexpected generated audio location.');
          const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
          if (!response.ok) throw new Error('Could not download generated audio.');
          const bytes = Buffer.from(await response.arrayBuffer());
          if (!validMp3(bytes)) throw new Error('Unexpected generated audio format.');
          fs.writeFileSync(item.local, bytes, { flag: 'wx' });
        }
        completed++;
        if (completed % 20 === 0 || completed === workItems.length) console.log(`Generated/verified ${completed}/${workItems.length} recordings${workItems.length === catalog.entries.length ? '' : ' in the selected range'}.`);
      } catch (error) {
        stopped = true;
        const status = Number(error?.status ?? error?.statusCode);
        throw new Error(`Voice generation stopped${Number.isInteger(status) ? ` (HTTP ${status})` : ''}. Completed recordings are retained for resume. No credentials were printed.`);
      }
    }
  };
  const results = await Promise.allSettled(Array.from({ length: workers }, () => worker()));
  const failure = results.find(result => result.status === 'rejected');
  if (failure) throw failure.reason;
  if (start !== 0 || end !== catalog.entries.length) {
    console.log('Selected range complete. The full run will validate the combined inventory before upload.');
    return;
  }
  const entries = catalog.entries.map(({ local, ...item }) => {
    const bytes = fs.readFileSync(local);
    if (!validMp3(bytes)) throw new Error('A final recording failed media validation.');
    return { ...item, bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
  });
  fs.writeFileSync(path.join(folder, 'inventory.json'), JSON.stringify({ revision: catalog.revision,
    bucket: catalog.bucket, exerciseCount: catalog.exerciseCount, entries }, null, 2));
  console.log(`Complete: ${entries.length} recordings saved outside the app bundle. Upload verification is required before enabling playback.`);
}

main().catch(error => { console.error(error instanceof Error ? error.message : 'Voice generation stopped.'); process.exitCode = 1; });
