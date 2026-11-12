const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
require('dotenv').config({ path: 'fastlane/.env', quiet: true });
process.env.EXPO_ASC_API_KEY_PATH = process.env.ASC_KEY_FILE;
process.env.EXPO_ASC_KEY_ID = process.env.ASC_KEY_ID;
process.env.EXPO_ASC_ISSUER_ID = process.env.ASC_ISSUER_ID;
process.env.EXPO_APPLE_TEAM_ID = '6WQM3SCMTQ';
process.env.EXPO_APPLE_TEAM_TYPE = 'INDIVIDUAL';
const cli = path.join(process.env.APPDATA, 'npm/node_modules/eas-cli/bin/run');
const destination = path.resolve('output/production-release-builds.json');
const state = fs.existsSync(destination) ? JSON.parse(fs.readFileSync(destination)) : {};
for (const platform of ['ios', 'android']) {
  if (process.argv[2] && process.argv[2] !== platform) continue;
  if (state[platform]) { console.log(`${platform}: already queued ${state[platform].id}`); continue; }
  const result = spawnSync(process.execPath, [cli, 'build', '--platform', platform,
    '--profile', 'production', '--non-interactive', '--freeze-credentials', '--no-wait', '--json'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 8 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`${platform} build could not be queued.`);
  const builds = JSON.parse(result.stdout);
  const build = Array.isArray(builds) ? builds[0] : builds;
  state[platform] = { id: build.id, status: build.status, appVersion: build.appVersion, appBuildVersion: build.appBuildVersion };
  const saved = fs.existsSync(destination) ? JSON.parse(fs.readFileSync(destination)) : {};
  fs.writeFileSync(destination, JSON.stringify({ ...saved, [platform]: state[platform] }, null, 2) + '\n');
  console.log(JSON.stringify({ platform, ...state[platform] }));
}
