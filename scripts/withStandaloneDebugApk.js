const {
  withAppBuildGradle,
  withMainApplication,
} = require('@expo/config-plugins');

/**
 * Ensures `assembleDebug` APKs bundle the Hermes JS bundle inside the APK
 * (`debuggableVariants = []`) and boot directly from the embedded bundle
 * (`getUseDeveloperSupport(): Boolean = false`) instead of hanging on Metro
 * localhost:8081 when installed standalone on physical Android phones.
 *
 * Set JCE_USE_METRO=1 if you explicitly want a live-reload Metro dev client.
 */
function withStandaloneDebugApk(config) {
  if (process.env.JCE_USE_METRO === '1') {
    try {
      const withDevClient = require('expo-dev-client/app.plugin');
      return withDevClient(config);
    } catch {
      return config;
    }
  }

  config = withAppBuildGradle(config, (mod) => {
    if (mod.modResults.language === 'groovy') {
      let contents = mod.modResults.contents;
      if (!contents.includes('debuggableVariants = []')) {
        contents = contents.replace(
          /react\s*\{/,
          'react {\n    debuggableVariants = []'
        );
        mod.modResults.contents = contents;
      }
    }
    return mod;
  });

  config = withMainApplication(config, (mod) => {
    let contents = mod.modResults.contents;
    contents = contents.replace(
      /override fun getUseDeveloperSupport\(\): Boolean = BuildConfig\.DEBUG/g,
      'override fun getUseDeveloperSupport(): Boolean = false'
    );
    mod.modResults.contents = contents;
    return mod;
  });

  return config;
}

module.exports = withStandaloneDebugApk;
