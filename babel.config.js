const worklets = {
  bundleMode: true,
  strictGlobal: true,
  importForwarding: {
    moduleNames: ['typegpu', '@typegpu/noise', '@typegpu/color', '@typegpu/kit'],
    relativePaths: ['@typegpu/kit', 'src/render/hosts.ts'],
  },
};

module.exports = function (api) {
  api.cache(true);
  const releasePlugins =
    process.env.NODE_ENV === 'production' ? [['transform-remove-console', { exclude: [] }]] : [];
  return {
    presets: [['babel-preset-expo', { worklets: false, reanimated: false }]],
    plugins: [
      'unplugin-typegpu/babel',
      ...releasePlugins,
      ['react-native-worklets/plugin', worklets],
    ],
  };
};
