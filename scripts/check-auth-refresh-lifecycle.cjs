const assert = require('node:assert/strict');
const { observeAuthRefresh } = require('../src/auth/authRefreshLifecycle');
const settle = () => new Promise(resolve => setImmediate(resolve));
async function check(initial, transitions, expected) {
  const calls = []; let listener; let removed = 0;
  const state = { currentState: initial, addEventListener: (_, callback) => { listener = callback; return { remove: () => removed++ }; } };
  const auth = { startAutoRefresh: async () => { calls.push('start'); }, stopAutoRefresh: async () => { calls.push('stop'); } };
  const dispose = observeAuthRefresh(state, auth);
  for (const next of transitions) listener(next);
  dispose(); dispose(); listener('active');
  await settle();
  assert.deepEqual(calls, expected); assert.equal(removed, 1);
}
(async () => {
  await check('active', ['inactive', 'background', 'active'], ['start', 'stop', 'stop', 'start', 'stop']);
  await check('background', ['active'], ['stop', 'start', 'stop']);
  await check(null, [], ['stop', 'stop']);
  let callback; let warnings = 0; const calls = [];
  const dispose = observeAuthRefresh({ currentState: 'active', addEventListener: (_, cb) => { callback = cb; return { remove() {} }; } },
    { startAutoRefresh: async () => { throw Error('offline'); }, stopAutoRefresh: async () => { calls.push('stop'); } }, () => warnings++);
  callback('background'); await settle(); dispose(); await settle();
  assert.equal(warnings, 1); assert.deepEqual(calls, ['stop', 'stop']);
  console.log('PASS: foreground refresh, background pause, unknown initial state, cleanup, rapid transitions and failure recovery.');
})().catch(error => { console.error(error); process.exitCode = 1; });
