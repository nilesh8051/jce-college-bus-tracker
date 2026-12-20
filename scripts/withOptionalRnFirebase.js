const fs = require('fs');
const path = require('path');
const {
  withDangerousMod,
  withProjectBuildGradle,
  withAppBuildGradle,
} = require('@expo/config-plugins');

/**
 * Conditionally wires google-services.json and com.google.gms.google-services
 * into Android builds when google-services.json is placed in the app folder,
 * while letting CI prebuilds without the secret file succeed cleanly.
 */
function withOptionalRnFirebase(config) {
  let hasGoogleServices = false;

  config = withDangerousMod(config, [
    'android',
    async (mod) => {
      const src = path.join(mod.modRequest.projectRoot, 'google-services.json');
      const dest = path.join(
        mod.modRequest.platformProjectRoot,
        'app',
        'google-services.json'
      );
      if (fs.existsSync(src)) {
        hasGoogleServices = true;
        fs.copyFileSync(src, dest);
      }
      return mod;
    },
  ]);

  config = withProjectBuildGradle(config, (mod) => {
    const src = path.join(mod.modRequest.projectRoot, 'google-services.json');
    if ((hasGoogleServices || fs.existsSync(src)) && mod.modResults.language === 'groovy') {
      if (!mod.modResults.contents.includes('com.google.gms:google-services')) {
        mod.modResults.contents = mod.modResults.contents.replace(
          /dependencies\s*\{/,
          'dependencies {\n        classpath("com.google.gms:google-services:4.4.2")'
        );
      }
    }
    return mod;
  });

  config = withAppBuildGradle(config, (mod) => {
    const src = path.join(mod.modRequest.projectRoot, 'google-services.json');
    if ((hasGoogleServices || fs.existsSync(src)) && mod.modResults.language === 'groovy') {
      if (!mod.modResults.contents.includes('com.google.gms.google-services')) {
        mod.modResults.contents += '\napply plugin: "com.google.gms.google-services"\n';
      }
    }
    return mod;
  });

  return config;
}

module.exports = withOptionalRnFirebase;
