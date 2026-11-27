#!/usr/bin/env node
/** Upload immutable voice recordings, then enable only a fully verified manifest. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { ROOT, folder, plan, validMp3 } = require('./lib/workoutCoachingPlan.cjs');
const { coachingAdmin } = require('./lib/workoutCoachingAdmin.cjs');

async function main() {
  const apply = process.argv.includes('--apply-migration');
  const upload = process.argv.includes('--upload');
  const admin = await coachingAdmin();
  if (apply) {
    const sql = fs.readFileSync(path.join(ROOT, 'supabase/migrations/202611270002_workout_coaching_audio.sql'), 'utf8');
    await admin.query(sql);
    console.log('Private workout-coaching storage configured in SpiceStrong.');
  }
  const { data: bucket, error: bucketError } = await admin.client.storage.getBucket('workout-coaching');
  if (bucketError || !bucket || bucket.public || !bucket.allowed_mime_types?.includes('audio/mpeg')) throw new Error('Private audio storage is not configured.');
  if (!upload) { console.log('SpiceStrong private audio storage access confirmed.'); return; }
  const expected = plan();
  const inventory = JSON.parse(fs.readFileSync(path.join(folder, 'inventory.json'), 'utf8'));
  if (inventory.revision !== expected.revision || inventory.entries.length !== expected.entries.length) throw new Error('Audio inventory is incomplete.');
  const byId = new Map(inventory.entries.map(item => [item.id, item]));
  for (const item of expected.entries) {
    const saved = byId.get(item.id), bytes = fs.readFileSync(item.local);
    if (!saved || saved.text !== item.text || saved.file !== item.file || !validMp3(bytes)
      || saved.bytes !== bytes.length || saved.sha256 !== crypto.createHash('sha256').update(bytes).digest('hex')) throw new Error('Audio inventory content mismatch.');
  }
  const storage = admin.client.storage.from('workout-coaching');
  const inspect = async () => {
    const rows = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await storage.list(expected.revision, { limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } });
      if (error) throw new Error('Could not inspect hosted audio.');
      rows.push(...data); if (data.length < 1000) return rows;
    }
  };
  const remote = await inspect();
  const known = new Map(remote.map(item => [item.name, Number(item.metadata?.size)]));
  let completed = 0, uploadCursor = 0, uploadStopped = false;
  const uploadOne = async item => {
    const saved = byId.get(item.id), filename = `${item.id}.mp3`;
    if (known.has(filename) && known.get(filename) !== saved.bytes) throw new Error('Existing immutable audio differs; refusing overwrite.');
    if (!known.has(filename)) {
      let lastStatus = 0, uploaded = false;
      for (let attempt = 0; attempt < 3; attempt++) {
        const { error } = await storage.upload(item.file, fs.readFileSync(item.local), {
          contentType: 'audio/mpeg', cacheControl: '31536000', upsert: false,
        });
        if (!error) { uploaded = true; break; }
        lastStatus = Number(error.statusCode ?? error.status);
        // A response can be lost after an upload commits. Confirm the exact
        // existing object before a retry; immutable media is never overwritten.
        const existing = await storage.download(item.file);
        if (existing.data && !existing.error) {
          const bytes = Buffer.from(await existing.data.arrayBuffer());
          if (bytes.length !== saved.bytes || crypto.createHash('sha256').update(bytes).digest('hex') !== saved.sha256) {
            throw new Error('Existing audio content differs; refusing overwrite.');
          }
          uploaded = true; break;
        }
        if (lastStatus >= 400 && lastStatus < 500 && ![408, 409, 429].includes(lastStatus)) break;
        if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
      }
      if (!uploaded) throw new Error(`Audio upload stopped${Number.isFinite(lastStatus) && lastStatus > 0 ? ` (HTTP ${lastStatus})` : ' (connection failure)'}. Existing files are retained for resume.`);
    }
    completed++;
    if (completed % 25 === 0 || completed === expected.entries.length) console.log(`Uploaded/present ${completed}/${expected.entries.length} recordings; content verification follows.`);
  };
  const uploadWorker = async () => {
    while (!uploadStopped && uploadCursor < expected.entries.length) {
      try { await uploadOne(expected.entries[uploadCursor++]); }
      catch (error) { uploadStopped = true; throw error; }
    }
  };
  const uploadResults = await Promise.allSettled([uploadWorker(), uploadWorker()]);
  const uploadFailure = uploadResults.find(result => result.status === 'rejected');
  if (uploadFailure) throw uploadFailure.reason;
  const final = new Map((await inspect()).map(item => [item.name, Number(item.metadata?.size)]));
  if (expected.entries.some(item => final.get(`${item.id}.mp3`) !== byId.get(item.id).bytes)) throw new Error('Hosted audio verification is incomplete.');

  // Text-derived filenames alone cannot prove which recording is hosted: a
  // regenerated clip may differ while retaining the same byte length. Verify
  // every remote payload against the reviewed inventory before publishing it.
  let verificationCursor = 0, verified = 0, verificationStopped = false;
  const verifyHosted = async () => {
    while (!verificationStopped && verificationCursor < expected.entries.length) {
      const item = expected.entries[verificationCursor++];
      const saved = byId.get(item.id);
      try {
        let data;
        for (let attempt = 0; attempt < 3; attempt++) {
          const result = await storage.download(item.file);
          if (!result.error && result.data) { data = result.data; break; }
          const status = Number(result.error?.statusCode ?? result.error?.status);
          if (status >= 400 && status < 500 && ![408, 429].includes(status)) break;
          if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
        }
        if (!data) throw new Error('Could not retrieve hosted audio for content verification.');
        const bytes = Buffer.from(await data.arrayBuffer());
        if (!validMp3(bytes) || bytes.length !== saved.bytes
          || crypto.createHash('sha256').update(bytes).digest('hex') !== saved.sha256) {
          throw new Error('Hosted audio content differs from the reviewed inventory; refusing to enable the app manifest.');
        }
        verified++;
        if (verified % 25 === 0 || verified === expected.entries.length) console.log(`Content verified ${verified}/${expected.entries.length} recordings.`);
      } catch {
        verificationStopped = true;
        throw new Error('Hosted audio content verification failed. Existing objects were not overwritten and the app manifest was not changed.');
      }
    }
  };
  const verificationResults = await Promise.allSettled([verifyHosted(), verifyHosted()]);
  const verificationFailure = verificationResults.find(result => result.status === 'rejected');
  if (verificationFailure) throw verificationFailure.reason;
  if (verified !== expected.entries.length) throw new Error('Hosted audio content verification is incomplete.');

  const manifest = { revision: expected.revision, bucket: 'workout-coaching', entries: inventory.entries };
  const manifestPath = path.join(ROOT, 'src/workouts/workoutCoachingManifest.json');
  const pendingManifest = `${manifestPath}.next`;
  fs.writeFileSync(pendingManifest, JSON.stringify(manifest, null, 2));
  fs.renameSync(pendingManifest, manifestPath);
  console.log(`Complete: all ${expected.entries.length} recordings are hosted and SHA-256 content verified. App manifest enabled; no MP3s are bundled.`);
}

main().catch(error => { console.error(error instanceof Error ? error.message : 'Audio upload stopped.'); process.exitCode = 1; });
