# iPhone notification images — 8 November 2026

## Behavior

Discovery notifications can show the same public listing/residence JPEG preview
as Android. Existing account alerts, themes, text, sound, grouping, opt-ins and
notification-tap account/PIN checks retain their current behavior. No image is
added to private maintenance, account or message alerts.

The APNs payload includes `image` and `aps.mutable-content: 1` only for a
server-selected discovery URL matching
`https://pinevela.app/api/device-push/images/{listing|residence}/{uuid}.jpg`.
An invalid optional image falls back to the existing text-only payload.

`PineVelaNotificationService.appex` is embedded in the app with identifier
`app.pinevela.mobile.notifications`. It uses the independent local
`PineVelaNotificationCore` package, without the app's Keychain/session transport,
Google SDK, WebView, shared credentials or app group. Only the attachment changes;
the original notification's account-routing data is retained.

The ephemeral request has no cookie/credential/cache store, refuses redirects
and HTTP authentication, and uses normal platform TLS verification. It allows
only the exact public preview URL, HTTP 200 and JPEG MIME type; both advertised
and streamed bytes are bounded to 500,000. ImageIO verifies a complete JPEG,
one image and at most 640 by 400 pixels before decoding. Generated local filenames
cannot be selected by the remote URL. Successful files pass to UserNotifications'
attachment store; failed/late attachment files are removed.

The request/resource deadlines are 10/12 seconds, with an independent 12-second
delivery deadline and Apple's extension-expiry callback. Errors, invalid images,
attachment failures and cancellation deliver the original notification exactly
once. No image or notification content is logged.

## Verification

Swift core and extension typechecking and plist/project parsing pass locally.
The hosted workflow runs eleven focused image tests for endpoint and response
validation, real JPEG decoding, anonymous networking, byte limits, redirects,
actual UNNotificationAttachment creation, preserved content and fallback/expiry.
An in-app check inspects the actual embedded extension's registration and matching
versions. Device packaging verifies its actual arm64 iPhoneOS Mach-O and bundle.
For source `d38bb2ba7be474d7428122dca03c3c3279eaffd0`, hosted
[run 42475041712](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42475041712)
passed 19 transport and 11 image Swift tests, all native/UI stages on iPhone
17 Pro/iOS 26.2 and SE3/iOS 18.5, and the isolated push-database job. Its overall
result is **failure only because GitHub's artifact CreateArtifact request timed
out after the checks and packaging passed**. The full textual workflow log is
retained at `PineVela-iOS-checks-42475041712/selected/workflow.log` in Downloads;
that run did not retain the Simulator ZIP or detailed per-iPhone result bundles.
The earlier image checkpoint's [run 42472320022](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42472320022)
completed successfully before the final expiry-cleanup refinement.

[Device run 42475045353](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42475045353)
passed for the final source. Its 7,489,992-byte unsigned IPA and 13,607,437-byte
archive match manifest hashes and pass ZIP CRC checks. Both actual executables
are arm64 iPhoneOS; the extension has its expected registration/matching version
and no Google SDK, private transport or web bundle. The package, logs and local
integrity report are retained under `PineVela-iOS-device-42475045353/selected/`
in Downloads. Local TypeScript and all 23 push/provider/client checks passed.

The first device attempt failed while downloading Capacitor, before compilation;
the successful final run above used the uploaded final source. Local artifact
retention also needed bounded connection retries. No production changes resulted.

No real APNs provider, account, signed-device delivery or image display has been
verified. The extension is source work while Apple enrollment/signing is pending.

## Activation

Use the existing [push activation requirements](ios-feature-parity.md). Signing
must include both the main app and the notification extension, with matching
version/build and team. The extension requires no shared Keychain or app group.
The prepared APNs backend and platform migration still need a concrete reviewed
production rollout; this source checkpoint does not activate them.

After signing and provider activation, test public discovery images in foreground,
background and cold delivery, an unavailable/withdrawn image, offline delivery,
text-only private alerts and notification taps into the correct account/PIN gate.
Native unit and Simulator checks do not establish real APNs delivery.

References: [Apple notification service extension](https://developer.apple.com/documentation/usernotifications/modifying-content-in-newly-delivered-notifications),
[Apple attachment behavior](https://developer.apple.com/documentation/usernotifications/unnotificationattachment).
