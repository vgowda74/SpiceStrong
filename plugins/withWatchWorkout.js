const { withInfoPlist, withXcodeProject } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');
const plist = require('@expo/plist').default;

const TARGET = 'SpiceStrongWatch';

module.exports = function withWatchWorkout(config) {
  config = withInfoPlist(config, cfg => {
    cfg.modResults.NSHealthShareUsageDescription = 'SpiceStrong reads active calories, steps, sleep, and workout heart rate when you connect these optional Apple Health features.';
    cfg.modResults.NSHealthUpdateUsageDescription = 'SpiceStrong saves workouts recorded from your Apple Watch after you choose to finish a workout.';
    return cfg;
  });
  return withXcodeProject(config, cfg => {
    const project = cfg.modResults;
    const root = cfg.modRequest.projectRoot;
    const ios = cfg.modRequest.platformProjectRoot;
    const folder = path.join(ios, TARGET);
    fs.mkdirSync(folder, { recursive: true });
    fs.copyFileSync(path.join(root, 'watch/SpiceStrongWatchApp.swift'), path.join(folder, 'SpiceStrongWatchApp.swift'));
    // A single 1024px watchOS icon uses the existing app artwork. Keep all
    // generated native files inside ios so clean EAS prebuilds are repeatable.
    const assets = path.join(folder, 'Assets.xcassets');
    const appIcon = path.join(assets, 'AppIcon.appiconset');
    fs.mkdirSync(appIcon, { recursive: true });
    fs.writeFileSync(path.join(assets, 'Contents.json'), JSON.stringify({ info: { author: 'xcode', version: 1 } }, null, 2));
    fs.copyFileSync(path.resolve(root, cfg.icon || 'assets/images/icon_resized.png'), path.join(appIcon, 'AppIcon.png'));
    fs.writeFileSync(path.join(appIcon, 'Contents.json'), JSON.stringify({
      images: [{ filename: 'AppIcon.png', idiom: 'universal', platform: 'watchos', size: '1024x1024' }],
      info: { author: 'xcode', version: 1 },
    }, null, 2));
    fs.writeFileSync(path.join(folder, 'Info.plist'), plist.build({
      CFBundleDisplayName: 'SpiceStrong', CFBundleName: '$(PRODUCT_NAME)', CFBundleIdentifier: '$(PRODUCT_BUNDLE_IDENTIFIER)',
      CFBundleExecutable: '$(EXECUTABLE_NAME)', CFBundlePackageType: 'APPL',
      CFBundleShortVersionString: '$(MARKETING_VERSION)', CFBundleVersion: '$(CURRENT_PROJECT_VERSION)',
      WKApplication: true, WKCompanionAppBundleIdentifier: cfg.ios.bundleIdentifier,
      WKRunsIndependentlyOfCompanionApp: false, WKWatchOnly: false,
      // watchOS declares workout processing and background audio in separate keys.
      WKBackgroundModes: ['workout-processing'],
      NSMicrophoneUsageDescription: 'SpiceStrong records a short voice note when you tap the microphone to enter repetitions and weight.',
      UIBackgroundModes: ['audio'],
      NSHealthShareUsageDescription: 'SpiceStrong reads heart rate and active calories during workouts for your workout summary.',
      NSHealthUpdateUsageDescription: 'SpiceStrong saves a workout to Apple Health when you finish a Watch workout.',
    }));
    fs.writeFileSync(path.join(folder, `${TARGET}.entitlements`), plist.build({ 'com.apple.developer.healthkit': true }));

    // node-xcode stores new target comments/names with quotes, while Expo's
    // parsed projects may leave comments unquoted. Match the actual name in
    // either form so a second prebuild does not create another Watch target.
    const existing = Object.entries(project.pbxNativeTargetSection()).find(([id, value]) =>
      !id.endsWith('_comment') && typeof value === 'object'
      && String(value.name).replace(/^"|"$/g, '') === TARGET);
    let target = existing?.[1];
    let targetId = existing?.[0];
    if (!target) {
      project.hash.project.objects.PBXTargetDependency ||= {};
      project.hash.project.objects.PBXContainerItemProxy ||= {};
      // node-xcode's watch2_app helper correctly adds the iOS dependency and
      // Embed Watch Content phase. Convert its legacy wrapper product below
      // into a modern executable, single-target watchOS app.
      const created = project.addTarget(TARGET, 'watch2_app', TARGET, `${cfg.ios.bundleIdentifier}.watchkitapp`);
      target = created.pbxNativeTarget;
      targetId = created.uuid;
      project.addBuildPhase([`${TARGET}/SpiceStrongWatchApp.swift`], 'PBXSourcesBuildPhase', 'Sources', created.uuid);
      project.addBuildPhase([`${TARGET}/Assets.xcassets`], 'PBXResourcesBuildPhase', 'Resources', created.uuid);
      project.addBuildPhase([], 'PBXFrameworksBuildPhase', 'Frameworks', created.uuid);
    }
    target.productType = '"com.apple.product-type.application"';
    if (!targetId) throw new Error('Could not locate the SpiceStrong Watch target.');
    const resources = project.pbxResourcesBuildPhaseObj(targetId);
    const resourceFiles = resources?.files || [];
    if (!resourceFiles.some(file => file.comment === 'Assets.xcassets in Resources')) {
      if (resources) project.addResourceFile(`${TARGET}/Assets.xcassets`, { target: targetId });
      else project.addBuildPhase([`${TARGET}/Assets.xcassets`], 'PBXResourcesBuildPhase', 'Resources', targetId);
    }
    const configs = project.pbxXCBuildConfigurationSection();
    const list = project.pbxXCConfigurationList()[target.buildConfigurationList];
    const main = project.getFirstTarget().firstTarget;
    const mainList = project.pbxXCConfigurationList()[main.buildConfigurationList];
    for (const item of list.buildConfigurations) {
      const settings = configs[item.value].buildSettings;
      const mainConfig = mainList.buildConfigurations.find(value => value.comment === item.comment) || mainList.buildConfigurations[0];
      const mainSettings = configs[mainConfig.value].buildSettings;
      Object.assign(settings, {
        INFOPLIST_FILE: `${TARGET}/Info.plist`, CODE_SIGN_ENTITLEMENTS: `${TARGET}/${TARGET}.entitlements`,
        SWIFT_VERSION: '5.0', SDKROOT: 'watchos', SUPPORTED_PLATFORMS: '"watchos watchsimulator"',
        TARGETED_DEVICE_FAMILY: '4', WATCHOS_DEPLOYMENT_TARGET: '10.0', GENERATE_INFOPLIST_FILE: 'NO',
        PRODUCT_BUNDLE_IDENTIFIER: `"${cfg.ios.bundleIdentifier}.watchkitapp"`,
        ASSETCATALOG_COMPILER_APPICON_NAME: 'AppIcon',
        APPLICATION_EXTENSION_API_ONLY: 'NO', ALWAYS_EMBED_SWIFT_STANDARD_LIBRARIES: 'YES',
        LD_RUNPATH_SEARCH_PATHS: '"$(inherited) @executable_path/Frameworks"',
        SKIP_INSTALL: 'YES', CODE_SIGN_STYLE: 'Automatic',
        MARKETING_VERSION: mainSettings.MARKETING_VERSION || cfg.version || '1.0.0',
        CURRENT_PROJECT_VERSION: mainSettings.CURRENT_PROJECT_VERSION || cfg.ios.buildNumber || '1',
      });
      settings.DEVELOPMENT_TEAM = mainSettings.DEVELOPMENT_TEAM || cfg.ios.appleTeamId;
    }
    return cfg;
  });
};
