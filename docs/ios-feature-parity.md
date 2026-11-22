# Android to iPhone feature status

The iPhone build contains the shared React application and the same role routes
and server workflows. Bundled source is not evidence that every workflow works
on an installed iPhone. Complete feature parity is still pending.

| Feature group | iPhone implementation | Verification / remaining work |
| --- | --- | --- |
| Welcome, login/signup layout, Help, themes | Present, with UIKit welcome glass and existing colors/navigation | Passed on iPhone 17 Pro/iOS 26.2 and SE3/iOS 18.5; push checkpoint also passed the new native run |
| User/resident, manager, staff, seller, administrator and verification portals | Shared screens and backend API routes bundled | Owner confirmed resident login and portal opening in Appetize; other roles and installed-iPhone acceptance remain pending |
| Platform admin settings | Shared live settings provider and existing server authorization retained | Hosted iPhone fixtures pass maintenance refresh/recovery, administrator access and settings rendering; real-account changes and installed-iPhone acceptance remain pending; see [settings checks](ios-admin-settings.md) |
| Housing/allocation, maintenance, marketplace, orders/payments and buyer–seller messaging | Existing shared workflows retained | Real iPhone acceptance has not been established |
| Email/password, signup/OTP, session restoration/logout | Native private API transport and Keychain implemented; CAPTCHA compatibility is live | Owner confirmed resident login and restoration in Appetize; signup/OTP, logout and installed-iPhone acceptance remain pending |
| Google sign-in and Google account verification | Primary native iOS SDK/server exchange implemented; public iOS OAuth client registered in the existing project | Hosted native/UI/device builds pass; Google backend is live with 20 public checks passed; actual provider/device acceptance remains pending; manager Google enrollment is a local-only development policy |
| In-app notification center | Shared implementation bundled | Authenticated device acceptance pending |
| Native push notifications | New iPhone/APNs client/server source and durable installation storage | Local fixtures and hosted native/SQL checks pass; Apple key, migration/backend rollout and signed-device delivery remain pending |
| Notification images | Android/browser transport retains existing images | Independent iOS service extension and bounded public JPEG downloader implemented; hosted native/UI stages and unsigned device packaging pass; signed-device delivery pending |
| Camera/photo uploads and location features | Shared controls retained; iOS purpose descriptions added | Real-device permission, cancellation and successful upload/location checks are pending |
| External links, document exports and return flows | iOS email/phone handoff and opaque-origin correction implemented; HTTPS policy retained | Contact checks and limits: [iPhone links](ios-contact-links.md). Real-device handoff and document export audit remain pending |
| Installation/distribution | Unsigned physical iPhone build verified | Apple enrollment/signing and installation remain pending |

No percentage or complete-release claim is assigned. Keep business rules,
authorization, RLS, existing themes, account relationships and workflows intact.
Native additions must receive positive and negative boundary checks, followed
by real account/device acceptance where the feature requires it.

## iPhone push source checkpoint

The new transport uses the existing official Capacitor push plugin and direct
APNs delivery. Permission is requested only from the existing enable action.
Listeners attach at startup for retained notification taps. Android keeps FCM
and its existing channels; web keeps its browser subscription path.

The iOS installation capability uses a separate device-only Keychain item.
Its ID/secret identify a notification installation and do not prove an account
identity. Existing authenticated server/session/context/PIN checks still decide
which accounts can bind to it. API session cookies remain native-only.

The APNs sender uses fixed Apple HTTPS destinations, ES256 provider tokens,
reused HTTP/2 connections, bounded payloads/responses/timeouts and the existing
summary/destination policy. An expiry response only disables the matching older
registration; a token rotation, later registration or stale worker lease must
not disable the new grant. Key/topic/environment errors do not revoke it.

The additive platform-constraint migration is prepared in
**20261107190000_ios_device_push.sql**. It does not change grants, RLS, bindings
or opt-ins and has not been applied to production. A disposable PostgreSQL CI
job checks actual migration preservation, role denial and token/lease races.
It does not restore customer backups or contact a hosted database.

## Verified push checkpoint

[Native and SQL run 42407643679](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42407643679)
passed for source **1a45779b2aa5d97121855acf5a7a0da07571e472**. It passed
36 mobile, 21 push and 18 theme checks; 13 Swift core tests; and five in-app
checks plus two UI checks on each of iPhone 17 Pro/iOS 26.2 and SE3/iOS 18.5.
The new in-app check used the actual Keychain and trusted native bridge without
registering with APNs. The existing welcome/Help/login/signup, keyboard,
material and theme-relaunch checks remained green.

The separate disposable PostgreSQL 18 job passed all 12 migration and
registration-expiry checks. It verified preserved web/Android rows and access
restrictions, accepted iOS, rejected unsupported platforms, and checked endpoint
rotation, later re-registration, stale leases and non-expiry errors. It is a
focused fixture, not a full production-database or authenticated-role acceptance.
Logs and sanitized reports are retained under
**/Users/oniko/Downloads/PineVela-iOS-checks-42407643679/selected/**.

[Device build 42408768003](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42408768003)
passed for the same source. Its updated unsigned IPA (6,998,828 bytes) and
archive were downloaded, matched manifest hashes and passed ZIP CRC checks.
The actual IPA Mach-O platform is arm64 iPhoneOS; the Release APNs setting is
production, and required photo/camera/location descriptions are present.
Artifacts and **local-verification.json** are retained under
**/Users/oniko/Downloads/PineVela-iOS-device-42408768003/selected/**.
This package covered the push checkpoint before the later Google build. It remains
unsigned and establishes no APNs delivery, hardware permission or account-flow
success. Live backend and notification settings were not changed.

## Verified Google source checkpoint

Native/SQL [run 42412893429](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42412893429)
and physical-iPhone [build 42413298892](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42413298892)
passed for source `a85da99a4254025dac52515a05d2e6dfe231d718`.
Nineteen Swift core tests and six native plus two UI tests passed on each of
the two iPhones. The current unsigned IPA is 7,465,874 bytes; local hashes,
ZIP CRCs, actual arm64 iPhoneOS platform and Google SDK/configuration checks pass.
These checks exercised fixtures and bundled registration, not Google's real
provider or a customer account. The approved Google backend update is now live;
20 public configuration/rejection/backup checks pass. Actual provider and
signed-device account acceptance remain pending. See [Google implementation and deployment review](ios-google-sign-in.md)
and [current device package](ios-device-testing.md).

## Activation requirements

1. Resolve Apple Developer access and prepare a signing/provisioning path with
   Push Notifications enabled for **app.pinevela.mobile**.
2. Keep the app's **PINEVELA_APNS_ENVIRONMENT** build setting aligned with its
   signed **aps-environment** entitlement: **development** for normal Debug
   sandbox builds, **production** for TestFlight/App Store. Inspect the actual
   signed entitlement before device testing; the unsigned archive proves none.
3. Create the APNs key in the owner's Apple account. Store a private server JSON
   file outside public directories with exactly **keyId**, **teamId**, **topic**
   and **privateKey**. The topic is **app.pinevela.mobile**; the privateKey value
   is the Apple P-256 `.p8` key. Use owner-only file permissions and set only its
   path in **PUSH_APNS_KEY_FILE**. Keep the file, keys and credentials out of
   chat, source control, workflow inputs and app assets.
4. Review the exact live-backend changes and migration before approving a new
   production rollout. The earlier CAPTCHA approval does not authorize these
   new database/provider/deployment changes. Preserve the actual live code,
   data, settings and existing Android/browser delivery.
5. Install the signed build and opt in with the designated test account. Check
   foreground, background and cold-start tap behavior; correct account/PIN
   gating; denied permission; token rotation; relaunch; logout and account
   switching. Real APNs delivery is not verified by a local HTTP/2 fixture.

References: [Capacitor push setup](https://capacitorjs.com/docs/apis/push-notifications),
[Apple APNs authentication](https://developer.apple.com/documentation/usernotifications/establishing-a-token-based-connection-to-apns),
[Apple APNs requests](https://developer.apple.com/documentation/usernotifications/sending-notification-requests-to-apns).

## Notification image source — 8 November 2026

The iPhone notification service now attaches the same public listing/residence
preview used by Android. Only discovery alerts with an exact public thumbnail
URL request the extension. Private account alerts keep their text summary. A
failed or expired image request delivers the original notification unchanged.
See [implementation and verification](ios-notification-images.md). Live APNs
activation and signed-device delivery remain pending.

The separate Google manager-enrollment popup was previously listed as an iOS
gap. It is actually a loopback-only development exception, disabled in production
by the existing server policy. Production work-email enrollment and native Google
login for existing approved accounts retain their current boundaries.

## Resident browser-Simulator acceptance — 8 November 2026

The owner reported that resident-account login succeeded and the resident portal
opened in the corrected Appetize preview. The sign-in method and deeper resident
actions were not specified. This confirms the reported login/opening only; room
and maintenance navigation, logout, other roles and physical iPhone acceptance
remain pending. The owner subsequently confirmed resident session restoration
after closing/reopening within the same virtual phone. No account credentials or customer data were
collected. See [preview evidence](ios-browser-preview.md).

The owner also confirmed that the repeated community welcome popup is gone after
the native per-account preference update. Its exact build and test evidence are
in [the one-time welcome record](ios-welcome-preference.md).
