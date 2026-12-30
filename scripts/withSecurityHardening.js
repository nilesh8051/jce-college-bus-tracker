const { withAndroidManifest } = require('@expo/config-plugins');

/**
 * Applies Android release security hardening across Student, Driver, and Admin apps:
 * disables automatic cloud/ADB app data backups and disables cleartext HTTP traffic.
 */
function withSecurityHardening(config) {
  return withAndroidManifest(config, (mod) => {
    const app = mod.modResults.manifest?.application?.[0];
    if (app && app.$) {
      app.$['android:allowBackup'] = 'false';
      app.$['android:usesCleartextTraffic'] = 'false';
    }
    return mod;
  });
}

module.exports = withSecurityHardening;
