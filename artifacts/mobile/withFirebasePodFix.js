const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

module.exports = function withFirebasePodFix(config) {
  return withDangerousMod(config, [
    'ios',
    async (config) => {
      const file = path.join(config.modRequest.platformProjectRoot, 'Podfile');
      let contents = await fs.promises.readFile(file, 'utf8');

      const hook = `
  installer.pods_project.targets.each do |target|
    if ['RNFBApp', 'RNFBAuth', 'RNFBCrashlytics', 'RNFBAnalytics', 'RNFBMessaging'].include?(target.name)
      target.build_configurations.each do |config|
        config.build_settings['CLANG_ALLOW_NON_MODULAR_INCLUDES_IN_FRAMEWORK_MODULES'] = 'YES'
        config.build_settings['DEFINES_MODULE'] = 'NO'
      end
    end
  end
`;

      if (contents.includes('CLANG_ALLOW_NON_MODULAR_INCLUDES_IN_FRAMEWORK_MODULES')) {
        return config;
      }

      contents = contents.replace(
        /post_install do \|installer\|/,
        `post_install do |installer|\n${hook}`
      );

      await fs.promises.writeFile(file, contents);
      return config;
    },
  ]);
};
