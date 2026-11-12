const { withEntitlementsPlist, withInfoPlist, withXcodeProject } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');
const plist = require('@expo/plist').default;
const TARGET = 'SpiceStrongWidgets';
const GROUP = 'group.group.com.spicestrong.app';

module.exports = function withNutritionWidgets(config) {
  config = withInfoPlist(config, cfg => {
    cfg.modResults.NSSupportsLiveActivities = true;
    cfg.modResults.NSHealthShareUsageDescription = 'SpiceStrong reads your active calories burned from Apple Health to display activity energy for the day you select in Cal Tracker.';
    cfg.modResults.NSHealthUpdateUsageDescription = 'SpiceStrong uses Apple Health integration for your Cal Tracker activity summary. The current app only reads active calories and does not add or change Apple Health records.';
    return cfg;
  });
  config = withEntitlementsPlist(config, cfg => {
    cfg.modResults['com.apple.developer.healthkit'] = true;
    cfg.modResults['com.apple.security.application-groups'] = [...new Set([
      ...(cfg.modResults['com.apple.security.application-groups'] || []), GROUP,
    ])];
    return cfg;
  });
  return withXcodeProject(config, cfg => {
    const project = cfg.modResults;
    const root = cfg.modRequest.projectRoot;
    const ios = cfg.modRequest.platformProjectRoot;
    const folder = path.join(ios, TARGET);
    fs.mkdirSync(folder, { recursive: true });
    for (const [source, dest] of [
      ['widgets/ios/SpiceStrongWidgets.swift', 'SpiceStrongWidgets.swift'],
      ['modules/nutrition-widget/ios/NutritionSnapshot.swift', 'NutritionSnapshot.swift'],
    ]) fs.copyFileSync(path.join(root, source), path.join(folder, dest));
    fs.copyFileSync(path.join(root, 'modules/nutrition-widget/ios/PrivacyInfo.xcprivacy'), path.join(folder, 'PrivacyInfo.xcprivacy'));
    const assets = path.join(folder, 'Assets.xcassets');
    const logo = path.join(assets, 'BrandLogo.imageset');
    fs.mkdirSync(logo, { recursive: true });
    fs.copyFileSync(path.join(root, 'assets/images/icon_resized.png'), path.join(logo, 'logo.png'));
    fs.writeFileSync(path.join(assets, 'Contents.json'), JSON.stringify({ info: { version: 1, author: 'xcode' } }));
    fs.writeFileSync(path.join(logo, 'Contents.json'), JSON.stringify({ images: [{ filename: 'logo.png', idiom: 'universal' }], properties: { 'template-rendering-intent': 'original' }, info: { version: 1, author: 'xcode' } }));
    fs.writeFileSync(path.join(folder, 'Info.plist'), plist.build({
      CFBundleDisplayName: 'SpiceStrong', CFBundleName: '$(PRODUCT_NAME)', CFBundleIdentifier: '$(PRODUCT_BUNDLE_IDENTIFIER)',
      CFBundleExecutable: '$(EXECUTABLE_NAME)', CFBundlePackageType: 'XPC!',
      CFBundleShortVersionString: '$(MARKETING_VERSION)', CFBundleVersion: '$(CURRENT_PROJECT_VERSION)',
      NSExtension: { NSExtensionPointIdentifier: 'com.apple.widgetkit-extension' },
    }));
    fs.writeFileSync(path.join(folder, `${TARGET}.entitlements`), plist.build({ 'com.apple.security.application-groups': [GROUP] }));
    let target = project.pbxTargetByName(TARGET);
    if (!target) {
      project.hash.project.objects.PBXTargetDependency ||= {};
      project.hash.project.objects.PBXContainerItemProxy ||= {};
      const created = project.addTarget(TARGET, 'app_extension', TARGET, `${cfg.ios.bundleIdentifier}.widgets`);
      target = created.pbxNativeTarget;
      project.addBuildPhase([`${TARGET}/SpiceStrongWidgets.swift`, `${TARGET}/NutritionSnapshot.swift`], 'PBXSourcesBuildPhase', 'Sources', created.uuid);
      project.addBuildPhase([`${TARGET}/Assets.xcassets`, `${TARGET}/PrivacyInfo.xcprivacy`], 'PBXResourcesBuildPhase', 'Resources', created.uuid);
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
        SWIFT_VERSION: '5.0', IPHONEOS_DEPLOYMENT_TARGET: '16.2', TARGETED_DEVICE_FAMILY: '"1,2"',
        APPLICATION_EXTENSION_API_ONLY: 'YES', GENERATE_INFOPLIST_FILE: 'NO',
        MARKETING_VERSION: mainSettings.MARKETING_VERSION || cfg.version || '1.0.0',
        CURRENT_PROJECT_VERSION: mainSettings.CURRENT_PROJECT_VERSION || cfg.ios.buildNumber || '1',
        CODE_SIGN_STYLE: 'Automatic', SWIFT_EMIT_LOC_STRINGS: 'YES',
      });
      if (mainSettings.DEVELOPMENT_TEAM) settings.DEVELOPMENT_TEAM = mainSettings.DEVELOPMENT_TEAM;
    }
    return cfg;
  });
};
