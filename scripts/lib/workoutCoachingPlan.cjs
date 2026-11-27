const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const ROOT = path.resolve(__dirname, '../..');
const revision = 'aria-balanced-v3';
const folder = path.join(ROOT, 'output', 'workout-coaching-library', revision);
const catalog = require('../../src/workouts/moveKitCatalogData.json');
const shared = require('../../src/workouts/coachingShared.json');
const voice = require('../../_internal/design-reference/workout-coach-sample-v3.json');

function plan() {
  const scripts = Object.assign({}, ...['A', 'B', 'C'].map(part =>
    JSON.parse(fs.readFileSync(path.join(ROOT, `src/workouts/coachingScripts${part}.json`), 'utf8'))));
  if (catalog.length !== 588 || Object.keys(scripts).length !== 588) throw new Error('All 588 reviewed scripts are required before generation.');
  const entries = new Map();
  const sentence = text => /[.!?]$/.test(text) ? text : `${text}.`;
  const spoken = text => sentence(text.replace(/\bDo not\b/g, "Don't").replace(/\bdo not\b/g, "don't"));
  const add = text => {
    text = text.replace(/\s+/g, ' ').trim();
    const id = crypto.createHash('sha256').update(JSON.stringify([revision, voice.model, voice.voice,
      voice.stability, voice.similarity_boost, text])).digest('hex').slice(0, 32);
    entries.set(text, { id, text, file: `${revision}/${id}.mp3`, local: path.join(folder, `${id}.mp3`) });
  };
  Object.values(shared).forEach(add);
  for (const row of catalog) {
    const script = scripts[row.slug];
    if (!script || !Array.isArray(script.cues) || script.cues.length < 1 || script.cues.length > 2
      || !script.instructions?.length || !script.instructions.every(anchor => row.instructions.includes(anchor))) {
      throw new Error(`Reviewed coaching does not match the source: ${row.slug}.`);
    }
    const cues = [...new Set(script.cues.map(spoken))];
    const cueWords = cues.join(' ').trim().split(/\s+/).length;
    if (cueWords > 42) throw new Error(`Coaching is too long: ${row.slug}.`);
    const stage = row.movementPattern.includes('Cardio') ? 'cardio'
      : row.movementPattern.includes('Stretch') ? 'cooldown' : row.movementPattern.includes('Mobility') ? 'warmup' : 'strength';
    const timed = stage !== 'strength' || row.slug !== 'side-plank-lateral-raise'
      && /\b(plank|hold|carry|isometric)\b|\bwall sit\b|\bdead hang\b/i.test(row.name);
    const reminder = stage === 'strength' ? timed ? shared.timedSetComplete : shared.repsComplete : shared.activityComplete;
    add(`${cues.join(' ')} ${reminder}`);
    if (stage === 'warmup' || stage === 'cooldown') {
      for (const side of [null, 'left', 'right']) {
        const label = side && !row.name.toLowerCase().includes(`${side} side`) ? `${row.name}, ${side} side` : row.name;
        add(`${label}. ${cues[0] || shared.guidedFallback}`);
        add(`Next, ${label}.`);
      }
    }
  }
  for (const section of ['Warm-up', 'Cool-down']) for (let seconds = 1; seconds <= 5; seconds++) {
    add(`${section} finishes in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}.`);
  }
  return { revision, bucket: 'workout-coaching', exerciseCount: 588, voice, entries: [...entries.values()] };
}

function validMp3(bytes) {
  return bytes.length >= 1024 && bytes.length <= 5 * 1024 * 1024
    && (bytes.toString('ascii', 0, 3) === 'ID3' || bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0);
}

module.exports = { ROOT, folder, plan, validMp3 };
