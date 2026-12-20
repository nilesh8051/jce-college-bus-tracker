const fs = require('fs');
const path = require('path');

/**
 * Prepares an app's package.json for a native Dev-Client APK build ONLY when
 * building the development profile (JCE_USE_METRO=1 or EAS_BUILD_PROFILE=development).
 * Production and release builds leave expo-dev-client strictly excluded.
 */
const isDevBuild =
  process.env.JCE_USE_METRO === '1' ||
  process.env.EAS_BUILD_PROFILE === 'development';

if (!isDevBuild) {
  console.log('[JCE] Production/standalone mode: keeping expo-dev-client excluded from APK.');
  process.exit(0);
}

const root = path.resolve(__dirname, '..');
const apps = ['student', 'driver', 'admin'];

for (const app of apps) {
  const pkgPath = path.join(root, 'apps', app, 'package.json');
  if (!fs.existsSync(pkgPath)) continue;
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const devVer = pkg.devDependencies?.['expo-dev-client'] || '~5.0.20';

  pkg.dependencies = pkg.dependencies || {};
  pkg.dependencies['expo-dev-client'] = devVer;

  if (pkg.expo && pkg.expo.autolinking) {
    delete pkg.expo.autolinking.exclude;
    if (Object.keys(pkg.expo.autolinking).length === 0) {
      delete pkg.expo.autolinking;
    }
    if (Object.keys(pkg.expo).length === 0) {
      delete pkg.expo;
    }
  }

  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  console.log(`[JCE] Enabled expo-dev-client autolinking in apps/${app}/package.json`);
}
