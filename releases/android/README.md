# Saved PineVela Android builds

These APKs are intentionally stored inside the project so `/tmp/` cleanup does
not erase them. APK binaries are ignored by Git; keep this directory when
copying or backing up the project.

## Latest signed APK

[PineVela 1.0, build 11](pinevela-1.0-build-11-20261201.apk) includes larger
Marketplace item photos, approved discount badges and prices, full-width
swipeable service cards, and published cover photo reuse in seller discounts.
The signing certificate matches build 10. APK integrity, bundled assets,
11 Android unit tests, and 47 mobile tests passed.
[Verification details](pinevela-release-20261201-build-11.json)

## Previous signed APKs

[PineVela 1.0, build 10](pinevela-1.0-build-10-20261130.apk) includes the compact
landing catalogue, map pins for item publishing, combined offer submissions,
and early seller plan prompts. It also includes the pinned Market and
Residences search bars, the Nearby map help dialog, and the compact retry
notice. The signing certificate matches build 9. APK integrity, bundled
assets, 11 Android unit tests, and 47 mobile tests passed.
[Verification details](pinevela-release-20261130-build-10.json)

[PineVela 1.0, build 9](pinevela-1.0-build-9-20261130.apk) includes the compact
mobile Market toolbar, smaller colored category pills, and glass icon styling
inside the mobile manager, resident, staff, admin, merchant, and verification
pages. The release certificate matches build 8. Signature, 16 KiB alignment,
bundled assets, 11 Android unit tests, and 47 mobile tests passed.
[Verification details](pinevela-release-20261130-build-9.json)

[PineVela 1.0, build 6](pinevela-1.0-build-6-20261129.apk) includes the CTO
support and platform announcement controls and removes the Repairs tab from
administrator workspaces. The signing certificate matches the previous release.
The APK passed signature, 16 KiB alignment and bundled-asset checks, 11 Android
unit tests and 47 mobile-flow tests.
[Verification details](pinevela-release-20261129-build-6.json)

[PineVela 1.0, November 27](pinevela-1.0-production-candidate-20261127.apk)
includes the redesigned launcher icon, launch screen and in-app branding.
The APK passed signature, 16 KiB alignment and bundled-asset checks.
[Android bundle](pinevela-1.0-production-candidate-20261127.aab) ·
[Artifact checksums](pinevela-release-20261127.json)

[PineVela 1.0, build 4](pinevela-1.0-build-4-20261125.apk) includes the themed
More menu, compact admin residence cards and account deletion. It uses the same
package and release certificate as build 3. Signature, 16 KiB alignment,
bundled files, 11 Java unit tests and 47 mobile-flow tests passed.
[Verification details](pinevela-release-20261125.json)

[PineVela 1.0, build 3](pinevela-1.0-build-3-20261124.apk) includes the manager
room-key actions and sign-in continuation, plus the shared desktop sidebar.
It uses the same package and signing certificate as build 2. The APK signature,
16 KiB alignment, bundled assets and 11 Java unit tests passed.
[Verification details](pinevela-release-20261124.json)

[PineVela 1.0, build 2](pinevela-1.0-build-2-20261119.apk) was built on 19 November
2026. It includes the current marketplace pages, catalog pagination and the
consolidated account-update flow. It uses the same `app.pinevela.mobile` package
and signing certificate as the 18 November marketplace APK. Android 7.0 (API 24)
or later is required.

The APK signature, 16 KiB alignment and bundled web files passed validation.
The 11 Java unit tests and 47 mobile-flow tests passed. Phone runtime, Google
sign-in and push delivery still need device verification. The new catalog API
awaits the web server rollout. Installed apps can use the current server's
legacy catalog responses during the rollout.

## Earlier development APKs

- `pinevela-android-screen-fit-20261101.apk` — shared status/cutout/
  navigation containment, direct Google account chooser and centered profile
  confirmation. Apply the companion hosting ZIP for the Google handoff update.
- **Previous:** `pinevela-catalog-image-cache-20261031.apk` — retained Market/Residences
  photos, a bounded public-photo disk cache and unchanged private-photo protection.
- **Previous:** `pinevela-seller-subscriptions-20261031.apk` — the approved seller
  plan comparison, live admin prices, Light/Dark actions and Pro renewal state.
- **Previous:** `pinevela-mobile-ui-update-20261031.apk` — compact market/seller
  cards, collapsible purchases, scrolling notification filters and consistent
  page/navigation colours. Become a Merchant stays gold in both themes.
- **Previous:** `pinevela-seller-update-20261030.apk` — seller themes, publishing
  draft preservation, photo loading, store location/phone validation and an
  explicit unfinished-signup notice with inline OTP errors.
- **Previous:** `pinevela-appearance-update-20261030.apk` — theme icon colours,
  consistent logo/wordmark, onboarding colours and in-app Contact Support.
- **Previous:** `pinevela-mobile-welcome-20261030.apk` — restored native Welcome,
  glass card/artwork, sliding login/signup switch and compact signup controls.

Device verification for the older builds is in
`docs/verification/android-safe-area-2026-11-01/`. The development APKs in this
section use the same development package and debug signature.

Run `sha256sum -c SHA256SUMS.txt` in this folder to verify the saved files.
Details: [screen fit and Google update](../../docs/android-screen-fit-google-update-2026-11-01.md),
[photo caching update](../../docs/catalog-image-cache-update-2026-10-31.md),
[subscription update](../../docs/seller-subscriptions-update-2026-10-31.md),
[mobile UI update](../../docs/mobile-ui-update-2026-10-31.md),
[seller update](../../docs/seller-market-update-2026-10-30.md) and
[appearance update](../../docs/appearance-consistency-update-2026-10-30.md).
