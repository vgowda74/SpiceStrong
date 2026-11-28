// Authorized iPhone + Watch testing build. Never print signing credentials.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..');
require('dotenv').config({ path: path.join(root, 'fastlane/.env'), quiet: true });
const env = { ...process.env, EAS_NO_VCS: '1' };
if (!env.ASC_KEY_FILE || !fs.existsSync(env.ASC_KEY_FILE)) throw new Error('Saved Apple signing access is unavailable.');
env.EXPO_ASC_API_KEY_PATH = path.resolve(env.ASC_KEY_FILE);
env.EXPO_ASC_KEY_ID = env.ASC_KEY_ID;
env.EXPO_ASC_ISSUER_ID = env.ASC_ISSUER_ID;
env.EXPO_APPLE_TEAM_ID = require('../app.json').expo.ios.appleTeamId;
env.EXPO_APPLE_TEAM_TYPE = 'COMPANY_OR_ORGANIZATION';
const cli = process.env.SPICESTRONG_EAS_CLI || path.join(path.dirname(process.execPath), 'node_modules/eas-cli/bin/run');
if (!fs.existsSync(cli)) throw new Error('Installed build command is unavailable.');
const child = spawn(process.execPath, [cli, 'build', '--platform', 'ios', '--profile', 'testflight-admin',
  '--non-interactive', '--json', '--no-wait', '--message', 'Latest scan guidance, dated history and muscle-specific exercise choices'],
  { cwd: root, env, windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'] });
let output = '';
child.stdout.on('data', data => { output += data.toString(); });
child.on('error', error => { console.error(error.message); process.exitCode = 1; });
child.on('exit', code => {
  if (code !== 0) { console.error(output.slice(-5000)); process.exitCode = code ?? 1; return; }
  try {
    const start = output.indexOf('[\n');
    const builds = JSON.parse(start >= 0 ? output.slice(start) : output.trim());
    const build = Array.isArray(builds) ? builds[0] : builds;
    if (!build?.id) throw new Error('Build response did not include an identifier.');
    const saved = { id: build.id, status: build.status, version: build.appVersion,
      number: build.appBuildVersion, profile: build.buildProfile, submitted: false };
    fs.mkdirSync(path.join(root, 'output'), { recursive: true });
    fs.writeFileSync(path.join(root, 'output/body360-testflight-build.json'), JSON.stringify(saved, null, 2));
    console.log(JSON.stringify(saved));
  } catch (error) { console.error('Build upload finished but its metadata could not be parsed: ' + error.message); process.exitCode = 1; }
});
