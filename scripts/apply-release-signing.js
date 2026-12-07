/**
 * Injects Gradle release signing into an Expo-generated android/app/build.gradle
 * using keystore.properties in the android/ directory.
 * Usage: node scripts/apply-release-signing.js <path-to-android-dir>
 */
const fs = require('fs');
const path = require('path');

const androidDir = process.argv[2];
if (!androidDir) {
  console.error('Usage: node scripts/apply-release-signing.js <androidDir>');
  process.exit(1);
}

const buildGradlePath = path.join(androidDir, 'app', 'build.gradle');
const propsPath = path.join(androidDir, 'keystore.properties');

if (!fs.existsSync(buildGradlePath)) {
  console.error(`Missing ${buildGradlePath}`);
  process.exit(1);
}
if (!fs.existsSync(propsPath)) {
  console.error(`Missing ${propsPath}`);
  process.exit(1);
}

let gradle = fs.readFileSync(buildGradlePath, 'utf8');

if (!gradle.includes('keystorePropertiesFile')) {
  const header = [
    'def keystorePropertiesFile = rootProject.file("keystore.properties")',
    'def keystoreProperties = new Properties()',
    'if (keystorePropertiesFile.exists()) {',
    '    keystoreProperties.load(new FileInputStream(keystorePropertiesFile))',
    '}',
    '',
  ].join('\n');
  gradle = header + gradle;
}

if (!gradle.includes('signingConfigs {\n        release {') && !gradle.includes('signingConfigs {\r\n        release {')) {
  gradle = gradle.replace(
    /signingConfigs\s*\{/,
    `signingConfigs {
        release {
            if (keystorePropertiesFile.exists()) {
                storeFile file(keystoreProperties['storeFile'])
                storePassword keystoreProperties['storePassword']
                keyAlias keystoreProperties['keyAlias']
                keyPassword keystoreProperties['keyPassword']
            }
        }`
  );
}

// Replace only inside buildTypes.release block
gradle = gradle.replace(
  /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/,
  '$1signingConfig signingConfigs.release'
);

fs.writeFileSync(buildGradlePath, gradle, 'utf8');
console.log(`Configured release signing in ${buildGradlePath}`);
