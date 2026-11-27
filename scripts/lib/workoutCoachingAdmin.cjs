const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createClient } = require('@supabase/supabase-js');
const dotenv = require('dotenv');
const ROOT = path.resolve(__dirname, '../..');

function adminToken(environment) {
  if (environment.SUPABASE_ACCESS_TOKEN) return environment.SUPABASE_ACCESS_TOKEN;
  if (process.platform !== 'win32') throw new Error('Existing Supabase management login is required.');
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
  catch { throw new Error('Existing Supabase management login could not be read.'); }
}

async function coachingAdmin() {
  const envPath = path.join(ROOT, '.env');
  const environment = { ...(fs.existsSync(envPath) ? dotenv.parse(fs.readFileSync(envPath)) : {}), ...process.env };
  const endpoint = new URL(environment.EXPO_PUBLIC_SUPABASE_URL || '');
  if (endpoint.protocol !== 'https:' || !/^[a-z0-9]+\.supabase\.co$/.test(endpoint.hostname)) throw new Error('Invalid linked Supabase project.');
  const reference = endpoint.hostname.split('.')[0];
  const linked = path.join(ROOT, 'supabase/.temp/project-ref');
  if (fs.existsSync(linked) && fs.readFileSync(linked, 'utf8').trim() !== reference) throw new Error('Linked project mismatch.');
  const token = adminToken(environment);
  const management = async (route, body) => {
    const response = await fetch(`https://api.supabase.com/v1${route}`, {
      method: body === undefined ? 'GET' : 'POST', signal: AbortSignal.timeout(60000),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`Supabase management request failed (HTTP ${response.status}).`);
    return response.json();
  };
  const projects = await management('/projects');
  if (projects.find(project => project.id === reference)?.name !== 'SpiceStrong') throw new Error('Project identity mismatch; no writes performed.');
  const keys = await management(`/projects/${reference}/api-keys`);
  const serviceKey = environment.SUPABASE_SERVICE_ROLE_KEY || keys.find(key => key.name === 'service_role')?.api_key;
  if (!serviceKey) throw new Error('Administrator storage access is unavailable.');
  const client = createClient(endpoint.origin, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init,
      signal: AbortSignal.any([init?.signal, AbortSignal.timeout(60000)].filter(Boolean)) }) },
  });
  return { client, query: query => management(`/projects/${reference}/database/query`, { query }) };
}

module.exports = { coachingAdmin };
