// Local Expo config plugin:
// Cap CMake object file path length on Windows so Ninja does not exceed the
// 260-character MAX_PATH limit when building React Native autolinked codegen targets.
const { withAppBuildGradle } = require("@expo/config-plugins");

const WINDOWS_CMAKE_BLOCK = `        if (System.getProperty("os.name").toLowerCase(java.util.Locale.ROOT).contains("win")) {
            externalNativeBuild {
                cmake {
                    arguments "-DCMAKE_OBJECT_PATH_MAX=220"
                }
            }
        }`;

function withWindowsCmakePathFix(config) {
  return withAppBuildGradle(config, (modConfig) => {
    if (modConfig.modResults.language !== "groovy") {
      return modConfig;
    }

    const contents = modConfig.modResults.contents;
    if (contents.includes("CMAKE_OBJECT_PATH_MAX")) {
      return modConfig;
    }

    const releaseLevelAnchor =
      /(buildConfigField\s+"String",\s+"REACT_NATIVE_RELEASE_LEVEL"[^\r\n]*)/;
    if (releaseLevelAnchor.test(contents)) {
      modConfig.modResults.contents = contents.replace(
        releaseLevelAnchor,
        `$1\n\n${WINDOWS_CMAKE_BLOCK}`,
      );
      return modConfig;
    }

    const defaultConfigAnchor = /(defaultConfig\s*\{)/;
    if (defaultConfigAnchor.test(contents)) {
      modConfig.modResults.contents = contents.replace(
        defaultConfigAnchor,
        `$1\n${WINDOWS_CMAKE_BLOCK}`,
      );
    }

    return modConfig;
  });
}

module.exports = withWindowsCmakePathFix;
