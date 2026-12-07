# APK Build, Release Signing & Android Installation Guide (₹0 Cost)

You have **two completely free ways** to generate installable `.apk` files for **JCE Bus Tracker (Student)**, **JCE Driver**, and **JCE Fleet Admin**:

- **Option A (Easiest for Beginners — Zero Local Android Studio Needed):** Build APKs in the cloud using **GitHub Actions Free** (2,000 free minutes/month).
- **Option B (Local Machine):** Build APKs directly on your Windows PC using **JDK 17 + Android SDK + Gradle**.

> All 3 apps use **separate Android Package IDs** (`com.jce.bustracker.student`, `com.jce.bustracker.driver`, `com.jce.bustracker.admin`), so you can install all 3 side-by-side on the same Android phone for testing.

---

## Option A: Free Cloud APK Build via GitHub Actions

1. Push the `feat/native-ecosystem` branch to your GitHub repository:
   ```powershell
   git push -u origin feat/native-ecosystem
   ```
2. Open your repository on GitHub → click the **Actions** tab.
3. Select **Build JCE Android APKs (Free CI)** (`.github/workflows/android-apks.yml`).
4. Click **Run workflow**:
   - Choose `app`: `all` (or `student`, `driver`, `admin`).
   - Choose `build_type`: `debug` (installs directly on any Android phone without needing keystore secrets yet!) or `release` (requires the 4 GitHub Secrets below).
5. Wait ~8–12 minutes for the build to turn green, then scroll to **Artifacts** and download:
   - `jce-student-debug-apk`
   - `jce-driver-debug-apk`
   - `jce-admin-debug-apk`

---

## Option B: Local Windows Gradle APK Build

### 1. One-Time Prerequisites (Free)
1. **Install JDK 17:** Download **Eclipse Adoptium Temurin JDK 17 (Windows x64 `.msi`)** and ensure `java -version` works.
2. **Install Android Studio** (or Android Command-Line Tools):
   - Open Android Studio → **More Actions → SDK Manager** → install **Android 14 (API 34)** or **Android 15 (API 35)** SDK Platform + **Android SDK Build-Tools** + **Platform-Tools (`adb`)**.
3. **Set `ANDROID_HOME` Environment Variable:**
   - Set User variable `ANDROID_HOME` = `C:\Users\<YOUR_USER>\AppData\Local\Android\Sdk`.
   - Add `%ANDROID_HOME%\platform-tools` to your `Path`.

### 2. Generate a Release Signing Keystore (Once)
Run from the workspace root:
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\generate-release-keystore.ps1
```
Then create `keystore.properties` in the workspace root (already ignored by `.gitignore`) with the values printed by the script:
```properties
storeFile=C:/Users/.../keystore/jce-release.keystore
keyAlias=jce-transit-key
storePassword=YOUR_STORE_PASSWORD
keyPassword=YOUR_KEY_PASSWORD
```
> **Never commit `.keystore` or `keystore.properties` to Git.** If you also want GitHub Actions to build signed `release` APKs, base64-encode `jce-release.keystore` (`[Convert]::ToBase64String([IO.File]::ReadAllBytes("keystore\jce-release.keystore"))`) and add GitHub Repository Secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_STORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.

### 3. Build All 3 APKs Locally
- **Debug APKs (quickest for device testing):**
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\scripts\build-android-apks.ps1 -App all -BuildType debug
  ```
- **Signed Release APKs (for campus distribution):**
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\scripts\build-android-apks.ps1 -App all -BuildType release
  ```
Generated APKs are copied to `builds/apks/`:
- `builds/apks/jce-student-debug.apk` (or `-release.apk`)
- `builds/apks/jce-driver-debug.apk` (or `-release.apk`)
- `builds/apks/jce-admin-debug.apk` (or `-release.apk`)

---

## Installing APKs on Physical Android Phones

### Method 1: Direct APK File Install (No PC Needed)
1. Send `jce-student-*.apk` / `jce-driver-*.apk` / `jce-admin-*.apk` to the phone (USB transfer, Google Drive, or WhatsApp Document).
2. Tap the `.apk` file on Android.
3. If prompted, enable **Allow from this source** ("Install unknown apps"), then tap **Install**.

### Method 2: USB Install via ADB (Fastest for Developers)
1. On the Android phone: **Settings → About phone → tap Build number 7 times** → **Developer options → enable USB Debugging**.
2. Connect phone via USB and run:
   ```powershell
   adb install -r builds\apks\jce-student-debug.apk
   adb install -r builds\apks\jce-driver-debug.apk
   adb install -r builds\apks\jce-admin-debug.apk
   ```
