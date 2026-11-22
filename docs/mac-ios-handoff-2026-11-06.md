# PineVela iOS engineering handoff — 6 November 2026

## Goal and current checkpoint

Move the complete working source to a Mac and continue iOS development in VS Code
with Codex. The immediate deliverable is a real bundled iPhone Simulator app with
PineVela's existing welcome/authentication and secure API transport. Native Google,
device push, real-device testing and App Store preparation follow in stages.

At this snapshot there is **no `ios/` directory, `@capacitor/ios` dependency or
Swift implementation**. Android's native pieces are valuable reference code;
copying its web build into an iOS shell alone will not create a usable app.
There is no verified IPA/TestFlight release. `SOURCE-PROVENANCE.json` records the
exact source checkpoint and the manifest covers the transferred working files.

The current production application is **https://pinevela.app**, served as the
React/Express application. Old notes referring to WordPress as the live homepage
or preview.pinevela.app as the only React host are historical, not this handoff's
deployment target. Do not make hosting changes for this task.

## Architecture and source map

| Area | Starting files |
| --- | --- |
| Product/security rules | `AGENTS.md`, `ARCHITECTURE.md`, `docs/auth.md`, `docs/security.md`, `docs/product-rules.md` |
| Web UI, routes and shared roles | `src/App.tsx`, `src/components/`, root TypeScript modules |
| Express/Supabase server | `supabase-server.ts`, `supabase/`, `docs/database.md` |
| Native build | `capacitor.config.ts`, `vite.mobile.config.ts`, `scripts/build-mobile.mjs`, `mobile/` |
| Native entry and first screen | `src/native/main.tsx`, `startup.ts`, `bootstrap.ts`, `NativeAuthEntry.tsx` |
| JS/native bridge contract | `src/native/transport.ts`, `src/native/policy.js` |
| Android reference | `android/app/src/main/java/app/pinevela/mobile/` |
| Native/browser Google contracts | `docs/android-auth-handoff.md`, `supabase/nativeGoogleAuth.ts`, `supabase/mobileAuth.ts` |
| Notification registration and delivery | `src/lib/devicePush.ts`, `devicePushPolicy.ts`, `supabase/devicePush.ts`, `supabase/devicePushProvider.ts` |
| Themes and layout | `docs/theme.md`, `docs/ui-ux-rules.md`, `src/lib/mobileViewport.ts`, shared components/styles |
| Migrations | `supabase/migrations/` — 88 SQL files in this snapshot; inclusion is not permission to reapply them |

Versions: React 19, Vite 6, TypeScript 5.8, Capacitor **core/cli/android 8.5.3**,
official push plugin 8.1.3. Keep the lockfile. Install `@capacitor/ios@8.5.3`
without upgrading the other platforms; use SPM for the new iOS project.

`webDir` is **dist-mobile**. The native entry bundles the real shared `App`;
`build:mobile:preview` is a deliberately disconnected preview, not a replacement
for the real native implementation. `vite.mobile.config.ts` avoids loading
server environment variables. Preserve that separation and local font assets.

## Native plugins that must be ported

### PineVelaTransport

`src/native/main.tsx` installs the native transport before rendering the app.
`bootstrap.ts` expects its status/resume behavior. Missing plugins cause startup
failure; do not bypass the checks or make a mock report success.

The `registerPlugin('PineVelaTransport')` contract in `transport.ts` is:

- `request({path, method, headers, bodyBase64?, requestId})` →
  `{status, headers, bodyBase64}`.
- `cancel({requestId})`.
- `beginAuth({mode, provider?, termsAcceptance?})` →
  `{pending, authenticated?, redirectTo?}`.
- `resumeAuth({acknowledge})`, `getStatus()`, `openExternal({url})`.
- Listener events `authComplete` and `authError` with the existing typed payloads.

Study `PineVelaTransportPlugin.java`, `NativeHttpClient.java`,
`SecureSessionStore.java`, `TransportPolicy.java`, `PineVelaWebViewClient.java`,
`PublicMediaCacheInterceptor.java`, `NativeGoogleSignIn.java`,
`NativeGoogleAuthPolicy.java` and `MainActivity.java` in the Android source tree.
Port behavior, not Android APIs. Use registered Capacitor Swift bridged plugins,
native private networking and appropriate Keychain-backed session persistence.

Required invariants: fixed **https://pinevela.app** destination; strict route,
method, URL/header and redirect validation; TLS verification; session cookies
owned only by native code; no tokens/cookies in JS, URLs, Preferences or logs;
request cancellation and intent/session-generation protection; cookie filtering
from JS replies; actual server logout/revocation. Preserve CSRF, CAPTCHA,
authorization and RLS. A raw unrestricted HTTP proxy plugin is not equivalent.
Keep ordinary external links out of the privileged WebView.

Required form CAPTCHA is submission-driven. Read the existing native CAPTCHA
code and exact-origin/source message validation; never put a native bridge or
session cookie into the challenge frame. Do not allow production localhost
CAPTCHA or disable provider validation to make the simulator work.

### PineVelaAppearance and launch lifecycle

`startup.ts` calls `PineVelaAppearance.setAppearance({theme, preference,
bottomNavigation})` and Capacitor SystemBars. Android references are
`PineVelaAppearancePlugin.java` and `NativeAppearance.java`. Implement a Swift
equivalent with the same JS name/signature and real iOS bar/safe-area behavior.
Keep system/light/dark preferences consistent through logout and restart.

Capacitor 8.5 uses the newer iOS UIScene lifecycle: inspect the generated project,
delegate return URLs and warm/cold activation to the right scene, and register
custom plugins explicitly. Do not paste pre-8.5 AppDelegate-only snippets.
Audit iOS safe areas independently: Android's viewport containment must not
cause double insets or notch/home-indicator overlap on WKWebView. Keep splash
and loading brand artwork transparent with consistent light/dark appearance.

### Google sign-in: known server gap

Android currently uses Credential Manager directly; it does not take users to
PineVela's web login page. The native SDK gets a token bound to a server nonce
and an S256 verifier; the token goes directly from native code to the server.
JavaScript gets only a validated authenticated result and fixed role destination.

`POST /api/auth/mobile/google/native/start` and the legacy `/api/auth/mobile/start`
currently validate **android/android-debug only**. The legacy return URL also
maps only Android schemes. Supporting iOS requires explicit client validation,
native URL handling and tested server changes. Never send `client: android`
from iOS just to pass a validator.

Use the existing PineVela Google Cloud project, create/register an iOS OAuth
client for the actual bundle identifier, configure the reversed-client URL
scheme and server audience correctly, and use an appropriate official iOS SDK.
Keep the server nonce, one-use/expiry/S256 validation and explicit signup Terms.
Read the current complete API implementation, not just the endpoint names here.
Cancellation, retries, delayed callbacks, old sessions and role destinations
must remain safe. No provider tokens may reach JS, analytics, deep links or logs.
Native Google sign-in must return to the app rather than the web login/signup UI.

Default app ID in Capacitor is `app.pinevela.mobile`. Agree any separate debug
bundle identifier with the owner before registering it; do not reuse the Android
`.debug` identity as if it were already an approved iOS OAuth client.

### Push: iOS is unfinished

`devicePushPlatform()` currently recognizes native Android and otherwise web;
`initializeNativePush()` is Android-only. Server input/provider configuration
also only supports **web/android**. Therefore installed iOS push is not ready.
Choose/implement a coherent APNs strategy, entitlements and actual APNs token
handling, or a deliberately configured iOS Firebase transport. An APNs token is
not an Android FCM token. Extend server validation/delivery and database platform
constraints only with a reviewed migration if the selected design needs it.
Do not enable permissions or claim delivery until the transport is configured.

Existing notifications identify the account type, deliver account/maintenance
events and offer optional new marketplace/residence alerts. Preserve those
preferences and routing; photos are best-effort where a platform supports them.
FCM service-account and Web Push private keys remain server-only. An Android
`google-services.json` is public client config, not an iOS plist or APNs setup.

## Product/UI decisions to preserve

- Light mode uses white/glass surfaces with blue selected controls and page
  buttons; dark mode uses navy with yellow controls. Merchant acquisition
  buttons remain gold/yellow in both themes. Use the latest source rather than
  older conversational proposals for navigation colors.
- Light/dark use the same component layouts; system default tracks the OS.
  Brand logo and PineVela label stay consistent throughout the public/site and
  account screens. Theme selection persists into authentication after logout.
- Native-only welcome is the first signed-out screen, with a transparent glass
  card and the landing girl image. Its buttons open the in-app login or signup
  card. Preserve the sliding tab/card transition and compact signup fields/legal
  labels. OTP uses individual boxes, themed Verify and white Send again.
- Login label stays **Password**. Primary email + password opens the primary
  user account; primary email + resident PIN opens the activated resident room.
  There is no extra resident-login mode tab. Resident PIN reset belongs on the
  active room card. Residence activation does not require a student email.
- Mobile bottom navigation is connected to the device bottom, with smooth raised
  selected icons, readable labels and consistent circular alignment. Resident/
  seller central-plus actions must remain available. Desktop collapsed side
  navigation and mobile navigation are distinct responsive layouts.
- Marketplace/seller cards stay compact; images use the existing cache and
  compression. Nearby is an always-available location icon on desktop/mobile,
  backed by the public directory even for shops with no current inventory.
  Approximate address-based pins are labelled; directions require exact saved
  coordinates. Do not send the visitor's location to the geocoder.
- Manager key-header controls wrap at narrow widths. Manager onboarding/welcome,
  saved progress, approval status, six-digit manager key and shorter room-key
  behavior should be preserved. Profile-photo changes do not require a manager
  secret; critical property changes retain server authorization.
- Legal operator/contact are **PineVela Ghana / pinevela@pinevela.app**, Ghana,
  minimum age 16. Signup/merchant terms acceptance is already enforced. Do not
  revert to the earlier personal operator/contact from historical notes.

Check the precise current implementation for every item above. Source is the
authority if a historical handoff and current code disagree.

## Security and operational boundaries

Follow root AGENTS and docs. Actor/ownership/hostel authorization derives from
the authenticated server session and relationships. Preserve RLS, cross-hostel
isolation and the Hostel → Block → Floor → Room → Bed hierarchy. Public staff
creation/recruitment, public staff reviews and manager/resident/staff chat were
retired; do not reintroduce them. Supported messaging is buyer ↔ seller only.

The ZIP contains source/migrations/public assets and small test source, not
customer records, database snapshots, release keys or private sender files.
Use the existing hosted API for native development. For local backend work,
follow the separate private restore steps in `docs/portable-source-2026-11-06.md`:
matching Supabase project, verified DB CA, existing encryption key and owner-only
permissions. Never reset/reseed the hosted database as a setup shortcut.

Do not run arbitrary `db:*`/`verify:*` scripts against production: some intentionally
exercise mutations or expect an isolated local stack. Prepare backend/iOS auth
changes as a separate tested update and obtain deployment authorization at that
stage. No automatic cPanel, OAuth, SQL or paid-service changes are part of moving
the project to a Mac.

## Milestones and acceptance

1. **Restore and audit:** verify manifest before edits, tools, npm install and
   baseline lint/web/mobile builds. Read native contracts and inspect current
   Git state. The ZIP has provenance but no history; create a local checkpoint
   with private/generated files excluded when starting a new Mac repo.
2. **Real iOS shell:** add matching 8.5.3 iOS/SPM project, Swift transport and
   appearance plugins, private session handling and local assets. Build and
   launch in Simulator; show actual welcome/login/signup without a fake bridge
   or remote website fallback. Preserve Android and web builds.
3. **Authentication:** verify real email/password/signup OTP and restore/logout;
   port native Google with explicit server iOS support, one-use proof tests and
   actual iOS OAuth registration. Ask for external setup only when needed.
4. **Device polish:** small/notched iPhone safe areas, keyboard, dynamic text,
   orientation, light/dark/system, onboarding, overlays, notifications and
   role routes. iOS push needs its own genuine end-to-end delivery test.
5. **Release preparation:** signing/team, capabilities, real device, account
   deletion/support, privacy manifest/permissions, UGC reporting/moderation,
   Sign in with Apple applicability, subscription billing policy, TestFlight
   and App Store metadata/review. Do not call a simulator build store-ready.

Use focused tests for changed boundaries, plus real Xcode build/launch and
screenshots. Test authorized success and invalid/replayed/cancelled/foreign
requests without weakening validation or exposing credentials. Native Google,
push and real-device tests require their real configuration; record gaps rather
than claiming completion from a mock or an Android test.

Digital merchant subscription upgrades already exist on the web via Paystack
and admin-controlled prices. App Store billing/sign-in rules need a current
policy review before shipment; do not promise web checkout is automatically
allowed in an iOS app. Sponsored ads remain a later business feature.

Keep `docs/ios-progress.md` concise with commands, modified files, actual test
results, blockers and the next action. The packaged `CODEX-IOS-PROMPT.txt` asks
the next session to complete the first local milestone and then report progress.

## What was verified before transfer

On Linux, the matching selected source was freshly extracted outside the
original repository, installed with `npm ci`, typechecked, built for web/server/
workers, and built/synced to Android. That isolated verification did not borrow
the original `node_modules`; its temporary copy was removed afterward. The new
Mac archive verifies application-file hashes against that tested source and
adds documentation, read-only helpers and skill files. See the embedded
`HANDOFF-VERIFICATION.json` for integrity/build provenance.

No macOS execution, Swift compilation, iOS simulator launch, iOS Google sign-in,
APNs delivery or Apple signing happened on this Linux PC. These are the next
agent's checks, not implied successes.
