#!/usr/bin/env node
// Testing only: enqueue production binaries and upload an exact iOS build to TestFlight.
// Usage: node scripts/testing-release.cjs list | build <ios|android> | status | submit <ios|android> | retry android
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { spawn, execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
require('dotenv').config({ path: path.join(root, 'fastlane/.env'), quiet: true });
const app = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8')).expo;
const projectId = app.extra.eas.projectId;
const statePath = path.join(root, 'output/testing-release-builds.json');
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const terminal = new Set(['FINISHED', 'ERRORED', 'CANCELED']);
const fail = message => { throw new Error(message); };
const head = () => execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', windowsHide: true }).trim();
function safe(value) {
  let text = String(value ?? '').replace(/\u001b\[[0-9;]*m/g, '');
  for (const [key, secret] of Object.entries(process.env)) {
    if (/TOKEN|PASSWORD|SECRET|KEY|ISSUER|CREDENTIAL/i.test(key) && secret?.length > 4) text = text.split(secret).join('[redacted]');
  }
  return text.replace(/-----BEGIN[\s\S]*?-----END[^\n]*-----/g, '[private key redacted]')
    .replace(/https?:\/\/[^\s"'<>]+/g, '[URL redacted]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[token redacted]').slice(0, 900);
}
const print = value => console.log(JSON.stringify(value, null, 2));
function findCli() {
  const candidates = [];
  const cache = process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'npm-cache/_npx');
  if (cache && fs.existsSync(cache)) {
    for (const dir of fs.readdirSync(cache)) candidates.push(path.join(cache, dir, 'node_modules/eas-cli'));
  }
  const installed = [path.join(path.dirname(process.execPath), 'node_modules/eas-cli'), 'C:/nvm/nodejs/node_modules/eas-cli',
    process.env.APPDATA && path.join(process.env.APPDATA, 'npm/node_modules/eas-cli')].filter(Boolean);
  const usable = [...new Set([...candidates, ...installed])].filter(base => fs.existsSync(path.join(base, 'bin/run')) && fs.existsSync(path.join(base, 'package.json')));
  return usable.find(base => JSON.parse(fs.readFileSync(path.join(base, 'package.json'), 'utf8')).version === '27.7.2')
    || installed.find(base => usable.includes(base)) || fail('An installed EAS CLI is required; this helper does not install software.');
}
const cli = findCli();
const SessionManager = require(path.join(cli, 'build/user/SessionManager')).default;
const { createGraphqlClient } = require(path.join(cli, 'build/commandUtils/context/contextUtils/createGraphqlClient'));
const { BuildQuery } = require(path.join(cli, 'build/graphql/queries/BuildQuery'));
const { AppQuery } = require(path.join(cli, 'build/graphql/queries/AppQuery'));
const manager = new SessionManager();
const client = createGraphqlClient({ accessToken: manager.getAccessToken(), sessionSecret: manager.getSessionSecret() });
function loadState() {
  if (!fs.existsSync(statePath)) return null;
  const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  if (state.schema !== 1 || state.projectId !== projectId || !state.marker || !state.builds) fail('Unexpected testing release state; inspect it before proceeding.');
  return state;
}
function saveState(state) {
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  const temp = `${statePath}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(state, null, 2) + '\n', { flag: 'wx' });
  fs.renameSync(temp, statePath);
}
async function locked(work) {
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  const lockPath = `${statePath}.lock`;
  let lock;
  try { lock = fs.openSync(lockPath, 'wx'); }
  catch { fail('Another testing release command holds the state lock. Do not enqueue a duplicate job.'); }
  try { return await work(); }
  finally { fs.closeSync(lock); fs.unlinkSync(lockPath); }
}
function validateBuild(build, platform, saved) {
  if (!uuid.test(build?.id || '') || (build.project?.id ?? build.app?.id) !== projectId) fail('Build belongs to another project or has an invalid ID.');
  if (String(build.platform).toLowerCase() !== platform || build.buildProfile !== 'production' || build.distribution !== 'STORE' || build.isForIosSimulator) fail('Expected a production store build for the saved platform.');
  if (saved && (build.id !== saved.id || build.message !== saved.message)) fail('Build does not match the saved testing release job.');
  return build;
}
function summary(build) {
  return { id: build.id, platform: build.platform, profile: build.buildProfile, projectId: build.project?.id ?? build.app?.id,
    status: build.status, version: build.appVersion, number: build.appBuildVersion, gitCommitHash: build.gitCommitHash ?? null,
    message: safe(build.message), createdAt: build.createdAt, queuePosition: build.queuePosition ?? null,
    error: build.error ? { code: build.error.errorCode, message: safe(build.error.message) } : null,
    submissions: build.submissions?.map(item => ({ id: item.id, status: item.status,
      error: item.error ? { code: item.error.errorCode, message: safe(item.error.message) } : null })) };
}
const recent = () => BuildQuery.viewBuildsOnAppAsync(client, { appId: projectId, limit: 50, offset: 0, filter: {} });
async function details(build) {
  const result = summary(build);
  if (build.logFiles?.length) {
    try {
      const response = await fetch(build.logFiles.at(-1), { signal: AbortSignal.timeout(20000) });
      if (!response.ok) throw new Error(`Build logs HTTP ${response.status}`);
      const events = (await response.text()).split('\n').flatMap(line => { try { return [JSON.parse(line)]; } catch { return []; } });
      result.phase = safe(events.filter(event => event.phase).at(-1)?.phase ?? '');
      result.progress = events.filter(event => typeof event.msg === 'string'
        && /SwiftCompile|SwiftEmitModule|CompileC |CodeSign |Compiling|Linking|ARCHIVE SUCCEEDED|Exported|^> Task |BUILD SUCCESSFUL|BUILD FAILED/.test(event.msg))
        .slice(-3).map(event => safe(event.msg));
      result.diagnostics = events.filter(event => typeof event.msg === 'string' && /error:|fatal:|Error:|BUILD FAILED|ARCHIVE FAILED/.test(event.msg))
        .slice(-8).map(event => safe(event.msg));
    } catch (error) { result.logStatus = safe(error.message); }
  }
  return result;
}
function runCli(args, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(cli, 'bin/run'), ...args], { cwd: root, windowsHide: true,
      env: { ...process.env, EAS_NO_VCS: '1', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    const progress = new Set();
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => {
      stderr += chunk;
      for (const [match, stage] of [
        [/Compressing project files/i, 'Preparing source archive'],
        [/Uploading (?:project archive |)to EAS Build/i, 'Uploading source archive'],
        [/Uploaded to EAS/i, 'Source archive uploaded'],
        [/Using remote .*credentials/i, 'Using saved signing credentials'],
        [/credentials are ready/i, 'Signing credentials verified'],
      ]) if (match.test(stderr) && !progress.has(stage)) {
        progress.add(stage); print({ platform: args[2], stage });
      }
    });
    child.on('error', reject);
    child.on('close', code => resolve({ code, stdout, stderr }));
  });
}
// EAS can print informational lines before/after its JSON payload.
function jsonValues(output) {
  const values = [];
  const text = output.replace(/\u001b\[[0-9;]*m/g, '');
  for (let start = 0; start < text.length; start++) {
    if (!'[{'.includes(text[start])) continue;
    let depth = 0, quoted = false, escaped = false;
    for (let end = start; end < text.length; end++) {
      const ch = text[end];
      if (quoted) { if (escaped) escaped = false; else if (ch === '\\') escaped = true; else if (ch === '"') quoted = false; }
      else if (ch === '"') quoted = true;
      else if ('[{'.includes(ch)) depth++;
      else if (']}'.includes(ch) && --depth === 0) {
        try { values.push(JSON.parse(text.slice(start, end + 1))); start = end; } catch { /* A log prefix may contain brackets. */ }
        break;
      }
    }
  }
  return values.flatMap(value => Array.isArray(value) ? value : [value]);
}
function cliError(result) {
  return (result.stderr + '\n' + result.stdout).split('\n').filter(line => /error|failed|credentials|provision|certificate|unauthoriz|permission/i.test(line))
    .slice(-6).map(safe).join('\n') || `EAS exited with code ${result.code}; inspect the saved attempt and recent jobs before any retry.`;
}
async function build(platform) {
  return locked(async () => {
    let state = loadState();
    if (state?.builds[platform]) fail(`A ${platform} attempt is already saved. Use status; this helper refuses duplicate builds.`);
    const sourceCommit = head();
    if (state && state.sourceCommit !== sourceCommit) fail('HEAD changed since this testing release began. Keep both platform builds tied to the same source.');
    const builds = await recent();
    if (builds.some(item => String(item.platform).toLowerCase() === platform && item.buildProfile === 'production' && !terminal.has(item.status))) fail(`A production ${platform} build is already active. Inspect list before starting another job.`);
    state ||= { schema: 1, projectId, sourceCommit, marker: `testing-${sourceCommit.slice(0, 12)}-${randomUUID()}`, createdAt: new Date().toISOString(), builds: {} };
    const saved = state.builds[platform] = { platform, profile: 'production', sourceCommit, requestedAt: new Date().toISOString(),
      message: `${state.marker} ${platform}`, enqueueState: 'ATTEMPT_SAVED' };
    saveState(state); // Leave an intent even if the process stops after enqueueing.
    const result = await runCli(['build', '--platform', platform, '--profile', 'production', '--non-interactive', '--freeze-credentials',
      '--no-wait', '--json', '--message', saved.message]);
    const candidates = jsonValues(result.stdout).filter(item => uuid.test(item?.id || ''));
    saved.enqueueExitCode = result.code;
    if (candidates.length === 1) saved.id = candidates[0].id;
    saved.enqueueState = saved.id ? 'ID_SAVED' : 'RECONCILE_REQUIRED';
    saveState(state);
    if (!saved.id) fail(cliError(result));
    const remote = validateBuild(await BuildQuery.withSubmissionsByIdAsync(client, saved.id, { useCache: false }), platform, saved);
    saved.build = summary(remote); saveState(state); print(saved);
    if (result.code !== 0) fail(cliError(result));
  });
}
async function status() {
  return locked(async () => {
    const state = loadState();
    if (!state) fail('No testing release state exists. Use list to inspect recent builds.');
    const unresolved = Object.values(state.builds).some(saved => !saved.id);
    const builds = unresolved ? await recent() : [];
    for (const [platform, saved] of Object.entries(state.builds)) {
      if (!saved.id) {
        const matches = builds.filter(item => item.message === saved.message && String(item.platform).toLowerCase() === platform);
        if (matches.length > 1) fail('Multiple jobs match an enqueue intent. Manual reconciliation is required.');
        if (!matches.length) { print({ platform, enqueueState: saved.enqueueState, message: 'No matching job found; intent remains saved to prevent a duplicate.' }); continue; }
        saved.id = matches[0].id;
      }
      const remote = validateBuild(await BuildQuery.withSubmissionsByIdAsync(client, saved.id, { useCache: false }), platform, saved);
      saved.build = await details(remote); saved.lastCheckedAt = new Date().toISOString();
      saveState(state); print({ sourceCommit: saved.sourceCommit, ...saved.build });
    }
  });
}
async function submit(platform, retry = false) {
  return locked(async () => {
    const state = loadState(), saved = state?.builds[platform];
    if (!saved?.id || (!retry && saved.submissionAttempt)) fail('An exact saved build is required, with no prior submission attempt.');
    const remote = validateBuild(await BuildQuery.withSubmissionsByIdAsync(client, saved.id, { useCache: false }), platform, saved);
    if (remote.status !== 'FINISHED') fail('Expected the saved finished build. Use status first.');
    const submissions = remote.submissions ?? [];
    if (retry) {
      if (platform !== 'android' || !saved.submissionAttempt || !submissions.length || submissions.some(item =>
        item.platform !== 'ANDROID' || item.app?.id !== projectId || item.androidConfig?.track?.toLowerCase() !== 'internal' ||
        item.status !== 'ERRORED' || item.error?.errorCode !== 'EAS_GOOGLE_PLAY_REQUEST_FAILED' ||
        !/You must let us know whether your app includes any health features/i.test(item.error?.message ?? ''))) {
        fail('Retry is only allowed after the same Android build was rejected for the missing health declaration, with no active or successful upload.');
      }
      const priorIds = saved.submissionAttempt.priorSubmissionIds;
      if (Array.isArray(priorIds) && !submissions.some(item => !priorIds.includes(item.id))) {
        fail('The previous upload attempt has not been reconciled to a new submission. Do not enqueue a duplicate.');
      }
    } else if (submissions.length) fail('Expected no existing submission. Use status first.');
    const eas = JSON.parse(fs.readFileSync(path.join(root, 'eas.json'), 'utf8'));
    let keyCopy, keyText, created = false;
    const env = {};
    if (platform === 'ios') {
      if (!process.env.ASC_KEY_ID || !process.env.ASC_ISSUER_ID || !process.env.ASC_KEY_FILE || !fs.existsSync(path.resolve(root, process.env.ASC_KEY_FILE))) fail('Saved App Store Connect upload credentials are incomplete.');
      env.ASC_KEY_FILE = path.resolve(root, process.env.ASC_KEY_FILE);
    } else {
      const config = eas.submit?.production?.android;
      if (config?.track !== 'internal' || config.serviceAccountKeyPath !== './google-service-account.json') fail('Android submission must use the existing internal track and ignored service-account path.');
      keyCopy = path.resolve(root, config.serviceAccountKeyPath);
      if (path.dirname(keyCopy) !== root) fail('Unexpected service-account destination.');
      execFileSync('git', ['check-ignore', '--quiet', '--', config.serviceAccountKeyPath], { cwd: root, windowsHide: true, stdio: 'ignore' });
      const source = fs.existsSync(keyCopy) ? keyCopy : process.env.GOOGLE_PLAY_SERVICE_ACCOUNT && path.resolve(root, process.env.GOOGLE_PLAY_SERVICE_ACCOUNT);
      if (!source || !fs.existsSync(source)) fail('Saved Google Play service-account credentials are unavailable.');
      keyText = fs.readFileSync(source, 'utf8');
      let key;
      try { key = JSON.parse(keyText); } catch { fail('Saved Google Play credentials are invalid JSON.'); }
      if (key.type !== 'service_account' || typeof key.private_key !== 'string' || !key.private_key.includes('PRIVATE KEY') || typeof key.client_email !== 'string' || !key.client_email) fail('Saved Google Play service-account credentials are incomplete.');
    }
    if (saved.submissionAttempt) saved.submissionAttempts = [...(saved.submissionAttempts ?? []), saved.submissionAttempt];
    saved.submissionAttempt = { requestedAt: new Date().toISOString(), state: 'ATTEMPT_SAVED',
      reason: retry ? 'health-declaration-saved' : 'initial', priorSubmissionIds: submissions.map(item => item.id) }; saveState(state);
    let result;
    try {
      if (keyCopy && !fs.existsSync(keyCopy)) { fs.writeFileSync(keyCopy, keyText, { flag: 'wx', mode: 0o600 }); created = true; }
      result = await runCli(['submit', '--platform', platform, '--profile', platform === 'ios' ? 'production-fastlane' : 'production', '--id', saved.id, '--non-interactive', '--no-wait'], env);
    } finally {
      if (created && fs.existsSync(keyCopy) && fs.readFileSync(keyCopy, 'utf8') === keyText) fs.unlinkSync(keyCopy);
    }
    saved.submissionAttempt.exitCode = result.code;
    saved.submissionAttempt.state = result.code === 0 ? 'REQUESTED' : 'RECONCILE_REQUIRED'; saveState(state);
    if (result.code !== 0) fail(cliError(result));
    print({ id: saved.id, platform, submission: platform === 'ios' ? 'TestFlight upload requested; use status to check this exact build.' : 'Google Play internal testing upload requested; use status to check this exact build.' });
  });
}
async function main() {
  const [command, platform, ...extra] = process.argv.slice(2);
  if (extra.length || !['list', 'build', 'status', 'submit', 'retry'].includes(command) ||
      (command === 'retry' ? platform !== 'android' : ['build', 'submit'].includes(command) ? !['ios', 'android'].includes(platform) : platform !== undefined)) {
    fail('Usage: node scripts/testing-release.cjs list | build <ios|android> | status | submit <ios|android> | retry android');
  }
  if (app.name !== 'SpiceStrong' || app.ios.bundleIdentifier !== 'com.spicestrong.app' || app.android.package !== 'com.spicestrong.app' || !uuid.test(projectId)) fail('Unexpected linked app configuration.');
  const linked = await AppQuery.byIdAsync(client, projectId);
  if (linked.id !== projectId || linked.slug !== app.slug) fail('The linked EAS project does not match this app.');
  if (command === 'list') print({ projectId, cliVersion: JSON.parse(fs.readFileSync(path.join(cli, 'package.json'), 'utf8')).version, sourceCommit: head(), builds: (await recent()).map(summary) });
  else if (command === 'build') await build(platform);
  else if (command === 'status') await status();
  else await submit(platform, command === 'retry');
}
main().catch(error => { console.error(safe(error.message)); process.exitCode = 1; });
