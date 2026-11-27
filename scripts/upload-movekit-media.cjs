#!/usr/bin/env node
/** Licensed MoveKit upload. No public bucket, client-side secret, overwrite, or deletion. */
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createClient } = require('@supabase/supabase-js');
const dotenv = require('dotenv');

const ROOT = path.resolve(__dirname, '..');
const BUCKET = 'movekit-videos';
const MIGRATION = '202611260001';
const MAX_FILE_BYTES = 32 * 1024 * 1024;
const flags = new Set(process.argv.slice(2));
const applyMigration = flags.has('--apply-migration');
const upload = flags.has('--upload');
const remoteCheck = flags.has('--preflight') || applyMigration || upload;
const fileEnv = fs.existsSync(path.join(ROOT, '.env')) ? dotenv.parse(fs.readFileSync(path.join(ROOT, '.env'))) : {};
const environment = { ...fileEnv, ...process.env };

function adminToken() {
  if (environment.SUPABASE_ACCESS_TOKEN) return environment.SUPABASE_ACCESS_TOKEN;
  if (process.platform !== 'win32') throw new Error('Supabase management login is required; no credentials were printed.');
  // Same credential target used by the repository's existing deployment helper.
  const python = String.raw`
import ctypes
import ctypes.wintypes as w
class Credential(ctypes.Structure):
    _fields_=[('Flags',w.DWORD),('Type',w.DWORD),('TargetName',w.LPWSTR),('Comment',w.LPWSTR),('LastWritten',w.FILETIME),('CredentialBlobSize',w.DWORD),('CredentialBlob',ctypes.POINTER(ctypes.c_ubyte)),('Persist',w.DWORD),('AttributeCount',w.DWORD),('Attributes',ctypes.c_void_p),('TargetAlias',w.LPWSTR),('UserName',w.LPWSTR)]
p=ctypes.POINTER(Credential)()
if not ctypes.windll.advapi32.CredReadW('Supabase CLI:supabase',1,0,ctypes.byref(p)):
    raise SystemExit(1)
raw=ctypes.string_at(p.contents.CredentialBlob,p.contents.CredentialBlobSize)
ctypes.windll.advapi32.CredFree(p)
print(raw.decode('utf-16-le') if b'\x00' in raw else raw.decode(),end='')
`;
  try { return execFileSync('python', ['-c', python], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }).trim(); }
  catch { throw new Error('Existing Supabase CLI login could not be read. No upload was attempted.'); }
}

async function management(token, endpoint, body) {
  const response = await fetch(`https://api.supabase.com/v1${endpoint}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`Supabase management request failed (HTTP ${response.status}).`);
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

function inventory() {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/workouts/moveKitCatalogData.json'), 'utf8'));
  if (!Array.isArray(catalog) || catalog.length !== 588 || new Set(catalog.map(row => row.slug)).size !== 588) {
    throw new Error('Expected exactly 588 distinct purchased MoveKit exercises.');
  }
  const folder = path.join(ROOT, 'assets', 'videos');
  let bytes = 0;
  const rows = catalog.map(row => {
    if (!/^[a-z0-9-]+$/.test(row.slug) || row.videoFile !== `${row.slug}.mp4`) throw new Error('Unexpected catalog media filename.');
    const file = path.resolve(folder, row.videoFile);
    if (path.dirname(file) !== path.resolve(folder)) throw new Error('Media path escaped the licensed video directory.');
    const info = fs.statSync(file);
    if (!info.isFile() || info.size < 512 || info.size > MAX_FILE_BYTES) throw new Error(`Invalid video size: ${row.videoFile}`);
    const descriptor = fs.openSync(file, 'r');
    try {
      const signature = Buffer.alloc(8); fs.readSync(descriptor, signature, 0, 8, 0);
      if (signature.toString('ascii', 4, 8) !== 'ftyp') throw new Error(`Invalid MP4 header: ${row.videoFile}`);
    } finally { fs.closeSync(descriptor); }
    bytes += info.size;
    return { file, name: row.videoFile, size: info.size };
  });
  return { rows, bytes };
}

async function listObjects(client) {
  const rows = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await client.storage.from(BUCKET).list('', { limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } });
    if (error) throw new Error('Could not inspect the private MoveKit bucket.');
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

async function main() {
  const { rows, bytes } = inventory();
  console.log(`Local licensed videos: ${rows.length}; ${(bytes / 1024 / 1024).toFixed(1)} MiB.`);
  if (!remoteCheck) { console.log('Inventory only. --preflight reads the target; --apply-migration configures private storage; --upload uploads missing files.'); return; }
  const endpoint = new URL(environment.EXPO_PUBLIC_SUPABASE_URL || '');
  if (endpoint.protocol !== 'https:' || !/^[a-z0-9]+\.supabase\.co$/.test(endpoint.hostname)) throw new Error('Invalid linked Supabase project endpoint.');
  const reference = endpoint.hostname.split('.')[0];
  const linkedPath = path.join(ROOT, 'supabase/.temp/project-ref');
  if (fs.existsSync(linkedPath) && fs.readFileSync(linkedPath, 'utf8').trim() !== reference) throw new Error('Linked project does not match the app endpoint.');
  const token = adminToken();
  const projects = await management(token, '/projects');
  const project = projects.find(item => item.id === reference);
  if (!project || project.name !== 'SpiceStrong') throw new Error('Project identity mismatch. No writes were performed.');
  console.log(`Confirmed target: ${project.name} (${reference}).`);
  if (applyMigration) {
    const source = fs.readFileSync(path.join(ROOT, `supabase/migrations/${MIGRATION}_movekit_media_storage.sql`), 'utf8');
    const sql = source.replace(/\bCOMMIT;\s*$/, '') + `\nINSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES ('${MIGRATION}','movekit_media_storage',ARRAY['${source.replace(/'/g, "''")}']) ON CONFLICT(version) DO UPDATE SET name=EXCLUDED.name,statements=EXCLUDED.statements;\nCOMMIT;`;
    await management(token, `/projects/${reference}/database/query`, { query: sql });
    console.log('Private MoveKit storage migration applied.');
  }
  const keys = await management(token, `/projects/${reference}/api-keys`);
  const serviceKey = environment.SUPABASE_SERVICE_ROLE_KEY || keys.find(item => item.name === 'service_role')?.api_key;
  if (!serviceKey) throw new Error('Administrator storage access is unavailable. No key values were printed.');
  const client = createClient(endpoint.origin, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: bucket, error: bucketError } = await client.storage.getBucket(BUCKET);
  if (bucketError || !bucket) throw new Error('The private MoveKit bucket is not configured. Apply the storage migration first.');
  if (bucket.public || (bucket.allowed_mime_types && !bucket.allowed_mime_types.includes('video/mp4'))) throw new Error('MoveKit bucket configuration is not private MP4 storage.');
  const existing = await listObjects(client);
  const expected = new Map(rows.map(row => [row.name, row]));
  for (const item of existing) {
    if (!expected.has(item.name)) throw new Error(`Unexpected object in dedicated MoveKit bucket: ${item.name}`);
    if (Number(item.metadata?.size) !== expected.get(item.name).size) throw new Error(`Existing video size differs: ${item.name}. Refusing to overwrite immutable media.`);
  }
  console.log(`Private bucket verified: ${existing.length} matching files already present.`);
  if (!upload) return;
  const known = new Set(existing.map(item => item.name));
  const pending = rows.filter(row => !known.has(row.name));
  let cursor = 0, completed = existing.length, stopped = false;
  const worker = async () => {
    while (!stopped && cursor < pending.length) {
      const row = pending[cursor++];
      const payload = fs.readFileSync(row.file);
      let lastError;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const { error } = await client.storage.from(BUCKET).upload(row.name, payload, {
          contentType: 'video/mp4', cacheControl: '31536000', upsert: false,
        });
        if (!error) { lastError = undefined; break; }
        lastError = error;
        // A response may be lost after the server commits. Check exact name/size before retrying.
        const { data } = await client.storage.from(BUCKET).list('', { search: row.name, limit: 10 });
        if (data?.some(item => item.name === row.name && Number(item.metadata?.size) === row.size)) { lastError = undefined; break; }
        if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
      }
      if (lastError) {
        stopped = true;
        const code = lastError.statusCode || lastError.status || 'unknown';
        const reason = String(lastError.message || 'storage error').replace(/https?:\/\/\S+/g, '[URL]').replace(/Bearer\s+\S+/gi, '[credential]').slice(0, 240);
        throw new Error(`Upload failed for ${row.name} (HTTP ${code}: ${reason}). Re-run safely to resume missing files.`);
      }
      completed += 1;
      if (completed % 10 === 0 || completed === rows.length) console.log(`Uploaded/verified ${completed}/${rows.length} videos.`);
    }
  };
  await Promise.all([worker(), worker()]);
  const final = await listObjects(client);
  if (final.length !== rows.length || final.some(item => !expected.has(item.name) || Number(item.metadata?.size) !== expected.get(item.name).size)) {
    throw new Error('Final remote inventory did not match all 588 local videos.');
  }
  console.log('Complete: all 588 licensed videos are in private MoveKit storage with matching byte sizes.');
}

main().catch(error => { console.error(error instanceof Error ? error.message : 'MoveKit provisioning stopped.'); process.exitCode = 1; });
