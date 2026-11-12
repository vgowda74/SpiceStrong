// Uses the existing EAS submission key without printing or committing key material.
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const base = path.join(process.env.APPDATA, 'npm/node_modules/eas-cli');
const { default: SessionManager } = require(path.join(base, 'build/user/SessionManager'));
const { createGraphqlClient } = require(path.join(base, 'build/commandUtils/context/contextUtils/createGraphqlClient'));
const { AppStoreConnectApiKeyQuery } = require(path.join(base, 'build/graphql/queries/AppStoreConnectApiKeyQuery'));
const gql = require(path.join(base, 'node_modules/graphql-tag'));

(async () => {
  const manager = new SessionManager();
  const client = createGraphqlClient({ accessToken: manager.getAccessToken(), sessionSecret: manager.getSessionSecret() });
  const result = await client.query(gql`query ReleaseSigningKey { app { byFullName(fullName: "@vgowda74/SpiceStrong") { iosAppCredentials { appStoreConnectApiKeyForSubmissions { id } } } } }`, {}).toPromise();
  if (result.error) throw result.error;
  const credentials = result.data.app.byFullName.iosAppCredentials;
  const keyId = credentials.find(value => value.appStoreConnectApiKeyForSubmissions)?.appStoreConnectApiKeyForSubmissions.id;
  if (!keyId) throw new Error('No existing submission key is available.');
  const key = await AppStoreConnectApiKeyQuery.getByIdAsync(client, keyId);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'spicestrong-release-'));
  const keyPath = path.join(folder, 'key.p8');
  try {
    fs.writeFileSync(keyPath, key.keyP8, { mode: 0o600 });
    const command = process.argv[2] === 'credentials'
      ? ['credentials', '--platform', 'ios']
      : ['build', '--platform', 'ios', '--profile', 'development', '--wait', '--non-interactive', '--freeze-credentials'];
    const child = spawn(process.execPath, [path.join(base, 'bin/run'), ...command], {
      cwd: process.cwd(), stdio: 'inherit', env: { ...process.env,
        EXPO_NO_CAPABILITY_SYNC: '1',
        EXPO_ASC_API_KEY_PATH: keyPath, EXPO_ASC_KEY_ID: key.keyIdentifier, EXPO_ASC_ISSUER_ID: key.issuerIdentifier,
        EXPO_APPLE_TEAM_ID: '6WQM3SCMTQ', EXPO_APPLE_TEAM_TYPE: 'INDIVIDUAL',
      },
    });
    process.exitCode = await new Promise((resolve, reject) => { child.on('exit', code => resolve(code ?? 1)); child.on('error', reject); });
  } finally {
    fs.unlinkSync(keyPath);
    fs.rmdirSync(folder);
  }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
