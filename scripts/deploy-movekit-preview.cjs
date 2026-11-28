#!/usr/bin/env node
/**
 * Bounded onboarding video deployment. No app build, public bucket, or db push.
 * Default: read-only preflight. --apply: only this migration/function/secrets,
 * followed by private activation probes. Any failed check keeps guests closed.
 * Do not print caught errors: SDK/CLI errors can contain credentials or URLs.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const dotenv = require('dotenv');
const { coachingAdmin } = require('./lib/workoutCoachingAdmin.cjs');

const ROOT = path.resolve(__dirname, '..');
const FUNCTION = 'movekit-preview-video';
const SUPABASE_CLI = 'supabase@3.4.0';
const BUCKET = 'movekit-videos';
const VERSION = '202611280001';
const MIGRATION_NAME = 'movekit_preview_budget';
const PROBE_HEADER = 'x-spicestrong-preview-probe';
const flags = process.argv.slice(2);
const report = {
  preflightPassed: false, migrationRegistered: false, privateStorageVerified: false,
  permissionsVerified: false, quotaRollbackVerified: false, functionDeployed: false,
  closedGateVerified: false, standardGatewayVerified: false, legacyHostReachable: false,
  legacyGatewayVerified: false, standardMp4Verified: false, legacyMp4Verified: false,
  anonymousSigningBlocked: false, negativeRequestsVerified: false,
  guestPlaybackEnabled: false, failureDisabled: false, temporarySecretsRemoved: false,
};
// Only fixed stage labels, bounded indices/statuses, and booleans may be emitted.
// Never attach provider bodies, tokens, URLs, addresses, or identity hashes here.
const probeDiagnostic = {};
let phase = 'argument validation';
let admin;
let endpoint;
let reference;
let environment;
let npxFile;
let temporaryDirectory;
let temporaryFile;
let activationTouched = false;
let probeSlug;

function requireCheck(condition) { if (!condition) throw new Error('Deployment check failed.'); }
function resetProbe(legacy, index) {
  Object.assign(probeDiagnostic, {
    active: true, legacyHost: legacy, variantIndex: index, stage: 'not-started',
    signingHttpStatus: 0, rangeHttpStatus: 0, responseReceived: false,
    responseJsonParsed: false, responseContractVerified: false, urlShapeVerified: false,
    tokenFormatVerified: false, tokenHasIntegerIssuedAt: false, tokenHasIntegerExpiresAt: false,
    tokenLifetimeVerified: false, tokenIssuedRecently: false, identityDeltaVerified: false,
    identityNotInjected: false, identityStable: false, rangeResponseVerified: false,
    rangeLengthVerified: false, mp4HeaderVerified: false, forgedRequestRejected: false,
    rejectionBodyDiscarded: false, rejectionBudgetUnchanged: false,
  });
}
function probeStage(diagnostic, stage) {
  if (!diagnostic) return;
  diagnostic.stage = stage;
  phase = `${diagnostic.legacyHost ? 'legacy' : 'standard'} probe ${diagnostic.variantIndex}: ${stage}`;
}
function sqlText(value) { return `'${value.replace(/'/g, "''")}'`; }
function rows(value) { requireCheck(Array.isArray(value)); return value; }
function hmac(ip, secret) {
  return crypto.createHmac('sha256', secret).update(`movekit-preview:${ip}`).digest('hex');
}
function canonicalIp(ip) {
  return ip.includes(':') ? new URL(`http://[${ip}]/`).hostname.slice(1, -1) : ip;
}

function inventory() {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/workouts/moveKitCatalogData.json'), 'utf8'));
  const manifest = fs.readFileSync(path.join(ROOT, 'services/moveKitVideoManifest.ts'), 'utf8');
  const server = fs.readFileSync(path.join(ROOT, 'supabase/functions/_shared/moveKitPreviewManifest.ts'), 'utf8');
  const bytes = new Map([...manifest.matchAll(/^\s+"([a-z0-9-]+)":\s*(\d+),?\s*$/gm)]
    .map(match => [match[1], Number(match[2])]));
  const slugs = new Set([...server.matchAll(/^\s+"([a-z0-9-]+)",?\s*$/gm)].map(match => match[1]));
  requireCheck(Array.isArray(catalog) && catalog.length === 588 && bytes.size === 588 && slugs.size === 588);
  requireCheck(new Set(catalog.map(row => row.slug)).size === 588);
  for (const row of catalog) {
    requireCheck(typeof row.slug === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row.slug)
      && row.videoFile === `${row.slug}.mp4` && slugs.has(row.slug) && bytes.get(row.slug) > 512);
  }
  // The smallest known original is sufficient for a 64-byte playback probe.
  const slug = [...bytes].sort((left, right) => left[1] - right[1])[0][0];
  return { catalog, bytes, slug };
}

async function privateInventory(local) {
  const bucket = await admin.client.storage.getBucket(BUCKET);
  requireCheck(!bucket.error && bucket.data?.public === false);
  const listed = [];
  for (let offset = 0; offset < 2000; offset += 1000) {
    const result = await admin.client.storage.from(BUCKET).list('', {
      limit: 1000, offset, sortBy: { column: 'name', order: 'asc' },
    });
    requireCheck(!result.error && Array.isArray(result.data));
    listed.push(...result.data);
    if (result.data.length < 1000) break;
  }
  requireCheck(listed.length === 588);
  const remote = new Map(listed.map(file => [file.name, file]));
  for (const row of local.catalog) {
    const file = remote.get(row.videoFile);
    requireCheck(file && file.id && Number(file.metadata?.size) === local.bytes.get(row.slug));
  }
  report.privateStorageVerified = true;
}

async function migrationState() {
  const result = rows(await admin.query(`SELECT
    to_regclass('public.movekit_preview_budgets')::text AS budget_table,
    to_regprocedure('public.consume_movekit_preview_budget(text)')::text AS budget_rpc,
    (SELECT name FROM supabase_migrations.schema_migrations WHERE version = '${VERSION}') AS migration_name,
    (SELECT statements FROM supabase_migrations.schema_migrations WHERE version = '${VERSION}') AS migration_statements;`));
  requireCheck(result.length === 1);
  const state = result[0];
  const source = fs.readFileSync(path.join(ROOT, `supabase/migrations/${VERSION}_${MIGRATION_NAME}.sql`), 'utf8');
  const present = state.migration_name === MIGRATION_NAME && !!state.budget_table && !!state.budget_rpc
    && Array.isArray(state.migration_statements) && state.migration_statements.length === 1
    && state.migration_statements[0] === source;
  const absent = state.migration_name == null && !state.budget_table && !state.budget_rpc;
  requireCheck(present || absent);
  return present;
}

async function applyMigration() {
  if (await migrationState()) { report.migrationRegistered = true; return; }
  const source = fs.readFileSync(path.join(ROOT, `supabase/migrations/${VERSION}_${MIGRATION_NAME}.sql`), 'utf8');
  requireCheck(/^BEGIN;\s/.test(source) && /\bCOMMIT;\s*$/.test(source));
  // Register exactly the reviewed migration in its own transaction. No pending
  // unrelated migrations are selected and existing migration records are not overwritten.
  const transaction = source.replace(/^BEGIN;/, `BEGIN;
    SELECT pg_advisory_xact_lock(hashtext('spicestrong:movekit-preview:${VERSION}'));`)
    .replace(/\bCOMMIT;\s*$/, `INSERT INTO supabase_migrations.schema_migrations(version, name, statements)
      VALUES ('${VERSION}', '${MIGRATION_NAME}', ARRAY[${sqlText(source)}]);\nCOMMIT;`);
  await admin.query(transaction);
  requireCheck(await migrationState());
  report.migrationRegistered = true;
}

async function verifyPermissions() {
  const result = rows(await admin.query(`SELECT
    (SELECT relrowsecurity FROM pg_class WHERE oid='public.movekit_preview_budgets'::regclass) AS budget_rls,
    (SELECT relrowsecurity FROM pg_class WHERE oid='storage.objects'::regclass) AS storage_rls,
    has_table_privilege('anon','public.movekit_preview_budgets','SELECT,INSERT,UPDATE,DELETE') AS anon_table,
    has_table_privilege('authenticated','public.movekit_preview_budgets','SELECT,INSERT,UPDATE,DELETE') AS auth_table,
    has_function_privilege('anon','public.consume_movekit_preview_budget(text)','EXECUTE') AS anon_rpc,
    has_function_privilege('authenticated','public.consume_movekit_preview_budget(text)','EXECUTE') AS auth_rpc,
    has_function_privilege('service_role','public.consume_movekit_preview_budget(text)','EXECUTE') AS service_rpc,
    (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc
      WHERE oid='public.consume_movekit_preview_budget(text)'::regprocedure) AS fixed_definer;`));
  requireCheck(result.length === 1);
  const check = result[0];
  requireCheck(check.budget_rls === true && check.storage_rls === true && check.service_rpc === true
    && check.fixed_definer === true && check.anon_table === false && check.auth_table === false
    && check.anon_rpc === false && check.auth_rpc === false);
  report.permissionsVerified = true;
}

async function verifyQuotaRollback() {
  // All data changes, including temporary removal of this hour's probe rows,
  // roll back together. The table lock prevents interference with admissions.
  // There is deliberately no COMMIT anywhere in this diagnostic transaction.
  await admin.query(`BEGIN;
    SET LOCAL statement_timeout='15s';
    LOCK TABLE public.movekit_preview_budgets IN EXCLUSIVE MODE;
    DELETE FROM public.movekit_preview_budgets
      WHERE bucket=date_trunc('hour',transaction_timestamp());
    DO $probe$
    DECLARE counter integer; clock_bucket timestamptz:=date_trunc('hour',transaction_timestamp());
      key_a text:=repeat('a',64); key_b text:=repeat('b',64); key_c text:=repeat('c',64);
    BEGIN
      FOR counter IN 1..60 LOOP
        IF public.consume_movekit_preview_budget(key_a) IS DISTINCT FROM true THEN RAISE EXCEPTION 'quota probe'; END IF;
      END LOOP;
      IF public.consume_movekit_preview_budget(key_a) IS DISTINCT FROM false THEN RAISE EXCEPTION 'quota probe'; END IF;
      IF (SELECT hits FROM public.movekit_preview_budgets WHERE budget_key='global' AND bucket=clock_bucket) IS DISTINCT FROM 60
        THEN RAISE EXCEPTION 'quota probe'; END IF;
      IF public.consume_movekit_preview_budget(key_b) IS DISTINCT FROM true THEN RAISE EXCEPTION 'quota probe'; END IF;
      UPDATE public.movekit_preview_budgets SET hits=599 WHERE budget_key='global' AND bucket=clock_bucket;
      IF public.consume_movekit_preview_budget(key_b) IS DISTINCT FROM true THEN RAISE EXCEPTION 'quota probe'; END IF;
      IF public.consume_movekit_preview_budget(key_c) IS DISTINCT FROM false THEN RAISE EXCEPTION 'quota probe'; END IF;
      IF EXISTS(SELECT 1 FROM public.movekit_preview_budgets WHERE budget_key='ip:'||key_c AND bucket=clock_bucket)
        THEN RAISE EXCEPTION 'quota probe'; END IF;
      IF (SELECT hits FROM public.movekit_preview_budgets WHERE budget_key='global' AND bucket=clock_bucket) IS DISTINCT FROM 600
        THEN RAISE EXCEPTION 'quota probe'; END IF;
      IF (SELECT hits FROM public.movekit_preview_budgets WHERE budget_key='ip:'||key_a AND bucket=clock_bucket) IS DISTINCT FROM 60
        THEN RAISE EXCEPTION 'quota probe'; END IF;
    END $probe$;
    ROLLBACK;`);
  report.quotaRollbackVerified = true;
}

function findNpx() {
  const candidates = [path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npx-cli.js')];
  if (process.env.npm_execpath) candidates.push(path.join(path.dirname(process.env.npm_execpath), 'npx-cli.js'));
  if (process.platform === 'win32') {
    try {
      const locations = execFileSync('where.exe', ['npx.cmd'], {
        encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, timeout: 10000,
      }).trim().split(/\r?\n/);
      for (const location of locations) candidates.push(path.join(path.dirname(location), 'node_modules/npm/bin/npx-cli.js'));
    } catch { /* The known Node installation path is still checked below. */ }
  }
  npxFile = candidates.find(candidate => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
  requireCheck(npxFile);
}

function cli(args) {
  // Run npx's JS entry with Node instead of string-built cmd.exe/.cmd commands.
  // The preflight verifies the linked project's ref, host, and management identity.
  // CLI 3.4 uses that link; --remote would require an experimental stack.
  // The only nonconstant CLI argument is our own temporary file path.
  const childEnvironment = { ...process.env };
  if (environment.SUPABASE_ACCESS_TOKEN) childEnvironment.SUPABASE_ACCESS_TOKEN = environment.SUPABASE_ACCESS_TOKEN;
  execFileSync(process.execPath, [npxFile, '--yes', SUPABASE_CLI, ...args], {
    cwd: ROOT, env: childEnvironment, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true, timeout: 300000, maxBuffer: 4 * 1024 * 1024,
  });
}

function writeSecrets(values) {
  if (!temporaryDirectory) {
    temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'spicestrong-movekit-preview-'));
    temporaryFile = path.join(temporaryDirectory, 'preview.env');
    fs.writeFileSync(temporaryFile, '', { flag: 'wx', mode: 0o600 });
  }
  requireCheck(Object.entries(values).every(([key, value]) => /^MOVEKIT_PREVIEW_[A-Z_]+$/.test(key)
    && typeof value === 'string' && /^[a-z0-9-]*$/.test(value)));
  fs.writeFileSync(temporaryFile, `${Object.entries(values).map(([key, value]) => `${key}=${value}`).join('\n')}\n`, { mode: 0o600 });
  fs.chmodSync(temporaryFile, 0o600);
  cli(['secrets', 'set', '--env-file', temporaryFile, '--yes']);
}

function cleanupSecrets() {
  if (!temporaryDirectory) { report.temporarySecretsRemoved = true; return; }
  const directory = path.resolve(temporaryDirectory);
  const tempRoot = path.resolve(os.tmpdir());
  requireCheck(path.dirname(directory) === tempRoot && path.basename(directory).startsWith('spicestrong-movekit-preview-')
    && path.dirname(path.resolve(temporaryFile)) === directory);
  if (fs.existsSync(temporaryFile)) fs.unlinkSync(temporaryFile);
  // Nonrecursive and owned-only: unexpected files are not removed.
  fs.rmdirSync(directory);
  temporaryDirectory = temporaryFile = undefined;
  report.temporarySecretsRemoved = true;
}

async function disablePreview() {
  writeSecrets({ MOVEKIT_PREVIEW_ENABLED: 'false', MOVEKIT_PREVIEW_PROBE_SECRET: '' });
  const closed = await request(`${endpoint.origin}/functions/v1/${FUNCTION}`, JSON.stringify({ slug: probeSlug }), null);
  requireCheck([404, 503].includes(closed.status) && !closed.body?.url);
  report.failureDisabled = true;
}

async function jsonResponse(response) {
  requireCheck(response.body);
  const reader = response.body.getReader();
  const parts = [];
  let length = 0;
  try {
    for (;;) {
      const item = await reader.read();
      if (item.done) break;
      length += item.value.byteLength;
      requireCheck(length <= 16384);
      parts.push(Buffer.from(item.value));
    }
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
}

async function request(url, body, probeSecret, extraHeaders = {}, method = 'POST', contentType = 'application/json', diagnostic, allowForgedRejection = false) {
  const headers = { apikey: environment.EXPO_PUBLIC_SUPABASE_ANON_KEY, 'Content-Type': contentType, ...extraHeaders };
  if (probeSecret) headers[PROBE_HEADER] = probeSecret;
  const response = await fetch(url, {
    method, headers, body: method === 'GET' || method === 'HEAD' ? undefined : body,
    signal: AbortSignal.timeout(20000), redirect: 'error',
  });
  if (diagnostic) {
    diagnostic.signingHttpStatus = response.status;
    diagnostic.responseReceived = true;
    probeStage(diagnostic, 'response JSON parsing');
  }
  const rejected = allowForgedRejection && [400, 403, 503].includes(response.status);
  // A gateway can reject the forged header before the function runs. Its HTML
  // error page is not useful and must never appear in deployment output.
  if (rejected && !response.headers.get('Content-Type')?.toLowerCase().includes('application/json')) {
    await response.body?.cancel().catch(() => {});
    if (diagnostic) diagnostic.rejectionBodyDiscarded = true;
    return { status: response.status, body: null, rejected: true };
  }
  const parsed = await jsonResponse(response);
  if (diagnostic) diagnostic.responseJsonParsed = true;
  if (rejected) {
    probeStage(diagnostic, 'rejected response has no playback URL');
    requireCheck(parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      && !parsed.url && !parsed.signedURL && !parsed.signedUrl && !parsed.token
      && !/https?:\/\/|\/object\/sign\/|token=/i.test(JSON.stringify(parsed)));
  }
  return { status: response.status, body: parsed, rejected };
}

function previewUrl(body, slug, diagnostic) {
  probeStage(diagnostic, 'signed response contract validation');
  requireCheck(body && typeof body === 'object' && !Array.isArray(body)
    && Object.keys(body).sort().join(',') === 'expiresIn,url' && body.expiresIn === 300 && typeof body.url === 'string');
  if (diagnostic) diagnostic.responseContractVerified = true;
  probeStage(diagnostic, 'signed storage URL validation');
  const url = new URL(body.url);
  requireCheck(url.protocol === 'https:' && url.origin === endpoint.origin
    && url.pathname === `/storage/v1/object/sign/${BUCKET}/${slug}.mp4`
    && !url.username && !url.password && !url.hash && url.searchParams.getAll('token').length === 1
    && !!url.searchParams.get('token') && [...url.searchParams.keys()].every(key => key === 'token'));
  if (diagnostic) diagnostic.urlShapeVerified = true;
  probeStage(diagnostic, 'signed token format validation');
  const token = url.searchParams.get('token');
  requireCheck(token.split('.').length === 3);
  const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
  requireCheck(claims && typeof claims === 'object' && !Array.isArray(claims));
  if (diagnostic) {
    diagnostic.tokenFormatVerified = true;
    diagnostic.tokenHasIntegerIssuedAt = Number.isSafeInteger(claims.iat);
    diagnostic.tokenHasIntegerExpiresAt = Number.isSafeInteger(claims.exp);
  }
  probeStage(diagnostic, 'signed token lifetime validation');
  requireCheck(Number.isSafeInteger(claims.iat) && Number.isSafeInteger(claims.exp) && claims.exp - claims.iat === 300);
  if (diagnostic) diagnostic.tokenLifetimeVerified = true;
  probeStage(diagnostic, 'signed token issue-time validation');
  requireCheck(Math.abs(Date.now() / 1000 - claims.iat) < 120);
  if (diagnostic) diagnostic.tokenIssuedRecently = true;
  return url.href;
}

async function verifyRange(url, diagnostic) {
  probeStage(diagnostic, 'MP4 range request');
  const response = await fetch(url, {
    headers: { Range: 'bytes=0-63' }, redirect: 'error', signal: AbortSignal.timeout(20000),
  });
  if (diagnostic) diagnostic.rangeHttpStatus = response.status;
  probeStage(diagnostic, 'MP4 range response validation');
  if (response.status !== 206 || !/^bytes 0-63\/\d+$/.test(response.headers.get('Content-Range') || '') || !response.body) {
    await response.body?.cancel().catch(() => {});
    requireCheck(false);
  }
  if (diagnostic) diagnostic.rangeResponseVerified = true;
  probeStage(diagnostic, 'MP4 range byte-count validation');
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    for (;;) {
      const item = await reader.read();
      if (item.done) break;
      bytes += item.value.byteLength;
      requireCheck(bytes <= 64);
      chunks.push(Buffer.from(item.value));
    }
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
  requireCheck(bytes === 64);
  if (diagnostic) diagnostic.rangeLengthVerified = true;
  probeStage(diagnostic, 'MP4 file signature validation');
  requireCheck(Buffer.concat(chunks).toString('ascii', 4, 8) === 'ftyp');
  if (diagnostic) diagnostic.mp4HeaderVerified = true;
}

async function budgetSnapshot() {
  const result = rows(await admin.query(`SELECT budget_key,bucket::text,hits FROM public.movekit_preview_budgets
    WHERE bucket>=date_trunc('hour',transaction_timestamp())-interval '1 hour';`));
  return new Map(result.map(row => [`${row.bucket}|${row.budget_key}`, Number(row.hits)]));
}

function admissionIdentity(before, after) {
  const changes = [...after].map(([key, count]) => [key, count - (before.get(key) || 0)]).filter(([, difference]) => difference > 0);
  const identities = changes.filter(([key]) => key.includes('|ip:'));
  const globals = changes.filter(([key]) => key.endsWith('|global'));
  requireCheck(identities.length === 1 && identities[0][1] === 1 && globals.length === 1 && globals[0][1] === 1
    && changes.length === 2);
  const hash = identities[0][0].split('|ip:')[1];
  requireCheck(/^[a-f0-9]{64}$/.test(hash));
  return hash;
}

async function verifyHost(url, slug, probeSecret, rateSecret, legacy, verifiedIdentity) {
  const fakeA = '203.0.113.9';
  const fakeB = '198.51.100.7';
  const fakeV6 = '2001:db8::5';
  const forbidden = new Set([fakeA, fakeB, fakeV6, '2a06:98c0:3600::103']
    .map(ip => hmac(canonicalIp(ip), rateSecret)));
  const variants = [
    {},
    { 'cf-connecting-ip': fakeA },
    { 'cf-connecting-ip': fakeB },
    { 'cf-connecting-ip': fakeV6 },
    { 'cf-connecting-ip': '' },
    { 'cf-connecting-ip': 'not-an-ip' },
    { 'cf-connecting-ip': `${fakeA}, ${fakeB}` },
    { 'x-real-ip': fakeA, 'x-forwarded-for': `${fakeB}, ${fakeA}`, 'x-spicestrong-client-ip': fakeV6 },
  ];
  let identity = verifiedIdentity;
  let baseline;
  resetProbe(legacy, -1);
  probeStage(probeDiagnostic, 'initial identity snapshot read');
  let before = await budgetSnapshot();
  for (let index = 0; index < variants.length; index++) {
    resetProbe(legacy, index);
    probeStage(probeDiagnostic, 'signing request');
    let result;
    try {
      result = await request(url, JSON.stringify({ slug }), probeSecret, variants[index],
        'POST', 'application/json', probeDiagnostic, index > 0);
    }
    catch (error) {
      // Only a DNS-unavailable legacy alias may be omitted. HTTP errors and
      // reachable aliases with missing/untrusted identity must fail closed.
      const code = error?.cause?.code;
      if (legacy && index === 0 && ['ENOTFOUND', 'EAI_AGAIN'].includes(code)) return { reachable: false, identity };
      throw error;
    }
    if (legacy && index === 0 && [404, 410].includes(result.status)) return { reachable: false, identity };
    if (index > 0 && result.rejected) {
      probeDiagnostic.forgedRequestRejected = true;
      probeStage(probeDiagnostic, 'rejected request budget snapshot read');
      const afterRejection = await budgetSnapshot();
      probeStage(probeDiagnostic, 'rejected request has no budget admission');
      requireCheck(before.size === afterRejection.size
        && [...before].every(([key, hits]) => afterRejection.get(key) === hits));
      probeDiagnostic.rejectionBudgetUnchanged = true;
      before = afterRejection;
      continue;
    }
    probeStage(probeDiagnostic, 'signing HTTP status validation');
    requireCheck(result.status === 200);
    const signedUrl = previewUrl(result.body, slug, probeDiagnostic);
    if (index === 0) baseline = signedUrl;
    probeStage(probeDiagnostic, 'identity snapshot read');
    const after = await budgetSnapshot();
    probeStage(probeDiagnostic, 'identity budget delta validation');
    const observed = admissionIdentity(before, after);
    probeDiagnostic.identityDeltaVerified = true;
    probeStage(probeDiagnostic, 'injected identity rejection');
    requireCheck(!forbidden.has(observed));
    probeDiagnostic.identityNotInjected = true;
    probeStage(probeDiagnostic, 'stable identity validation');
    requireCheck(!identity || observed === identity);
    probeDiagnostic.identityStable = true;
    identity = observed;
    before = after;
  }
  await verifyRange(baseline, probeDiagnostic);
  probeStage(probeDiagnostic, 'host probes passed');
  return { reachable: true, identity };
}

async function verifyAnonymousStorage(slug) {
  const headers = { apikey: environment.EXPO_PUBLIC_SUPABASE_ANON_KEY,
    Authorization: `Bearer ${environment.EXPO_PUBLIC_SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' };
  const response = await fetch(`${endpoint.origin}/storage/v1/object/sign/${BUCKET}/${slug}.mp4`, {
    method: 'POST', headers, body: JSON.stringify({ expiresIn: 300 }), redirect: 'error', signal: AbortSignal.timeout(20000),
  });
  const body = await jsonResponse(response);
  requireCheck([400, 401, 403, 404].includes(response.status) && body
    && !body.signedURL && !body.signedUrl && !body.url);
  const publicObject = await fetch(`${endpoint.origin}/storage/v1/object/public/${BUCKET}/${slug}.mp4`, {
    method: 'HEAD', redirect: 'error', signal: AbortSignal.timeout(20000),
  });
  await publicObject.body?.cancel().catch(() => {});
  requireCheck([400, 401, 403, 404].includes(publicObject.status));
  report.anonymousSigningBlocked = true;
}

async function negativeRequests(url, slug, probeSecret = null) {
  const cases = [
    ['{}', 'POST', 'application/json', 400],
    ['{"slug":"not-a-catalog-exercise"}', 'POST', 'application/json', 400],
    ['{"slug":"../goblet-squat.mp4"}', 'POST', 'application/json', 400],
    [JSON.stringify({ slug, expiresIn: 600 }), 'POST', 'application/json', 400],
    ['{', 'POST', 'application/json', 400],
    ['[]', 'POST', 'application/json', 400],
    [JSON.stringify({ slug: 'x'.repeat(600) }), 'POST', 'application/json', 413],
    [JSON.stringify({ slug }), 'POST', 'text/plain', 415],
    [undefined, 'GET', 'application/json', 405],
  ];
  for (const [body, method, contentType, status] of cases) {
    const result = await request(url, body, probeSecret, {}, method, contentType);
    requireCheck(result.status === status && result.body && typeof result.body.error === 'string'
      && !result.body.url && !result.body.signedURL);
  }
}

async function main() {
  requireCheck(flags.every(flag => flag === '--apply') && flags.length <= 1);
  const apply = flags.includes('--apply');
  phase = 'local catalog and project validation';
  const envFile = path.join(ROOT, '.env');
  environment = { ...(fs.existsSync(envFile) ? dotenv.parse(fs.readFileSync(envFile)) : {}), ...process.env };
  endpoint = new URL(environment.EXPO_PUBLIC_SUPABASE_URL || '');
  requireCheck(endpoint.protocol === 'https:' && /^[a-z0-9]+\.supabase\.co$/.test(endpoint.hostname)
    && !endpoint.username && !endpoint.password && endpoint.pathname === '/' && !endpoint.search && !endpoint.hash
    && typeof environment.EXPO_PUBLIC_SUPABASE_ANON_KEY === 'string' && environment.EXPO_PUBLIC_SUPABASE_ANON_KEY.length > 20);
  reference = endpoint.hostname.split('.')[0];
  const linked = path.join(ROOT, 'supabase/.temp/project-ref');
  requireCheck(fs.existsSync(linked) && fs.readFileSync(linked, 'utf8').trim() === reference);
  const local = inventory();
  probeSlug = local.slug;
  phase = 'read-only remote preflight';
  // This shared helper verifies the management account's project is SpiceStrong.
  admin = await coachingAdmin();
  await privateInventory(local);
  report.migrationRegistered = await migrationState();
  if (report.migrationRegistered) await verifyPermissions();
  report.preflightPassed = true;
  if (!apply) {
    console.log('Read-only preflight passed. No cloud changes were made. Use --apply only for the approved deployment.');
    return;
  }
  findNpx();
  phase = 'single preview migration';
  await applyMigration();
  await verifyPermissions();
  phase = 'disabled server configuration';
  const rateSecret = crypto.randomBytes(32).toString('hex');
  const probeSecret = crypto.randomBytes(32).toString('hex');
  activationTouched = true;
  writeSecrets({ MOVEKIT_PREVIEW_ENABLED: 'false', MOVEKIT_PREVIEW_RATE_SECRET: rateSecret,
    MOVEKIT_PREVIEW_PROBE_SECRET: probeSecret, MOVEKIT_PREVIEW_TRUSTED_IP_HEADER: 'cf-connecting-ip' });
  phase = 'single edge function deployment';
  cli(['functions', 'deploy', FUNCTION, '--use-api', '--no-verify-jwt', '--yes']);
  report.functionDeployed = true;
  const standard = `${endpoint.origin}/functions/v1/${FUNCTION}`;
  const legacy = `https://${reference}.functions.supabase.co/${FUNCTION}`;
  phase = 'closed guest activation gate';
  const closed = await request(standard, JSON.stringify({ slug: local.slug }), null);
  requireCheck(closed.status === 503 && typeof closed.body?.error === 'string' && !closed.body?.url);
  report.closedGateVerified = true;
  phase = 'private storage access';
  await verifyAnonymousStorage(local.slug);
  phase = 'quota enforcement with rollback';
  await verifyQuotaRollback();
  phase = 'standard gateway identity and partial playback';
  const standardResult = await verifyHost(standard, local.slug, probeSecret, rateSecret, false);
  report.standardGatewayVerified = report.standardMp4Verified = true;
  phase = 'legacy gateway identity and partial playback';
  const legacyResult = await verifyHost(legacy, local.slug, probeSecret, rateSecret, true, standardResult.identity);
  report.legacyHostReachable = legacyResult.reachable;
  report.legacyGatewayVerified = report.legacyMp4Verified = legacyResult.reachable;
  phase = 'gated negative request validation';
  await negativeRequests(standard, local.slug, probeSecret);
  if (legacyResult.reachable) await negativeRequests(legacy, local.slug, probeSecret);
  phase = 'guest activation and probe-secret removal';
  writeSecrets({ MOVEKIT_PREVIEW_ENABLED: 'true', MOVEKIT_PREVIEW_PROBE_SECRET: '' });
  phase = 'anonymous playback after activation';
  const opened = await request(standard, JSON.stringify({ slug: local.slug }), null);
  requireCheck(opened.status === 200);
  previewUrl(opened.body, local.slug);
  phase = 'negative request validation';
  await negativeRequests(standard, local.slug);
  if (legacyResult.reachable) await negativeRequests(legacy, local.slug);
  report.negativeRequestsVerified = true;
  phase = 'final private bucket verification';
  const bucket = await admin.client.storage.getBucket(BUCKET);
  requireCheck(!bucket.error && bucket.data?.public === false);
  phase = 'temporary secret-file cleanup';
  cleanupSecrets();
  report.guestPlaybackEnabled = true;
  console.log('Guest video deployment and backend playback checks passed. Phone playback still needs device verification.');
}

main().catch(async () => {
  // A failed deployment/probe must not leave the anonymous endpoint enabled.
  if (activationTouched) {
    try {
      await disablePreview();
    } catch { /* Report failure without printing CLI output or secret payloads. */ }
  }
  report.guestPlaybackEnabled = false;
  console.error(`Stopped during ${phase}. No error payloads or secrets were printed.`);
  if (activationTouched && !report.failureDisabled) console.error('Could not confirm the disabled setting; operator action is required.');
  process.exitCode = 1;
}).finally(async () => {
  try { cleanupSecrets(); }
  catch {
    if (activationTouched) {
      try { await disablePreview(); } catch { /* Keep errors and CLI output private. */ }
    }
    report.guestPlaybackEnabled = false;
    console.error('Owned temporary secret-file cleanup needs operator attention.');
    process.exitCode = 1;
  }
  // Boolean-only report intentionally excludes addresses, hashes, tokens, URLs,
  // credentials, CLI stdout/stderr, and provider response bodies.
  console.log(JSON.stringify(report));
  if (probeDiagnostic.active) console.log(JSON.stringify({ probeDiagnostics: probeDiagnostic }));
});
