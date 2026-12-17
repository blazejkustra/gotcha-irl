const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');
const { FileStore } = require('metro-cache');
const { getBundleModeMetroConfig } = require('react-native-worklets/bundleMode');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('spz', 'ply', 'wav', 'md');

// Worklets Bundle Mode writes generated files into node_modules while transforming, so the
// transform cache has to live and be deleted together with node_modules.
config.cacheStores = [new FileStore({ root: path.join(__dirname, 'node_modules', '.cache', 'metro') })];

module.exports = getBundleModeMetroConfig(config);
