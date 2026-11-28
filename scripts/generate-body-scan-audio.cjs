const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const ts = require('typescript');
const { fal } = require('@fal-ai/client');
const root = path.resolve(__dirname, '..');
const voice = require('../_internal/design-reference/workout-coach-sample-v3.json');
const { validMp3 } = require('./lib/workoutCoachingPlan.cjs');
const folder = path.join(root, 'assets/audio/body-scan');
const texts = new Set(['1', '2', '3',
  'Tilt the top of the phone slightly toward you to center the line.',
  'Tilt the top of the phone slightly away from you to center the line.',
]);
const poses = [];
for (const file of ['src/bodyScan/captureGuidance.ts', 'src/bodyScan/fourViewGuidance.ts', 'app/screens/BodyScanScreen.tsx']) {
  const source = ts.createSourceFile(file, fs.readFileSync(path.join(root, file), 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  function walk(node, spoken = !file.endsWith('tsx')) {
    if (ts.isCallExpression(node) && ['speakGuidance', 'playScanAudio'].includes(node.expression.getText(source))) {
      if (node.arguments[0]) walk(node.arguments[0], true);
      return;
    }
    if (spoken && ts.isStringLiteral(node) && node.text.includes(' ') && /[.!?…]$/.test(node.text) && !node.text.includes('\n') && node.text.length < 300) texts.add(node.text);
    if (file.includes('fourViewGuidance') && ts.isPropertyAssignment(node) && node.name.getText(source) === 'instruction') poses.push(node.initializer.text);
    ts.forEachChild(node, child => walk(child, spoken));
  }
  walk(source);
}
texts.add(`Front photo ready. ${poses[0]}`);
texts.add(`Right side captured. ${poses[1]}`);
texts.add(`Back captured. ${poses[2]}`);
async function main() {
  const env = { ...require('dotenv').config({ quiet: true }).parsed, ...process.env };
  const privatePath = path.join(os.homedir(), '.codex/private/spicestrong-fal-key.txt');
  const credential = fs.existsSync(privatePath) ? fs.readFileSync(privatePath, 'utf8').trim() : env.FAL_KEY || env.EXPO_PUBLIC_FAL_KEY;
  if (!credential) throw Error('Voice generation credentials missing.');
  fal.config({ credentials: credential });
  fs.mkdirSync(folder, { recursive: true });
  const entries = [];
  let index = 0;
  const pending = [...texts];
  async function worker() {
  while (pending.length) {
    const text = pending.shift();
    const id = crypto.createHash('sha256').update(JSON.stringify([voice.model, voice.voice, voice.stability, voice.similarity_boost, text])).digest('hex').slice(0, 32);
    const destination = path.join(folder, `${id}.mp3`);
    if (!fs.existsSync(destination)) {
      const result = await fal.subscribe(voice.model, { input: { text, voice: voice.voice, stability: voice.stability, similarity_boost: voice.similarity_boost, language_code: 'en', output_format: 'mp3_44100_128', apply_text_normalization: 'on', enable_safety_checker: true }, logs: false, timeout: 60000 });
      const url = new URL(result.data?.audio?.url || '');
      if (url.protocol !== 'https:' || !/(^|\.)fal\.media$/.test(url.hostname)) throw Error('Unexpected audio URL.');
      const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw Error('Audio download failed.');
      const bytes = Buffer.from(await response.arrayBuffer());
      if (!validMp3(bytes)) throw Error('Invalid audio file.');
      fs.writeFileSync(destination, bytes);
    }
    if (!validMp3(fs.readFileSync(destination))) throw Error('Invalid saved audio.');
    entries.push(`  ${JSON.stringify(text)}: require('../../assets/audio/body-scan/${id}.mp3'),`);
    console.log(`Scan recording ${++index}/${texts.size} ready.`);
  }
  }
  await Promise.all(Array.from({ length: 4 }, () => worker()));
  fs.writeFileSync(path.join(root, 'src/bodyScan/recordedCues.ts'), `import type { AVPlaybackSource } from 'expo-av';\n\nexport const recordedScanCues: Record<string, AVPlaybackSource> = {\n${entries.join('\n')}\n};\n`);
}
main().catch(() => { console.error('Scan audio generation failed; rerun to resume. No credentials printed.'); process.exitCode = 1; });
