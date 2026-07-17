const { withProjectBuildGradle } = require('@expo/config-plugins');

module.exports = function withNotifeeAndroidFix(config) {
  return withProjectBuildGradle(config, (config) => {
    let buildGradle = config.modResults.contents;

    // Define the custom maven repository inject code
    const injectCode = `
    maven {
      // Android SDK is installed locally inside node_modules/@notifee/react-native/android/libs
      def findNodeModulePath(File baseDir, String packageName) {
        def basePath = baseDir.toPath().normalize()
        while (basePath) {
          def candidatePath = java.nio.file.Paths.get(basePath.toString(), "node_modules", packageName)
          if (candidatePath.toFile().exists()) {
            return candidatePath.toString()
          }
          basePath = basePath.getParent()
        }
        return null
      }
      def notifeeDir = findNodeModulePath(rootDir, "@notifee/react-native") ?: "$rootDir/../node_modules/@notifee/react-native"
      url "$notifeeDir/android/libs"
    }
`;

    if (buildGradle.includes('@notifee/react-native')) {
      return config;
    }

    // Insert the maven repository inside allprojects.repositories block
    const allprojectsRegex = /allprojects\s*\{\s*repositories\s*\{/;
    if (allprojectsRegex.test(buildGradle)) {
      buildGradle = buildGradle.replace(
        allprojectsRegex,
        `allprojects {\n  repositories {\n${injectCode}`
      );
    }

    config.modResults.contents = buildGradle;
    return config;
  });
};
