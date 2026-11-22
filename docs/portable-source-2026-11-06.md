# PineVela — run this source on another PC

This is a snapshot of the current working source, including the latest changes
that have not been committed to Git. It contains the React/Vite client, Express
backend and workers, shared TypeScript, original images/fonts and their licenses,
public pages, database migrations, Android native source and Gradle wrapper,
package lockfile, and lightweight development/test scripts.

Installed dependencies, compiled builds/APKs, Git history, machine settings,
private credentials, database dumps, uploaded customer data, saved test runs,
screenshots, caches, and earlier release archives are excluded. Small test-source
files and their two small route fixtures are kept; saved test databases are not.
Nothing is deleted from the original project.

## 1. Install prerequisites and extract

Use Node.js 22 or later and npm. Extract the ZIP and open a terminal inside its
`PineVela3` directory. Internet access is needed to install dependencies.

The existing server scripts and private-key permissions assume Linux/macOS.
On Windows, use WSL for the backend rather than changing its security checks.

```bash
npm ci
cp .env.example .env
```

## 2. Restore your private configuration separately

Fill `.env` using the existing project's private configuration. The ZIP contains
the blank `.env.example`, not real credentials. At minimum configure:

- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
- `DATABASE_URL`: that same project's PostgreSQL Session pooler on port 5432.
- `SUPABASE_DB_CA_FILE`: a valid local path to the project's verified CA file.
- `MARKET_ORDER_PIN_KEY_FILE`: a valid local path to the existing 32-byte key.

When connecting to existing data, restore the matching encryption key; generating
a replacement prevents reading that data. On Linux/macOS its file must be readable
only by its owner (`chmod 600`). Update file paths for the new PC. Do not disable
TLS certificate verification or database authorization to make startup pass.

Copy existing private sender configuration separately if you need device push:
`PUSH_FCM_KEY_FILE`, `PUSH_FCM_PROJECT_ID`, and `PUSH_WEB_KEY_FILE`. Firebase
**Android client** configuration is included; the Firebase **service-account**
private key and Web Push signing key are excluded. Paystack, email delivery,
moderation and AI features need their corresponding server-only settings in
`.env`. See `.env.example` and the included feature guides.

This archive is application source, not a database backup. Your accounts,
marketplace listings, properties and uploaded media remain in Supabase. Keep using
the same project to retain them. The migrations are included for schema management;
do not blindly reapply them or run destructive/reset commands on the existing
database. For a fresh independent project follow `docs/migrations/supabase-fresh-start.md`
and the existing reviewed migration workflow.

## 3. Run the web application

```bash
npm run dev
```

Open `http://127.0.0.1:3001`. Local development should use the local origin
configuration described in `.env.example`, rather than a copied production-only
origin/proxy setting. Keep existing Supabase Auth and Google redirect registrations;
additional callback origins need to be configured when appropriate.

To compile and run a production build:

```bash
npm run build
npm start
```

`npm run lint` checks TypeScript. Optional database/browser diagnostics require
their documented isolated test stack and may need newly generated fixtures or
private local metadata; saved verification reports are intentionally absent.

## 4. Build Android, if needed

The included Android project uses JDK 21, Android SDK Platform 36, and the checked-in
Gradle wrapper. Install the Android toolchain on the new PC and set `JAVA_HOME`
and `ANDROID_HOME` for that PC. Do not copy an old `android/local.properties`.

```bash
npm run android:apk
```

This rebuilds the mobile client, runs Capacitor sync to regenerate its assets and
plugin projects, and assembles the development APK at
`android/app/build/outputs/apk/debug/app-debug.apk`. On Linux/macOS, if your ZIP
extractor discarded executable permissions, first run `chmod +x android/gradlew`.

The Android transport currently uses `https://pinevela.app`; it does not connect
to a different PC's localhost automatically. A new PC's Android debug signing key
has a different SHA-1 fingerprint. Register that fingerprint for
`app.pinevela.mobile.debug` in the existing Google project to enable its native
Google sign-in. Private release-signing keys are not included. There is no iOS
Xcode project in this snapshot.

## Archive integrity

`SOURCE-MANIFEST.json` lists payload filenames, sizes and SHA-256 hashes. Its own
hash is excluded from that manifest. A separate SHA-256 file is saved beside the
ZIP. `START-HERE.md` repeats this guide at the extracted project root.
