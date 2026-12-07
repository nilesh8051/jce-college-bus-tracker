<#
.SYNOPSIS
  Builds installable Android APKs for JCE Student, Driver, and Admin apps locally via Gradle.
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\build-android-apks.ps1 -App all -BuildType debug
  powershell -ExecutionPolicy Bypass -File .\scripts\build-android-apks.ps1 -App driver -BuildType release
#>
param(
  [ValidateSet("all", "student", "driver", "admin")]
  [string]$App = "all",
  [ValidateSet("debug", "release")]
  [string]$BuildType = "debug",
  [switch]$SkipPrebuild
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$OutDir = Join-Path $RepoRoot "builds\apks"
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

# Check prerequisites
if (-not (Get-Command java -ErrorAction SilentlyContinue)) {
  Write-Error "Java JDK 17 not found on PATH. Install Eclipse Adoptium JDK 17 first. See documentation/05-apk-build-signing-install-guide.md"
}
if (-not $env:ANDROID_HOME -and -not $env:ANDROID_SDK_ROOT) {
  $defaultSdk = Join-Path $env:LOCALAPPDATA "Android\Sdk"
  if (Test-Path $defaultSdk) {
    $env:ANDROID_HOME = $defaultSdk
    Write-Host "Using detected Android SDK at $defaultSdk" -ForegroundColor Yellow
  } else {
    Write-Error "ANDROID_HOME is not set and $defaultSdk was not found. Install Android Studio / Android SDK first."
  }
}

$Targets = if ($App -eq "all") { @("student", "driver", "admin") } else { @($App) }
$KeystorePropsPath = Join-Path $RepoRoot "keystore.properties"

if ($BuildType -eq "release" -and -not (Test-Path $KeystorePropsPath)) {
  Write-Error "Release build requested, but keystore.properties was not found in repo root. Run scripts/generate-release-keystore.ps1 first or use -BuildType debug."
}

foreach ($appName in $Targets) {
  $appDir = Join-Path $RepoRoot "apps\$appName"
  Write-Host "`n=== Building JCE $appName ($BuildType) ===" -ForegroundColor Cyan

  Push-Location $appDir
  try {
    if (-not $SkipPrebuild) {
      Write-Host "Running expo prebuild --platform android ..."
      & npx.cmd expo prebuild --platform android --clean
      if ($LASTEXITCODE -ne 0) { throw "Expo prebuild failed for $appName" }
    }

    $androidDir = Join-Path $appDir "android"
    if ($BuildType -eq "release") {
      Copy-Item $KeystorePropsPath (Join-Path $androidDir "keystore.properties") -Force
      & node (Join-Path $RepoRoot "scripts\apply-release-signing.js") $androidDir
      if ($LASTEXITCODE -ne 0) { throw "Failed to configure release signing for $appName" }
    }

    Push-Location $androidDir
    try {
      $task = if ($BuildType -eq "release") { "assembleRelease" } else { "assembleDebug" }
      & .\gradlew.bat $task --no-daemon
      if ($LASTEXITCODE -ne 0) { throw "Gradle $task failed for $appName" }

      $apkSource = if ($BuildType -eq "release") {
        Join-Path $androidDir "app\build\outputs\apk\release\app-release.apk"
      } else {
        Join-Path $androidDir "app\build\outputs\apk\debug\app-debug.apk"
      }

      if (-not (Test-Path $apkSource)) {
        throw "Expected APK not found at $apkSource"
      }

      $destApk = Join-Path $OutDir "jce-$appName-$BuildType.apk"
      Copy-Item $apkSource $destApk -Force
      Write-Host "APK Ready: $destApk" -ForegroundColor Green
    } finally {
      Pop-Location
    }
  } finally {
    Pop-Location
  }
}
