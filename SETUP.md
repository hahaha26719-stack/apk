# Ohr Temimim: setup from scratch

Server address used everywhere: **http://192.168.1.47:8000**
Give the Pi that address as a fixed IP (static lease in your router, or a static IP on the Pi).

## A. New Pi (the server)

```bash
sudo apt update && sudo apt install -y git python3 python3-venv
git clone https://github.com/hahaha26719-stack/apk.git
cd apk/server
sudo bash deploy/install.sh        # venv + deps + systemd service, starts on boot, port 8000
nano .env                          # set DEFAULT_ADMIN_PASSWORD, then:
sudo systemctl restart ohr-temimim
```
The admin password in `.env` only applies on first start. If the database already exists, delete `ohr_temimim.db` first or change the password in the admin panel under Admin Users.

Check: open http://192.168.1.47:8000 from another device. Log in as `admin`.
Optional demo data: `.venv/bin/python seed_demo.py`.

## B. New PC (builds the APK, Windows)

Install, in this order:
1. **Git** (https://git-scm.com) and **Node.js LTS** (https://nodejs.org).
2. **Android Studio** (https://developer.android.com/studio). Open it once, let it install the SDK, and in SDK Manager install **Android SDK Platform 34**.
3. Use Android Studio's JDK 17 for Gradle. In a Command Prompt:
   ```bat
   setx JAVA_HOME "C:\Program Files\Android\Android Studio\jbr"
   ```
   Close and reopen the Command Prompt afterwards. Do not use JDK 21 or newer.

Build:
```bat
git clone https://github.com/hahaha26719-stack/apk.git
cd apk\mobile
npm install
echo sdk.dir=C:\\Users\\%USERNAME%\\AppData\\Local\\Android\\Sdk> android\local.properties
cd android
gradlew.bat assembleRelease
```
APK: `mobile\android\app\build\outputs\apk\release\app-release.apk`

## C. Kiosk tablet (the device students use)

Basic install: copy the APK to the tablet and install it. Open the app once. It runs full screen and asks to pin the screen; accept.

True kiosk (recommended): make the app Device Owner. This gives lock-task mode with no prompts, silent auto-updates, and reliable launch on boot.
1. Factory reset the tablet. Skip adding a Google account during setup.
2. Turn on Developer options, then USB debugging. Connect it to the PC.
3. Install the APK: `adb install app-release.apk`
4. Run: `adb shell dpm set-device-owner com.ohrtemimim.attendance/.KioskAdminReceiver`
5. Reboot. The app starts on boot and stays locked in the foreground.

To undo kiosk mode later, factory reset the tablet, or call `dpm remove-active-admin` (works only on debuggable builds).

Without Device Owner, Android 10+ may block the app from opening itself on boot unless you grant **Display over other apps** to it in Settings.

## D. Auto-updates

1. Raise `versionCode` (and `versionName`) in `mobile/android/app/build.gradle`.
2. Build the APK again (section B).
3. In the admin panel open **App Update**, enter the same version code, upload `app-release.apk`.

Each kiosk checks the server whenever the app opens and installs a higher version. With Device Owner this is silent. Without it, Android shows an install confirmation, and "Install unknown apps" must be allowed for the app.

The first APK (versionCode 1) must be installed by hand. Every later one can go through the admin panel.

## Notes
- The app uses plain HTTP on your LAN. Cleartext traffic is enabled in the manifest for that reason.
- If you change the server address, edit both `mobile/src/config.js` and `mobile/android/app/src/main/res/values/server.xml`, then rebuild.
- Android code in this guide has not been compiled by me. Build it once and report any errors.
