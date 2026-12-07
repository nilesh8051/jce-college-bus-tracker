<#
.SYNOPSIS
  Generates a single Android release signing keystore for the JCE Bus Tracker ecosystem.
.DESCRIPTION
  Run this once on your machine (requires Java JDK 17+ `keytool`).
  Keep the generated keystore file and passwords safe and NEVER commit them to Git.
#>
param(
  [string]$OutDir = "keystore",
  [string]$KeystoreName = "jce-release.keystore",
  [string]$Alias = "jce-transit-key"
)

$ErrorActionPreference = "Stop"

if (-not (Get-Command keytool -ErrorAction SilentlyContinue)) {
  Write-Error "Java 'keytool' not found. Install JDK 17 (e.g. Eclipse Adoptium Temurin 17) and add it to PATH."
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$keystorePath = Join-Path (Resolve-Path $OutDir) $KeystoreName

if (Test-Path $keystorePath) {
  Write-Warning "Keystore already exists at: $keystorePath"
  exit 0
}

Write-Host "Generating RSA 2048-bit release keystore at $keystorePath ..." -ForegroundColor Cyan
keytool -genkeypair -v -storetype PKCS12 -keystore $keystorePath -alias $Alias -keyalg RSA -keysize 2048 -validity 10000

Write-Host ""
Write-Host "Keystore created! Next, create a 'keystore.properties' file in the repo root (already gitignored):" -ForegroundColor Green
Write-Host "storeFile=$keystorePath"
Write-Host "keyAlias=$Alias"
Write-Host "storePassword=<YOUR_STORE_PASSWORD>"
Write-Host "keyPassword=<YOUR_KEY_PASSWORD>"
