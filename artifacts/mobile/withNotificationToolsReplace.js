const { withAndroidManifest } = require('@expo/config-plugins');

module.exports = function withNotificationToolsReplace(config) {
  return withAndroidManifest(config, (config) => {
    const androidManifest = config.modResults;

    // Ensure the tools namespace is present
    if (!androidManifest.manifest.$['xmlns:tools']) {
      androidManifest.manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    }

    const application = androidManifest.manifest.application[0];
    if (!application['meta-data']) {
      application['meta-data'] = [];
    }

    // Locate and update the default_notification_color meta-data
    const metaDataKey = 'com.google.firebase.messaging.default_notification_color';
    let metaData = application['meta-data'].find(
      (item) => item['$']['android:name'] === metaDataKey
    );

    if (metaData) {
      metaData['$']['tools:replace'] = 'android:resource';
    } else {
      // If not present, we can just add it
      application['meta-data'].push({
        $: {
          'android:name': metaDataKey,
          'android:resource': '@color/white',
          'tools:replace': 'android:resource'
        }
      });
    }

    return config;
  });
};
