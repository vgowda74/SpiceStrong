const { withInfoPlist, withXcodeProject } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');
const plist = require('@expo/plist').default;

const TARGET = 'SpiceStrongWatch';

module.exports = function withWatchWorkout(config) {
  config = withInfoPlist(config, cfg => {
    cfg.modResults.NSHealthShareUsageDescription = 'SpiceStrong reads active calories and heart rate during workouts when you connect Apple Health.';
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
    fs.writeFileSync(path.join(folder, 'Info.plist'), plist.build({
      CFBundleDisplayName: 'SpiceStrong', CFBundleName: '$(PRODUCT_NAME)', CFBundleIdentifier: '$(PRODUCT_BUNDLE_IDENTIFIER)',
      CFBundleExecutable: '$(EXECUTABLE_NAME)', CFBundlePackageType: 'APPL',
      CFBundleShortVersionString: '$(MARKETING_VERSION)', CFBundleVersion: '$(CURRENT_PROJECT_VERSION)',
      WKWatchKitApp: true, WKCompanionAppBundleIdentifier: cfg.ios.bundleIdentifier,
      WKSupportsRunningWithoutiOSApp: false,
      NSHealthShareUsageDescription: 'SpiceStrong reads heart rate and active calories during workouts for your workout summary.',
      NSHealthUpdateUsageDescription: 'SpiceStrong saves a workout to Apple Health when you finish a Watch workout.',
    }));
    fs.writeFileSync(path.join(folder, `${TARGET}.entitlements`), plist.build({ 'com.apple.developer.healthkit': true }));

    let target = project.pbxTargetByName(TARGET);
    if (!target) {
      project.hash.project.objects.PBXTargetDependency ||= {};
      project.hash.project.objects.PBXContainerItemProxy ||= {};
      const created = project.addTarget(TARGET, 'watch2_app', TARGET, `${cfg.ios.bundleIdentifier}.watchkitapp`);
      target = created.pbxNativeTarget;
      project.addBuildPhase([`${TARGET}/SpiceStrongWatchApp.swift`], 'PBXSourcesBuildPhase', 'Sources', created.uuid);
      project.addBuildPhase([], 'PBXResourcesBuildPhase', 'Resources', created.uuid);
      project.addBuildPhase([], 'PBXFrameworksBuildPhase', 'Frameworks', created.uuid);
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
        SKIP_INSTALL: 'YES', CODE_SIGN_STYLE: 'Automatic',
        MARKETING_VERSION: mainSettings.MARKETING_VERSION || cfg.version || '1.0.0',
        CURRENT_PROJECT_VERSION: mainSettings.CURRENT_PROJECT_VERSION || cfg.ios.buildNumber || '1',
      });
      settings.DEVELOPMENT_TEAM = mainSettings.DEVELOPMENT_TEAM || cfg.ios.appleTeamId;
    }
    return cfg;
  });
};
