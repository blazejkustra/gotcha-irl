const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'ios/*', 'android/*', 'worker/*', 'scripts/*', '.verification/*', '.expo/*'],
  },
  {
    files: ['src/**/*.{ts,tsx}', 'shared/**/*.ts'],
    rules: {
      'no-console': 'error',
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
]);
