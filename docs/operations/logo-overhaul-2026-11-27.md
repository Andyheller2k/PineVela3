# PineVela logo overhaul — November 27, 2026

The [vector master](../../assets/branding/pinevela-mark.svg) traces the supplied
PineVela reference. Its exterior and crown gaps are transparent, and the eight
windows and door trim are opaque white. The SVG is 1,169 bytes. Run
`node scripts/build-brand-assets.mjs` to regenerate the web images, store covers
and mobile assets. Launcher images that need a solid canvas have a white
backing. Android and iOS launch marks add a thin edge to the navy V in dark
mode. Notification badges use the silhouette required by the operating system.

The reference was also cleaned using the built-in image editor: retain the
supplied silhouette and colors, strip the background and JPEG texture, and
preserve all eight white windows and the white door trim. The exact vector is
used for delivery so the mark remains sharp at favicon size.

## Website and apps

The website and its API bundle were deployed on November 27. The previous
release is available on the host for rollback. The homepage, favicon, install
manifest, touch icon, notification badge, default store covers and new email
image passed public byte checks. The catalog APIs and signed-out authorization
checks passed after the Node restart. The website still uses its stable
192-pixel favicon URL. Google must recrawl it before search results can show the
new image. [Google’s favicon guidance](https://developers.google.com/search/docs/appearance/favicon-in-search)
Existing saved web apps may show a cached icon until the browser updates them.

- [Signed Android APK](../../releases/android/pinevela-1.0-production-candidate-20261127.apk)
  and [Android bundle](../../releases/android/pinevela-1.0-production-candidate-20261127.aab).
  Native assets, APK signature, 16 KiB alignment and the bundled logo were
  verified. No store submission or physical-phone launch check was performed.
- The iOS icon and light/dark launch image sets are under
  `ios/App/App/Assets.xcassets`. The updated Capacitor web assets were copied
  into the iOS project. A signed iOS build still needs Xcode on a Mac.
- [Hosting ZIP](../../releases/web/pinevela-logo-overhaul-20261127.zip).
  This update needs no schema migration or package installation.

## Email image sources

The branded staff/admin invitations and account-action emails point to
`https://pinevela.app/brand/pinevela-email-logo-v2.png`. Local capture
verified all three message types. The previous 192-pixel URL also serves the
new mark. The new and original Supabase Storage logo URLs serve identical
replacement bytes. Supabase’s live Confirm sign up and Reset password templates
use the new image URL, with their one-time-code placeholders verified after
saving. The other 11 configured templates contain no images. Previously
delivered messages may keep an earlier cached image.

## Google sign-in branding

The [120-pixel consent logo](../../assets/branding/pinevela-google-oauth-120.png)
was saved and verified in the PineVela branding editor. Google’s Verification
Center reports that the branding is verified and shown to users.
