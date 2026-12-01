const { withAppBuildGradle } = require('expo/config-plugins');
const path = require('node:path');

const androidBlockPattern = /^android\s*\{\s*$/m;
const previousCmakeArgumentBlock = /\n\s*externalNativeBuild\s*\{\r?\n\s*cmake\s*\{\r?\n\s*arguments "-DCMAKE_OBJECT_PATH_MAX=180"\r?\n\s*\}\r?\n\s*\}/;

module.exports = function withWindowsCmakePathLimit(config) {
  return withAppBuildGradle(config, (modConfig) => {
    let contents = modConfig.modResults.contents.replace(previousCmakeArgumentBlock, '');
    const cmakeBuildStagingDirectory = path.join(path.resolve(__dirname, '..'), '.cxx').replace(/\\/g, '/');
    const buildStagingDirectorySetting = `buildStagingDirectory "${cmakeBuildStagingDirectory}"`;
    const cmakeVersionSetting = 'version "3.31.6"';

    if (contents.includes(buildStagingDirectorySetting)) {
      if (!contents.includes(cmakeVersionSetting)) {
        contents = contents.replace(
          /(^\s*buildStagingDirectory\s+"[^"]+"\s*$)/m,
          `${cmakeVersionSetting}\n$1`,
        );
      }
      modConfig.modResults.contents = contents;
      return modConfig;
    }

    if (!androidBlockPattern.test(contents)) {
      throw new Error('Could not find the Android block for the CMake output directory setting.');
    }

    modConfig.modResults.contents = contents.replace(
      androidBlockPattern,
      `$&\n    externalNativeBuild {\n        cmake {\n            ${cmakeVersionSetting}\n            ${buildStagingDirectorySetting}\n        }\n    }`,
    );
    return modConfig;
  });
};
