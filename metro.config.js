const { getDefaultConfig } = require('expo/metro-config');
const { getBundleModeMetroConfig } = require('react-native-worklets/bundleMode');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('spz', 'ply', 'wav', 'md');

module.exports = getBundleModeMetroConfig(config);
