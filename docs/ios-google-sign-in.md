# iOS Google sign-in

The public **PineVela iOS** OAuth client was created on 7 November 2026 in
Google Cloud project `pinevela`, under the owner-selected Andyheller session.
The saved application type is iOS and bundle ID is `app.pinevela.mobile`.
App Store ID and Apple Team ID are empty until available. App Check and AI-agent
client options were left unchecked. Existing Android and web clients were unchanged.

Public iOS client ID:
`545083067226-jfd8rd2rrm31npu1ajagfrvc9lp2dvc9.apps.googleusercontent.com`.
Existing public server/web client ID, verified against the console:
`545083067226-n5b90t9d6087bclurtr1n1qf0ck3ot96.apps.googleusercontent.com`.
These are identifiers, not credentials. No web client secret was inspected.

## Native flow

The existing login/signup button now starts GoogleSignIn **10.1.0**, pinned as
an app Swift package dependency. The Google provider runs in the SDK's system
browser session, outside the WebView. No browser fallback or Android label is used.

The native private transport generates a fresh S256 verifier and starts the
existing five-minute, one-use server flow with `client: ios`. The SDK receives
only the server's hashed nonce and fixed public client identifiers. The native
transport retains the raw verifier and server flow ID; JavaScript receives
neither these proofs nor the Google ID token.

The server still verifies provider identity via Supabase, nonce, audience,
expiry, live session/account relationships, portal/PIN rules, RLS-backed
projection and signup-only current Terms acceptance before issuing the existing
private HttpOnly cookie pair. The only authorization-related server change is
accepting the iOS client label alongside Android; the label grants no identity
or permission.

Google exchanges do not persist response cookies at header time. A complete
200 JSON reply must contain exactly `authenticated: true` and a known portal
route, plus a fresh secure HttpOnly access/refresh pair. Only then does native
storage replace the previous private session. Ordinary account API calls stay
blocked until bootstrap unmounts the old account and acknowledges the commit.
New password/PIN intents and logout invalidate older Google work and callbacks.
Ordinary API refresh behavior remains unchanged.

Only an active native provider attempt can pass its exact reverse-client URL
scheme to Google. Google return URLs, including cold/duplicate returns, are
never forwarded to Capacitor's URL events. A cold launch starts no Google flow.
The SDK's retained sign-in state is cleared after each explicit provider attempt;
PineVela restores its session through the existing private Keychain transport.

## Verification and activation status

TypeScript, full web/backend/mobile build, iOS sync, 36 mobile checks and all
21 Google server fixture checks passed locally. Swift core typechecking also
passed. The local command-line installation has
no XCTest, so native unit/app tests must run on the hosted Mac. Added coverage
checks native proof construction, fresh-pair commit, account-unmount gating,
replay, invalid/audience/expiry responses, partial cookies, wrong MIME,
truncation, redirects, storage failure and logout/credential races. The existing
server fixture now verifies the same iOS login/signup/proof contract and Android
regressions without Google, accounts or a production database.

[Hosted run 42412893429](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42412893429)
passed for source `a85da99a4254025dac52515a05d2e6dfe231d718`: 19 Swift core
checks, and six native plus two UI checks on each of iPhone 17 Pro/iOS 26.2 and
SE3/iOS 18.5. The in-app Google check verified the actual public Info.plist
registration, callback scheme and inactive cold-return rejection. Existing
welcome, login/signup/Help, glass, keyboard and theme-relaunch checks stayed
green. The workflow also passed the existing mobile/push/theme/server and
isolated push-database checks. Retained logs and a count report are in
`/Users/oniko/Downloads/PineVela-iOS-checks-42412893429/selected/`.

[Physical-iPhone build 42413298892](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42413298892)
also passed for the same source. The downloaded 7,465,874-byte IPA and
13,118,538-byte archive match the hosted SHA-256 manifest and pass ZIP CRC
checks. Local inspection confirms the actual arm64 iPhoneOS Mach-O platform,
Google SDK linkage/privacy manifest, public client IDs and return scheme. Files
and `local-verification.json` are in
`/Users/oniko/Downloads/PineVela-iOS-device-42413298892/selected/`.

The owner-approved native Google backend update is live on pinevela.app. The
existing Node app was restarted at **22:00 UTC on 7 November 2026** and cPanel
showed it started on Node 22.23.4. All **20 public readiness checks** passed:
iOS, Android and Android-debug starts returned the bounded nonce/PKCE protocol
with the existing public web client and no session cookie; invalid proofs,
clients, Terms and cross-site requests remained rejected. Homepage and existing
CAPTCHA checks passed. These starts reserve short-lived in-memory flows only.

**No actual Google provider sign-in was attempted.** Apple signing/enrollment,
installed-device account acceptance remain pending. The separate manager Google
enrollment popup is a loopback-only development exception; production retains
verified work-email enrollment. That popup is not a missing production iOS feature.
The unsigned package and these public configuration/rejection checks do not
establish full Android parity.

## Provider references

- [Google iOS project configuration](https://developers.google.com/identity/sign-in/ios/start-integrating)
- [Google iOS backend authentication](https://developers.google.com/identity/sign-in/ios/backend-auth)
- [SDK 10.1.0 release](https://github.com/google/GoogleSignIn-iOS/releases/tag/10.1.0)

## Verified live backend deployment

`/Users/oniko/Downloads/PineVela-iOS-Google-20261107/live-bundle/review.patch`
contains the two deployed compiled literal changes in the native Google handler.
A fresh live read matched the exact bundle retained for the approved CAPTCHA
rollout. The update preserved that fix and every byte outside this module.
The 1,054,536-byte deployed SHA-256 is
`0fd11c21ab4fbae3e5c0d8a787997c567bb4394ed82812cadd7d47bb6d71c5fd`.
The exact patched compiled module passed all 21 isolated server fixture checks.
The rollout changed no database, environment, provider secret, frontend or APNs
configuration. The owner explicitly approved this patch, backup and restart.

1. Re-read the live API and required the exact reviewed baseline hash.
2. Copied and verified **supabase-server.before-ios-google-20261107-213442.mjs**.
   Uploaded the uniquely named candidate and verified its complete hash.
3. Preserved the live original as
   **supabase-server.replaced-ios-google-20261107-213442.mjs**, then renamed the
   verified candidate into place. cPanel does not allow overwrite renames.
4. Restarted only the existing **pinevela.app/** Node app. The iOS public start
   now accepts the native iOS client; existing Android starts remain available.
5. Rechecked the deployed file and both original hashes after restart. Both
   originals remain in the private backend directory. Direct backend URL paths
   returned **404**. Bare filenames returned HTTP 200 with an **8,436-byte HTML
   document exactly identical to the public homepage**, never backend source.
   The verification recognizes this existing SPA fallback; no route was changed.

The local **live-bundle/** directory retains **deployment.json**,
**restart-ui-check.json**, **post-restart-hashes.json**, **public-readiness.json**
and **public-backup-check.json**. The full baseline/candidate remain local;
credentials, customer account IDs, nonce/verifier values and session cookies are
not included in the deployment reports.

Rollback was not needed. To restore the previous API, retain the current file,
restore a hash-verified original through a unique recovery staging name, rename
it to **supabase-server.mjs**, verify the baseline hash, restart only the same
existing Node app and repeat the bounded public checks. Retain both originals.
