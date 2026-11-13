Pod::Spec.new do |s|
  s.name = 'NutritionWidget'
  s.version = '1.0.0'
  s.summary = 'SpiceStrong nutrition widgets and Live Activities'
  s.description = s.summary
  s.license = { :type => 'MIT' }
  s.author = 'SpiceStrong'
  s.homepage = 'https://www.spicestrong.app'
  s.platform = :ios, '15.1'
  s.source = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.dependency 'JitsiWebRTC'
  s.frameworks = 'HealthKit'
  s.source_files = '*.swift'
  s.resource_bundles = { 'NutritionWidgetPrivacy' => ['PrivacyInfo.xcprivacy'] }
  s.swift_version = '5.0'
end
