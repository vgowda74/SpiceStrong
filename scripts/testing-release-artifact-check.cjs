#!/usr/bin/env node
// Read-only IPA metadata check. Run after `testing-release.cjs status` records FINISHED.
// Usage: node scripts/testing-release-artifact-check.cjs <downloaded-ipa-path>
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const report = { passed: false, checks: {} };
function check(name, value) {
  report.checks[name] = Boolean(value);
  if (!value) throw new Error('Archive verification failed.');
}
async function main() {
  check('inputProvided', process.argv.length === 3 && Boolean(process.argv[2]));
  report.checks.dependenciesAvailable = false;
  const JSZip = require('jszip');
  const binaryPlist = require('bplist-parser');
  const plist = require('@expo/plist').default;
  check('dependenciesAvailable', true);
  report.checks.savedStateReadable = false;
  const app = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8')).expo;
  const state = JSON.parse(fs.readFileSync(path.join(root, 'output/testing-release-builds.json'), 'utf8'));
  check('savedStateReadable', true);
  const saved = state.builds?.ios;
  const expected = saved?.build;
  check('savedProductionBuildMatchesProject', state.schema === 1 && state.projectId === app.extra.eas.projectId
    && saved?.profile === 'production' && saved.sourceCommit === state.sourceCommit
    && expected?.id === saved.id && expected.projectId === state.projectId
    && expected.profile === 'production' && expected.platform === 'IOS'
    && expected.message === saved.message && saved.message === `${state.marker} ios`);
  check('savedBuildFinished', expected.status === 'FINISHED');
  check('expectedVersionValid', /^\d+\.\d+\.\d+$/.test(String(expected.version)) && /^\d+$/.test(String(expected.number)));
  report.build = String(expected.number);
  report.checks.archiveReadable = false;
  const zip = await JSZip.loadAsync(fs.readFileSync(path.resolve(process.argv[2])));
  check('archiveReadable', true);
  const names = Object.keys(zip.files);
  async function readPlist(name) {
    const entry = zip.file(name);
    if (!entry) throw new Error('Required archive metadata is missing.');
    const data = await entry.async('nodebuffer');
    return data.subarray(0, 6).toString() === 'bplist' ? binaryPlist.parseBuffer(data)[0] : plist.parse(data.toString('utf8'));
  }
  const mains = names.filter(name => /^Payload\/[^/]+\.app\/Info\.plist$/.test(name));
  const watches = names.filter(name => /^Payload\/[^/]+\.app\/Watch\/[^/]+\.app\/Info\.plist$/.test(name));
  check('oneMainApp', mains.length === 1);
  check('oneWatchApp', watches.length === 1);
  const mainPath = mains[0], watchPath = watches[0];
  const mainFolder = mainPath.slice(0, -'Info.plist'.length);
  const watchFolder = watchPath.slice(0, -'Info.plist'.length);
  const main = await readPlist(mainPath), watch = await readPlist(watchPath);
  const versionMatches = value => String(value.CFBundleShortVersionString) === String(expected.version)
    && String(value.CFBundleVersion) === String(expected.number);
  check('mainVersionMatchesSavedBuild', versionMatches(main));
  check('watchVersionMatchesSavedBuild', versionMatches(watch));
  check('bundleIdentifiersMatch', main.CFBundleIdentifier === app.ios.bundleIdentifier
    && watch.CFBundleIdentifier === `${app.ios.bundleIdentifier}.watchkitapp`
    && watch.WKCompanionAppBundleIdentifier === main.CFBundleIdentifier);
  check('watchIsCompanionApp', watch.WKApplication === true && watch.WKRunsIndependentlyOfCompanionApp === false);
  check('watchWorkoutBackgroundModeExact', Array.isArray(watch.WKBackgroundModes)
    && watch.WKBackgroundModes.length === 1 && watch.WKBackgroundModes[0] === 'workout-processing');
  check('watchAudioBackgroundModePresent', Array.isArray(watch.UIBackgroundModes) && watch.UIBackgroundModes.includes('audio'));
  const extensions = names.filter(name => name.startsWith(`${mainFolder}PlugIns/`)
    && /^[^/]+\.appex\/Info\.plist$/.test(name.slice(`${mainFolder}PlugIns/`.length)));
  const widgets = [];
  for (const name of extensions) {
    const extension = await readPlist(name);
    if (extension.NSExtension?.NSExtensionPointIdentifier === 'com.apple.widgetkit-extension') widgets.push(extension);
  }
  check('widgetIncluded', widgets.length > 0);
  check('widgetVersionsMatchSavedBuild', widgets.every(versionMatches));
  const descriptionPresent = key => typeof main[key] === 'string' && main[key].trim().length > 0;
  check('cameraPurposePresent', descriptionPresent('NSCameraUsageDescription'));
  check('microphonePurposePresent', descriptionPresent('NSMicrophoneUsageDescription'));
  check('motionPurposePresent', descriptionPresent('NSMotionUsageDescription'));
  const provisionEntry = zip.file(`${watchFolder}embedded.mobileprovision`);
  check('watchProvisionPresent', Boolean(provisionEntry));
  const profile = (await provisionEntry.async('nodebuffer')).toString('latin1');
  const start = profile.indexOf('<?xml'), end = profile.indexOf('</plist>', start);
  check('watchProvisionReadable', start >= 0 && end > start);
  const entitlements = plist.parse(profile.slice(start, end + '</plist>'.length)).Entitlements;
  check('watchHealthKitProvisioned', entitlements?.['com.apple.developer.healthkit'] === true);
  check('watchDistributionProvision', entitlements?.['get-task-allow'] === false);
  check('mainExecutableNameValid', typeof main.CFBundleExecutable === 'string' && !/[\\/]/.test(main.CFBundleExecutable));
  const executableEntry = zip.file(`${mainFolder}${main.CFBundleExecutable}`);
  check('mainExecutablePresent', Boolean(executableEntry));
  const executable = await executableEntry.async('nodebuffer');
  const markerPresent = marker => executable.includes(Buffer.from(marker));
  check('nativeBodyPoseCameraPresent', markerPresent('BodyPoseCamera'));
  check('nativeGuidedCaptureApiPresent', markerPresent('getGuidedCaptureCapabilities'));
  check('nativeWatchWorkoutPresent', markerPresent('WatchWorkout'));
  report.passed = true;
}
main().catch(() => { process.exitCode = 1; }).finally(() => console.log(JSON.stringify(report, null, 2)));
