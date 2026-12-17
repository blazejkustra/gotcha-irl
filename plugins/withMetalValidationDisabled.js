const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

function disableGpuValidation(schemeXml) {
  if (schemeXml.includes('enableGPUValidationMode')) {
    return schemeXml.replace(/enableGPUValidationMode\s*=\s*"\d+"/, 'enableGPUValidationMode = "1"');
  }
  return schemeXml.replace('<LaunchAction', '<LaunchAction\n      enableGPUValidationMode = "1"');
}

function schemePaths(iosRoot) {
  return fs
    .readdirSync(iosRoot)
    .filter((entry) => entry.endsWith('.xcodeproj'))
    .map((project) => path.join(iosRoot, project, 'xcshareddata', 'xcschemes'))
    .filter((dir) => fs.existsSync(dir))
    .flatMap((dir) =>
      fs
        .readdirSync(dir)
        .filter((file) => file.endsWith('.xcscheme'))
        .map((file) => path.join(dir, file)),
    );
}

module.exports = function withMetalValidationDisabled(config) {
  return withDangerousMod(config, [
    'ios',
    (modConfig) => {
      for (const schemePath of schemePaths(modConfig.modRequest.platformProjectRoot)) {
        const xml = fs.readFileSync(schemePath, 'utf8');
        fs.writeFileSync(schemePath, disableGpuValidation(xml));
      }
      return modConfig;
    },
  ]);
};
