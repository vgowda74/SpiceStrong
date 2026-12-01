// Continue the exact production build authorized by the user; never use --latest.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..');
require('dotenv').config({ path: path.join(root, 'fastlane/.env'), quiet: true });
const base = path.join(path.dirname(process.execPath), 'node_modules/eas-cli');
const Manager = require(path.join(base, 'build/user/SessionManager')).default;
const { createGraphqlClient } = require(path.join(base, 'build/commandUtils/context/contextUtils/createGraphqlClient'));
const { BuildQuery } = require(path.join(base, 'build/graphql/queries/BuildQuery'));
const reportPath = path.join(root, 'output/current-android-production-build.json');
async function main() {
  const id = process.argv[2];
  if (!/^[0-9a-f-]{36}$/i.test(id || '')) throw Error('An exact build identifier is required.');
  const manager = new Manager();
  const client = createGraphqlClient({ accessToken: manager.getAccessToken(), sessionSecret: manager.getSessionSecret() });
  let previous;
  for (let attempt = 0; attempt < 180; attempt++) {
    const build = await BuildQuery.withSubmissionsByIdAsync(client, id, { useCache: false });
    if (build.platform !== 'ANDROID' || build.buildProfile !== 'production'
      || build.project?.id !== require('../app.json').expo.extra.eas.projectId) throw Error('Build identity does not match the approved production build.');
    const report = { id, status: build.status, profile: build.buildProfile, number: build.appBuildVersion,
      error: build.error?.message ?? null, archive: build.artifacts?.applicationArchiveUrl ?? build.artifacts?.buildUrl,
      submissions: build.submissions?.map(item => ({ id: item.id, status: item.status })) ?? [], checkedAt: new Date().toISOString() };
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
    if (build.status !== previous) { console.log(JSON.stringify(report)); previous = build.status; }
    if (['ERRORED', 'CANCELED'].includes(build.status)) throw Error('The build did not finish successfully; production was not changed.');
    if (build.status === 'FINISHED') {
      if (build.submissions?.some(item => !['ERRORED', 'CANCELED'].includes(item.status))) {
        console.log('Existing submission found; no duplicate was submitted.'); return;
      }
      if (!process.env.GOOGLE_PLAY_SERVICE_ACCOUNT || !fs.existsSync(process.env.GOOGLE_PLAY_SERVICE_ACCOUNT)) throw Error('Production submission credential file is unavailable.');
      const config = require('../eas.json').submit['play-production'].android;
      if (config.track !== 'production' || config.releaseStatus !== 'completed') throw Error('Production submission profile changed.');
      await new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [path.join(base, 'bin/run'), 'submit', '--platform', 'android',
          '--profile', 'play-production', '--id', id, '--non-interactive', '--wait'],
        { cwd: root, env: { ...process.env, EAS_NO_VCS: '1' }, windowsHide: true, stdio: 'inherit' });
        child.on('error', reject); child.on('exit', code => code === 0 ? resolve() : reject(Error('Production submission did not complete.')));
      });
      console.log('Production submission completed; verify Google Play review and publication status.'); return;
    }
    await new Promise(resolve => setTimeout(resolve, 15000));
  }
  throw Error('Monitoring limit reached; inspect the saved build report.');
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
