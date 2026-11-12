// Read-only checks. Never print tokens, private keys, or raw API responses.
const fs = require('node:fs');
const crypto = require('node:crypto');
require('dotenv').config({ path: 'fastlane/.env', quiet: true });
const env = process.env;
const app = require('../app.json').expo;
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
function jwt(header, payload, key, algorithm) {
  const message = `${encode(header)}.${encode(payload)}`;
  const signature = crypto.sign(algorithm, Buffer.from(message), {
    key, dsaEncoding: 'ieee-p1363',
  }).toString('base64url');
  return `${message}.${signature}`;
}
async function request(url, options = {}) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}
async function apple() {
  const now = Math.floor(Date.now() / 1000);
  const token = jwt({ alg: 'ES256', kid: env.ASC_KEY_ID, typ: 'JWT' }, {
    iss: env.ASC_ISSUER_ID, iat: now - 10, exp: now + 600, aud: 'appstoreconnect-v1',
  }, fs.readFileSync(env.ASC_KEY_FILE), 'sha256');
  const headers = { Authorization: `Bearer ${token}` };
  const apps = await request(`https://api.appstoreconnect.apple.com/v1/apps?filter[bundleId]=${app.ios.bundleIdentifier}`, { headers });
  if (apps.data.length !== 1) throw new Error('SpiceStrong app is not accessible');
  const selected = apps.data[0];
  const builds = await request(`https://api.appstoreconnect.apple.com/v1/builds?filter[app]=${selected.id}&limit=5&sort=-uploadedDate`, { headers });
  console.log(`Apple: SpiceStrong accessible; app ID ${selected.id}; ${builds.data.length} recent builds readable.`);
  if (process.argv.includes('--details')) {
    const versions = await request(`https://api.appstoreconnect.apple.com/v1/apps/${selected.id}/appStoreVersions?filter[platform]=IOS&limit=5`, { headers });
    console.log(JSON.stringify({ appleVersions: versions.data.map(v => ({ id: v.id, ...v.attributes })) }));
    console.log(JSON.stringify({ recentBuilds: builds.data.map(b => ({ id: b.id, version: b.attributes.version, processingState: b.attributes.processingState })) }));
  }
}
async function google() {
  const key = JSON.parse(fs.readFileSync(env.GOOGLE_PLAY_SERVICE_ACCOUNT, 'utf8'));
  const now = Math.floor(Date.now() / 1000);
  const assertion = jwt({ alg: 'RS256', typ: 'JWT' }, {
    iss: key.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher',
    aud: 'https://oauth2.googleapis.com/token', iat: now - 10, exp: now + 600,
  }, key.private_key, 'RSA-SHA256');
  const auth = await request('https://oauth2.googleapis.com/token', {
    method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  const releases = await request(`https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${app.android.package}/tracks/production/releases`, {
    headers: { Authorization: `Bearer ${auth.access_token}` },
  });
  console.log(`Google Play: SpiceStrong production track readable; ${(releases.releases || []).length} release summaries.`);
  if (process.argv.includes('--details')) console.log(JSON.stringify({ googleReleases: releases.releases }));
}
async function expo() {
  const result = await request('https://api.expo.dev/graphql', {
    method: 'POST', headers: { Authorization: `Bearer ${env.EXPO_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: 'query($id: String!) { app { byId(appId: $id) { id slug } } }', variables: { id: app.extra.eas.projectId } }),
  });
  if (result.errors || result.data?.app?.byId?.id !== app.extra.eas.projectId) throw new Error('Token cannot read the SpiceStrong project');
  console.log('Expo: token can access the SpiceStrong project.');
}
module.exports = { jwt, request };
if (require.main === module) (async () => {
  for (const [name, check] of [['Apple', apple], ['Google Play', google], ['Expo', expo]]) {
    try { await check(); } catch (error) { console.error(`${name}: verification failed (${error.message}).`); process.exitCode = 1; }
  }
  console.log('No builds, edits, uploads, or submissions were created. Read access does not prove production write permission or signing readiness.');
})();
