# PineVela iPhone testing

## Current position

The owner has an iPhone and a PineVela test account with access to its inbox.
Apple Developer Program enrollment currently stops with an instruction to
contact Apple Developer Support. Membership and device signing remain
unverified. Hosted Simulator builds and unsigned physical-iPhone packages are
retained locally; none establishes a signed installation.

The manual **PineVela iPhone device build (unsigned)** workflow prepares a
Release **iPhoneOS / arm64** archive and unsigned IPA. It uses the current
bundled frontend and native implementation. It requires no Apple credentials,
does not change production and does not upload to TestFlight or the App Store.

The packaging script verifies the bundle ID, iPhoneOS plist and Mach-O platform,
arm64 architecture, bundled web assets and absence of an embedded provisioning
profile. **device-build.json** records the exact source checkpoint and artifact
hashes. Compilation does not establish physical-device behavior.

## Current unsigned iPhone package — 11 November 2026

[Device run 42997615408](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42997615408)
passed for source `d35c9d90f9d9873b7c9ffad73bdc7cf7945341ee`, including the
map-store fix and iPhone contact-link handoff. The local package is retained in
`/Users/oniko/Downloads/PineVela-iOS-device-42997615408/selected/`.

The unsigned IPA is **7,498,584 bytes**, SHA-256
`a05ecdccf0cc3ce4e3c2b111213094907a473ab2d1d96245d9e33ebeba19c422`.
The archive is **13,641,188 bytes**, SHA-256
`bb7221b591a67188099a3d45b5e0767d76e9bfb59f7579f3353f45f581cb974a`.
Both match the hosted manifest and pass ZIP CRC checks. The actual main and
notification-extension binaries are arm64 iPhoneOS, minimum iOS 15, with matching
versions and the expected Google/APNs configuration. No provisioning profile is
present. Apple enrollment remains blocked as reconfirmed by the owner; this is
an unsigned build checkpoint, not an installable or TestFlight release.

## Earlier notification-image package

[Device run 42475045353](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42475045353)
passed for source `d38bb2ba7be474d7428122dca03c3c3279eaffd0`. Retained in:

    /Users/oniko/Downloads/PineVela-iOS-device-42475045353/selected/

The unsigned IPA is **7,489,992 bytes**, SHA-256
`da25265e94628596f558566f60d94ed2445cbc4210776761540c01c1b7a3c62f`.
Its archive is **13,607,437 bytes**, SHA-256
`fd489bb3d3f6bc118060e9df6e7c0562f4a75340312926eb2d5bf02ae14d97c8`.
Both match hosted hashes and pass ZIP CRC checks. The actual main app and
embedded notification extension are arm64 iPhoneOS with minimum iOS 15, matching
versions and the expected extension registration. No provisioning profile is
present; installation, APNs and physical-device acceptance remain pending.
See [notification-image verification](ios-notification-images.md).

## Earlier Google-source package

[Device build 42413298892](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42413298892)
passed source **a85da99a4254025dac52515a05d2e6dfe231d718**, which includes the
previous push work and the new native Google sign-in integration. Native/UI
[run 42412893429](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42412893429)
also passed on both selected iPhones.

The earlier 7,465,874-byte unsigned IPA is at:

    /Users/oniko/Downloads/PineVela-iOS-device-42413298892/selected/PineVela-device-unsigned.ipa

SHA-256: **87ecc49bb6d65b36a358e5ecb7b552d1611df518a803e7d69d88c6c5d1ca9a59**.
Its archive and source manifest are alongside it. Both match hosted hashes and
pass ZIP CRC checks. The actual binary is arm64 iPhoneOS, with Google SDK/privacy
resources, matching public iOS/server IDs and callback scheme. A local integrity
report records these checks.

It remains unsigned and cannot yet be installed. The Google backend update is
live and passed its public readiness checks. Apple enrollment/signing, actual
provider/account/device acceptance and live push activation remain pending.
See [Google deployment and acceptance status](ios-google-sign-in.md).

## Earlier push-source package

[Device run 42408768003](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42408768003)
built source **1a45779b2aa5d97121855acf5a7a0da07571e472**, following the successful
two-iPhone and isolated SQL checks in
[run 42407643679](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42407643679).
The 6,998,828-byte unsigned IPA is at:

    /Users/oniko/Downloads/PineVela-iOS-device-42408768003/selected/PineVela-device-unsigned.ipa

SHA-256: **7dac938902d627df4a68f5b14f754681098ca1dcf96b2d32262feb2a9abde3b4**.
The archive, manifest, build log and local integrity/platform report are beside
it. Both packages match their source manifest hashes and pass ZIP CRC checks.
The actual device binary is arm64 iPhoneOS; required permission descriptions and
the production APNs build setting are present.

This earlier package covered the push source before native Google sign-in. It is unsigned. It does
not establish live APNs delivery, real account access or full Android parity;
see [feature status and activation requirements](ios-feature-parity.md).

## Earlier device baseline

[Run 42398769744](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42398769744)
passed on 7 November 2026 for source
**54619f76f3ae2d05a34679d9c4c138d50ce7c0a4**. Lint, mobile/theme checks,
private-data scan, mobile sync, native Release archive and packaging passed.
The app is **arm64 / iPhoneOS 26.2 SDK**, minimum **iOS 15.0**.

Retained locally at:

    /Users/oniko/Downloads/PineVela-iOS-device-42398769744/selected/

- **PineVela-device-unsigned.ipa** — 6,991,074 bytes; SHA-256
  3ee42f9d740e1b3e72d70e8618c720a078ccdae413183d073355b653e1d8b038.
- **PineVela-device-unsigned.xcarchive.zip**, build log and source/hash manifest.
- **local-verification.json** records matching artifact hashes and successful
  ZIP CRC checks. An independent local parser confirmed the IPA's arm64 CPU,
  actual iOS device Mach-O platform and absence of a provisioning profile.

These are unsigned build artifacts. Signing, installation, physical-device
runtime and real account acceptance remain pending. The app's native and web
runtime source did not change during this build-preparation step.

## Build and delivery

1. Run **.github/workflows/ios-device.yml** manually on **ios-development**.
2. Inspect its checks and **device-build.json**. Download the private artifact
   before its three-day retention expires. The archive and IPA are unsigned
   and cannot be installed directly.
3. Resolve enrollment through [Apple Developer Support](https://developer.apple.com/contact/).
   Keep Apple sign-in, identity verification and payment in Apple's own UI.
   The generic error does not identify its cause.
4. Once membership and access are confirmed, configure the appropriate signing
   and provisioning path. A TestFlight delivery needs a signed distribution
   build and App Store Connect access; the unsigned archive alone is insufficient.
   Do not put Apple keys, certificates, passwords or account-test credentials in
   Git or workflow inputs.
5. Install the signed app on the owner's iPhone, then complete the acceptance
   checks below. Do not treat a mobile Safari result as a native-app result.

Apple also supports personal-device testing with a free Personal Team in Xcode.
This Mac cannot run the required modern Xcode, so that documented local route
is not currently available here. Free registration is distinct from paid
Developer Program membership and TestFlight access.

## Account-flow acceptance on the installed app

Use only the designated test account. Enter its password and email codes
directly on the device; keep credentials, CAPTCHA proofs and session values out
of logs and screenshots. Do not automate a production challenge or substitute
dummy CAPTCHA keys in production.

1. Cold-launch the installed build, choose a theme and open Sign in. Opening a
   form must leave the challenge idle until submission.
2. Submit the test credentials and complete the genuine security challenge
   when interaction is requested. Confirm the existing correct account portal
   opens, rather than relying only on a network status or a proof callback.
3. Relaunch the app and verify the expected account session and saved theme.
   Sign out through the app and confirm the next launch shows the signed-out UI.
4. Check one invalid sign-in against the designated test account. Verify the
   existing error/retry behavior without repeated attempts or account lockout.
5. Start a challenge, background the app and return. The pending operation
   should cancel; the form stays idle until the next submission.
6. Check signup, email OTP/resend and cancellation using a separately designated
   disposable account/inbox. Do not reuse a populated account for signup, delete
   data or alter ordinary user records.

Record build/source, iPhone model, iOS version and only pass/fail observations.
Real CAPTCHA solving and account acceptance are still pending. Google iOS
OAuth and APNs delivery are separate milestones.

References: [Apple account and Personal Team](https://developer.apple.com/help/account/basics/about-your-developer-account),
[Apple enrollment](https://developer.apple.com/help/account/membership/program-enrollment/),
[Cloudflare mobile WebViews](https://developers.cloudflare.com/turnstile/get-started/mobile-implementation/),
[Cloudflare automated testing](https://developers.cloudflare.com/turnstile/troubleshooting/testing/).
