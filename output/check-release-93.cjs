const path = require('path');
const base = path.join(process.env.APPDATA, 'npm/node_modules/eas-cli');
const SessionManager = require(path.join(base, 'build/user/SessionManager')).default;
const { createGraphqlClient } = require(path.join(base, 'build/commandUtils/context/contextUtils/createGraphqlClient'));
const { BuildQuery } = require(path.join(base, 'build/graphql/queries/BuildQuery'));
(async () => {
  const manager = new SessionManager();
  const client = createGraphqlClient({ accessToken: manager.getAccessToken(), sessionSecret: manager.getSessionSecret() });
  const build = await BuildQuery.withSubmissionsByIdAsync(client, 'dc89003c-fba3-442a-bac8-c5014a8a75cf', { useCache: false });
  console.log(JSON.stringify({ build: build.appBuildVersion, status: build.status, submissions: build.submissions?.map(item => ({ id: item.id, status: item.status })), error: build.error }));
  if (build.logFiles?.length) {
    const response = await fetch(build.logFiles[build.logFiles.length - 1]);
    if (response.ok) {
      const logs = await response.text();
      const phases = [...logs.matchAll(/"phase"\s*:\s*"([A-Z_]+)"/g)].map(match => match[1]);
      console.log(JSON.stringify({ latestPhases: [...new Set(phases)].slice(-5) }));
    }
  }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
