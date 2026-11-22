# Development APK — 11 November 2026

The owner requested an Android APK containing the shared map-store fix, for
upload to cPanel File Manager only. The original production signing key is on
another laptop. The owner then explicitly selected the Development APK and
deferred production signing.

The manual `android-development-apk.yml` workflow builds the existing debug
variant: **PineVela Development**, package **app.pinevela.mobile.debug**. It uses
the existing production API and authorization, with a separate test signature
and app identity. It does not update the production Android installation.
No Firebase client configuration or production signing key is injected.

The build checks TypeScript/mobile regressions and native Java policies, then
verifies the actual APK signature, ZIP alignment, application identity, SDK
levels and every bundled frontend file against the fresh mobile build. The map
fix commit must be an ancestor of the exact built source. Artifact metadata
records source, file size, SHA-256 and certificate fingerprint. Real-device and
account acceptance remain owner testing.

The package also includes the subsequently requested dark support-header and
resident-scroll corrections. Browser and native fixture coverage is described
in [portal chrome](portal-chrome-2026-11-11.md).

Only the verified APK is to be uploaded as a file in the owner's cPanel home
download folder, without overwriting files, installing it, applying it to the
website, extracting it or restarting the app. The final build and upload
verification are recorded after completion.

References: [Android APK signature verification](https://developer.android.com/tools/apksigner),
[Android ZIP alignment verification](https://developer.android.com/tools/zipalign).

## Completed delivery — 12 November 2026

[Android run 43217928696](https://github.com/Andyheller2k/pinevela-ios/actions/runs/43217928696)
passed for source `391755296f82e862b69db92d903dedc486f0e3db`: 68 browser scenarios,
47 mobile tests, 18 theme tests, 10 native Java tests and 171 bundled-asset hashes.
Signature, 16 KiB ZIP alignment, APK identity and actual SDK levels passed.

APK: `PineVela-Development-39175529-e8d31ab3.apk`, 12,918,338 bytes, SHA-256
`e8d31ab333bc3af8d4ac34e9173586d617400347eb35d6b7e0bef549fd60a798`.
A verified convenience copy is `/Users/oniko/Downloads/PineVela-Development.apk`.
The APK was uploaded only as a file into cPanel home folder `pinevela-downloads`.
Its stored file size and independently downloaded SHA-256 match. No APK was
installed, extracted or applied. This is the separate Development app with a
test signature; production signing and real-device/account acceptance remain pending.
The website UI update was separately approved and published with a backup.
