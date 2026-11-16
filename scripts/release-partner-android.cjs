// Keep local credentials in memory; Fastlane/EAS retain the existing upload signing key.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const dotenv = require('dotenv');
const root = path.resolve(__dirname, '..');
const credentials = dotenv.parse(fs.readFileSync('C:/Users/v_gow/SpiceStrong/fastlane/.env'));
for (const key of ['EXPO_TOKEN', 'GOOGLE_PLAY_SERVICE_ACCOUNT']) if (!credentials[key]) throw Error('Missing release credential: ' + key);
const env = { ...process.env, ...credentials, FASTLANE_SKIP_UPDATE_CHECK: 'true', FASTLANE_DISABLE_COLORS: 'true', CI: '1' };
const args = ['exec', 'fastlane', 'android', 'production', 'skip_assets:true',
  'release_notes:Apply eligible partner offers before monthly checkout, including one month free or 50% off the first month. Improved account-based referral tracking.'];
const existing = process.argv.find(arg => arg.startsWith('--build-id='));
if (existing) args.push('build_id:' + existing.slice('--build-id='.length));
const child = spawn('C:/Ruby33-x64/bin/ruby.exe', ['C:/Ruby33-x64/bin/bundle', ...args], { cwd: root, env, stdio: 'inherit', windowsHide: true });
child.on('error', error => { console.error('Could not start Fastlane:', error.message); process.exitCode = 1; });
child.on('exit', code => { process.exitCode = code ?? 1; });
