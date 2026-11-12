const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);
// React Native and WebRTC depend on different major versions of event-target-shim.
config.resolver.resolveRequest = (context, name, platform) => {
  if ((name === 'event-target-shim' || name === 'event-target-shim/index') && context.originModulePath.split(path.sep).includes('react-native-webrtc')) {
    return { type: 'sourceFile', filePath: require.resolve('event-target-shim', { paths: [path.dirname(context.originModulePath)] }) };
  }
  return context.resolveRequest(context, name, platform);
};
module.exports = config;
