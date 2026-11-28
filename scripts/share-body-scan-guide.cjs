#!/usr/bin/env node
/** Share only the rendered instructional asset, never a user's scan photos. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { coachingAdmin } = require('./lib/workoutCoachingAdmin.cjs');

const ROOT = path.resolve(__dirname, '..');
const BUCKET = 'app-guides';
const MAX_BYTES = 20 * 1024 * 1024;
const DAYS = 7;

async function main() {
  const file = path.join(ROOT, 'output/body-scan-360-guide.mp4');
  const plan = JSON.parse(fs.readFileSync(path.join(ROOT, 'output/body-scan-guide-render/timeline.json'), 'utf8'));
  const bytes = fs.readFileSync(file);
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  if (bytes.length < 1024 || bytes.length > MAX_BYTES || bytes.toString('ascii', 4, 8) !== 'ftyp'
    || plan.outputSha256 !== sha256 || plan.outputBytes !== bytes.length
    || !(plan.outputSeconds >= 60 && plan.outputSeconds <= 90)) {
    throw Error('The fully rendered and verified tutorial is required.');
  }
  if (!process.argv.includes('--upload')) {
    console.log('Verified local tutorial. --upload stores this instructional clip privately and creates a seven-day preview link.');
    return;
  }
  // Reuses the existing authenticated helper, which verifies the linked project
  // is SpiceStrong and keeps all administrator credentials out of output.
  const { client } = await coachingAdmin();
  const inventory = await client.storage.listBuckets();
  if (inventory.error) throw Error('Could not check tutorial storage.');
  let bucket = inventory.data.find(item => item.name === BUCKET);
  if (!bucket) {
    const created = await client.storage.createBucket(BUCKET, {
      public: false, allowedMimeTypes: ['video/mp4'], fileSizeLimit: MAX_BYTES,
    });
    if (created.error) throw Error('Could not create private tutorial storage.');
    const verified = await client.storage.getBucket(BUCKET);
    if (verified.error) throw Error('Could not verify private tutorial storage.');
    bucket = verified.data;
  }
  if (bucket.public || !bucket.allowed_mime_types?.includes('video/mp4')) {
    throw Error('Tutorial storage must be private and accept MP4.');
  }
  const storage = client.storage.from(BUCKET);
  const name = `body-scan-360-guide-${sha256.slice(0, 16)}.mp4`;
  const existing = await storage.list('', { search: name, limit: 10 });
  if (existing.error) throw Error('Could not inspect the tutorial object.');
  if (!existing.data.some(item => item.name === name)) {
    const result = await storage.upload(name, bytes, {
      contentType: 'video/mp4', cacheControl: '604800', upsert: false,
    });
    if (result.error) throw Error('Tutorial upload failed; existing files were not replaced.');
  }
  const downloaded = await storage.download(name);
  if (downloaded.error || !downloaded.data) throw Error('Could not verify the uploaded tutorial.');
  const saved = Buffer.from(await downloaded.data.arrayBuffer());
  if (crypto.createHash('sha256').update(saved).digest('hex') !== sha256) {
    throw Error('Hosted tutorial did not match the local video.');
  }
  const signed = await storage.createSignedUrl(name, DAYS * 86400);
  if (signed.error || !signed.data?.signedUrl) throw Error('Could not create the preview link.');
  const response = await fetch(signed.data.signedUrl, {
    method: 'HEAD', signal: AbortSignal.timeout(30000),
  });
  if (!response.ok || !response.headers.get('content-type')?.includes('video/mp4')) {
    throw Error('Preview link did not return a playable MP4.');
  }
  const receipt = {
    url: signed.data.signedUrl, expiresAt: new Date(Date.now() + DAYS * 86400000).toISOString(),
    durationSeconds: plan.outputSeconds, bytes: bytes.length, sha256, bucket: BUCKET, object: name,
  };
  fs.writeFileSync(path.join(ROOT, '_internal/body-scan-guide-preview.json'), `${JSON.stringify(receipt, null, 2)}\n`);
  console.log(JSON.stringify({ previewReady: true, days: DAYS, seconds: plan.outputSeconds, bytes: bytes.length }));
}

main().catch(error => {
  // Only application-owned messages are displayed; never print SDK request data.
  console.error(error instanceof Error && /^(The |Verified |Could not |Tutorial |Hosted |Preview )/.test(error.message)
    ? error.message : 'Could not share the tutorial. No credentials were printed.');
  process.exitCode = 1;
});
