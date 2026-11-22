# PineVela iOS progress — 11 November 2026

## Current iPhone package work — 11 November

The owner stopped the separate website phone-scroll experiment. Its worktree,
local/remote feature branches, preview diagnostics and hosted runs were removed.
The previous website and iOS checkpoint `2751d40` were preserved. Artwork is
retained separately in Downloads under `PineVela-girl-frames-20261111`, with
original PNGs, selected pose sheets, prompts and verified hashes.

The iOS contact-link adapter now compares actual URL components instead of
opaque origins. Existing email/phone actions use independently validated native
handoff, with missing-handler feedback. HTTPS, private session boundaries and
Android behavior are retained. See [contact links](ios-contact-links.md).
Local TypeScript, mobile build/iOS sync, 47 mobile checks, 18 theme checks and
Swift core typechecking passed. Hosted preview run `42997590174` passed 24 Swift
core and 12 in-app checks. Device build `42997615408` passed. Both packages are
retained with verified hashes, ZIP CRCs and actual platform inspection; see
[browser preview](ios-browser-preview.md) and [device package](ios-device-testing.md).

The owner confirmed Apple enrollment is still blocked. Signing, physical-device
installation, TestFlight, live APNs activation and remaining real-account/device
acceptance are not complete. An unsigned device build or Simulator ZIP does
not establish those outcomes.

## Current checkpoint

The owner selected hosted Mac builds and keeping this Mac on Monterey. Develop
in `/Users/oniko/Desktop/PineVela3`. The original handoff is preserved in local
Git commit `1a752cf`; all 1,316 manifest payload hashes matched before edits.
The original transfer manifest describes that checkpoint, not subsequent work.

This Mac is `MacBookPro11,4` (2015 Intel Core i7, 16 GB RAM), macOS 12.7.6,
with Node 22.23.3 and npm 10.9.9. Free disk space was 18.4 GiB before setup and
about 16.8 GiB after dependencies, builds and GitHub setup. This is enough for
current source work. Full Xcode and Simulator are absent. Xcode 26 requires macOS 15.6+;
no OS upgrade, boot patch, Xcode download or Simulator installation was performed.

## Notification image source — 8 November 2026

Added an independent notification service extension for existing public discovery
JPEG previews. Downloads are anonymous, fixed-endpoint, bounded and reject
redirects; missing/invalid/offline/expired images retain the original text and
account-routing payload. No private transport, Keychain or WebView dependency
enters the extension. APNs source requests mutable content only for valid public
discovery images. Hosted checks now include image policy/network/fallback tests,
actual bundled extension registration and physical-device extension packaging.
The final source is `d38bb2ba7be474d7428122dca03c3c3279eaffd0`. Hosted runtime
stages passed, including 19 transport and 11 image Swift tests and both iPhone
native/UI runs. Overall Simulator run 42475041712 failed only during GitHub
artifact creation; its full textual log is retained. Device run 42475045353
passed and the retained IPA/archive hashes, CRCs and actual main/extension arm64
iPhoneOS binaries were verified. Detailed evidence and acceptance limits are in
[notification images](ios-notification-images.md).
No live notification provider, database or backend setting was changed.

The planned secondary Google manager flow was reviewed first. Existing server
policy makes it a loopback-only development exception, disabled on the live app;
production retains verified work-email registration. Earlier iOS status wording
incorrectly counted that popup as a production feature gap and is corrected.

## Working browser preview — 8 November 2026

Prepared a separate ARM/Intel Simulator ZIP for Appetize. The initial unsigned
preview exposed the secure-startup recovery message. The pipeline now uses
local Simulator signing, tests the exact build's real Keychain/welcome startup,
verifies signatures and packages that tested app. Run 42477859449 passed all
seven native checks for source `cc8749ad3209fe4583bc79fa991f74a2441be4c2`.
The retained ZIP's hashes, CRCs and main/extension Simulator slices were verified.
The owner authorized upload/testing, the corrected build updated the existing
PineVela entry, and the owner confirmed the welcome screen opens. iOS 26 was
then selected for glass review. The owner subsequently confirmed successful
resident login and portal opening in Appetize. Further resident actions,
restoration/logout and other roles remain acceptance work. No credentials or
customer data were collected. No paid service plan or live backend change was
made. See [browser preview and exact evidence](ios-browser-preview.md).

## Session restoration and one-time welcome — 8 November 2026

The owner confirmed that closing and reopening PineVela within the virtual
phone returned to the signed-in resident account without reentering credentials.
That restoration behavior is expected and its implementation is unchanged.
The reported issue is the repeated welcome card: its old localStorage marker
was lost when iOS recreated the ephemeral WebView.

The popup now reads a bounded per-account presentation marker from native app
preferences on iOS, while keeping web/Android localStorage behavior. Only hashes
of account UUIDs are stored, with no raw identifiers, credentials or authorization
roles.
Cleanup ignores late replies after account changes/unmount. Popup content,
styles, deep-link suppression and session security are retained. The app also
includes the own-app UserDefaults required-reason declaration. Local TypeScript,
41 mobile checks and Swift core typechecking pass. Hosted run 42484473030 passed
source `d5fe30a71b514799d3832fc58ebbfabceddb8de2`: 41 mobile, 21 core and eight
in-app checks including real WebView-reload persistence. The exact signed preview
was hash/CRC/platform verified, uploaded to the existing Appetize entry and opened
on iOS 26. The owner then confirmed the repeating welcome popup is gone in the
updated preview; resident login and session restoration were already confirmed.
See [one-time welcome details](ios-welcome-preference.md).

## Completed source work

- Installed locked dependencies. One download timeout recovered on retry.
- Restored the missing `tsconfig.json`; the archive's lint command previously
  printed TypeScript help because no project configuration was present.
- Added `@capacitor/ios` **8.5.3**, matching core/CLI/Android. Generated and synced
  the iOS SPM project with bundled `dist-mobile` assets and a shared App scheme.
- Added and explicitly registered the real Swift `PineVelaAppearance` plugin.
  The scene creates `PineVelaViewController`. UIKit theme/background/status-bar
  changes retain PineVela colors. Defaults hold appearance preferences and, since
  the welcome-popup fix below, bounded hashed welcome markers; credentials stay
  in the separate private Keychain transport.
- Forwarded UIKit Reduce Transparency, Reduce Motion and Increase Contrast
  settings, including live changes. Glass surfaces start opaque until UIKit
  reports the user's preference.
- Added `src/native/iosGlass.css`, gated on Capacitor's actual native iOS
  platform. Existing welcome/authentication cards and the More menu get a
  restrained material. Web and Android do not receive this stylesheet's rules.
- Added manual `.github/workflows/ios-simulator.yml`: hosted `macos-15`, stable
  Xcode 26 selection, Node 22, local checks, unsigned Simulator compilation and
  three-day artifact retention. It has read-only repository permissions and
  performs no deployment or production database/provider changes. Runtime
  tests use Xcode's local Simulator identity without Apple developer credentials;
  the separate compile-only baseline remains unsigned.
- Added `ios:preflight`, `ios:sync`, `ios:build:simulator` scripts, local iOS
  build/signing ignores, and macOS/storage details in the read-only preflight.

## Native transport and runtime verification

- Added the local `ios/PineVelaNativeCore` Swift package: fixed HTTPS origin,
  validated API paths/methods/headers/body limits, isolated ephemeral URLSession,
  default TLS trust and no redirect following. No shared cookie/cache/credential
  store is used. Only validated Secure/HttpOnly PineVela session cookies persist
  in a non-synchronizing, device-only Keychain item while unlocked.
- Ordinary API work serializes cookie rotation. Credential intents and priority
  logout cancel/supersede older work. Bounded refresh headers persist before
  body failures; logout clears storage only after a complete successful server
  reply, retaining a failed logout for retry. Storage failures stop networking.
- Registered the real Swift `PineVelaTransport` plugin. Email/password forms use
  their existing server endpoints. No iOS OAuth flow is started; Google rejects
  explicitly as unconfigured rather than invoking Android or a browser fallback.
- Added WebKit main-frame/origin/plugin checks, restricted navigation, a private
  bounded image resource channel and an ephemeral WebView store. Subframes and
  generic Capacitor HTTP/cookie APIs cannot reach the privileged bridge.
- Fixed JS API dispatch for custom-scheme origins. Added exact iOS CAPTCHA
  parent support in frontend and Express source, with Android regression tests.
  The owner-approved server update was deployed on 7 November; all eight public
  readiness checks now pass for the exact Android and iOS app origins.
- Added ten Foundation/URLSession fixture tests, four in-app WebKit/material/
  Keychain/startup checks and welcome/login/signup/keyboard UI tests. The core
  compiles locally; Command Line Tools lacks SwiftPM's PackageDescription
  module, so actual Swift test execution uses hosted Xcode.
- [Run 42382850040](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42382850040)
  verified source `b41f3d5aa033ecf3a88f8c94d5fe22880ed3fd50`. It passed all ten
  core tests, all four native checks and both UI tests on each
  selected device: iPhone 17 Pro / iOS 26.2 and iPhone SE (3rd generation) /
  iOS 18.5. This verifies live Keychain, bridge isolation, actual bundled startup,
  UIKit Liquid Glass/older native blur, safe-area bounds, theme switching,
  welcome/logo/Help navigation, signup, keyboard visibility and saved-theme
  restoration after a full app terminate/relaunch. No account was submitted or
  mutated. Logs and screenshot manifests are retained locally under
  `/Users/oniko/Downloads/PineVela-iOS-checks-42382850040/selected/`.
- Test inspection uses WebKit's original callback API, avoiding the iOS 18.5
  Simulator's [Swift-overlay loading bug](https://bugs.webkit.org/show_bug.cgi?id=293831).
  The signup UI action waits for its link to become tappable.
- The private WebView discards local storage between launches. A validated,
  appearance-only native bootstrap value now restores the saved device choice
  before React initializes. No account or session data enters this bootstrap.
  TypeScript and all 18 theme checks pass. UI checks terminate/relaunch the
  actual app and require the same selected theme; this passed on both selected
  iPhones in the final run above.
- After these changes, lint, web/backend build, mobile build/iOS sync, **35 mobile
  tests** and **18 theme tests** passed locally.

## Deployed iOS CAPTCHA compatibility update

The owner selected cPanel and explicitly approved the backup, CAPTCHA update
and brief restart. The live document now returns HTTP 200 with exactly the
Android and iOS embedding origins; public Turnstile configuration is enabled.
No real CAPTCHA solve or account request was sent.

- Prepared a separate one-file source patch and rollback under
  `/Users/oniko/Downloads/PineVela-iOS-CAPTCHA-update-20261107/`. Both dry-run,
  actual apply and exact-file restoration passed in an isolated checkout.
- Added `npm run ios:check:backend`, a bounded, read-only public GET check. It
  catches stale app origins, broad framing, blocking proxy headers, cookies,
  caching and mismatched script nonces. The original response failed exactly
  the two expected Android-only origin checks; all eight checks passed after
  deployment. It does not solve a real CAPTCHA or prove the Supabase setting.
- TypeScript, all **36 mobile tests**, and ten targeted CAPTCHA/auth-protection/
  public-framing tests passed. No native app/runtime source changed in this step.
- cPanel inspection confirmed the existing production app: Node 22.23.4,
  root `pinevela-app`, startup `app.cjs`. The wrapper matches local source; it
  imports the deployed API bundle. The original live CAPTCHA module matched our
  baseline exactly even though the complete live bundle differed from a local build.
- Prepared a replacement against that actual live bundle under the update's
  `live-bundle/` directory. Only the CAPTCHA module changes (+93 bytes), with all
  other bytes unchanged. Both full bundles pass Node syntax checks. The exact
  compiled module passes seven HTTP/CSP checks and synthetic Android/iOS message
  and rejected-frame checks. Verified original/candidate hashes and rollback
  artifacts remain local, outside Git.
- [Deployment record](ios-auth-captcha-update.md) records the fresh-hash guard,
  verified original backup, staged candidate, exact replacement and existing-app
  restart. cPanel showed the same app started on Node 22.23.4. The public homepage
  passed HTTP/document/framing checks; both backend backups returned public 404.
  No environment, dependencies, frontend, database or provider settings changed.
  Sanitized verification records remain in the local update package.

## Physical iPhone build preparation

The owner has an iPhone and an existing PineVela test account/inbox. Apple
Developer Program enrollment currently directs the owner to contact support;
membership, signing and installation remain unverified.

Added a separate manual **ios-device.yml** workflow to archive Release for
**iPhoneOS / arm64** without signing credentials. It runs the existing lint,
mobile/theme and private-data checks, syncs bundled assets, compiles the native
device archive and verifies its actual Mach-O platform before packaging. Its
unsigned archive/IPA and source/hash manifest are private, retained for three
days, and cannot be installed directly.

[Device build 42398769744](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42398769744)
passed on 7 November for source `54619f76f3ae2d05a34679d9c4c138d50ce7c0a4`:
lint, mobile/theme tests, private-data check, mobile sync, Release archive and
platform/package verification. The app targets arm64 iPhoneOS, SDK 26.2,
minimum iOS 15.0. Its 6,991,074-byte unsigned IPA and 10,472,913-byte archive
were downloaded under
`/Users/oniko/Downloads/PineVela-iOS-device-42398769744/selected/`.
Both matched their manifest hashes and passed local ZIP CRC checks. The IPA's
actual Mach-O platform was independently verified as iOS device (platform 2).

[Device testing](ios-device-testing.md) describes delivery requirements and
real CAPTCHA/login/OTP/session/logout acceptance. Production provider settings
remain unchanged; no real-account credentials enter CI. This build preparation
does not establish physical-device runtime or successful account access.

## iPhone feature-parity work

The owner asked whether every Android feature is complete on iPhone and then
authorized continued implementation. [Feature status](ios-feature-parity.md)
distinguishes shared bundled workflows from verified iOS behavior. Complete
parity is not established: Google integration, native push activation, rich
notification images and authenticated/device-specific acceptance remain open.

Prepared direct APNs transport, iOS permission/token/tap handling, durable
notification-installation storage in a separate Keychain item, and an expanded
private platform constraint. Android FCM, browser push, preference choices and
account/session/context authorization remain in place. Expired-token handling
now guards the endpoint hash, APNs invalidation time and worker lease before
disabling a grant. Local push/Android/browser fixtures passed (21 checks),
TypeScript, full web/backend/mobile build and iOS sync passed, and the Swift
core typechecked locally with a writable module cache. [Native/SQL run 42407643679](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42407643679)
passed for source `1a45779b2aa5d97121855acf5a7a0da07571e472`: 13 Swift core,
five native and two UI tests on each selected iPhone, plus 12 real PostgreSQL 18
fixture checks. Native checks exercised the actual notification Keychain and
trusted bridge without registering with APNs. Existing entry/material/keyboard/
theme-relaunch checks remained green. Camera/photo/location purpose descriptions
now cover existing shared controls; hardware permission behavior is not verified.
The updated unsigned [device build 42408768003](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42408768003)
passed for the same source. Its IPA/archive matched manifest hashes and local
ZIP CRC checks; its actual arm64 iPhoneOS platform, production APNs build setting
and permission strings were verified. Files are retained under
`/Users/oniko/Downloads/PineVela-iOS-device-42408768003/selected/`.
Native/SQL logs remain under `PineVela-iOS-checks-42407643679/selected/` in Downloads.

No real push credential was created or inspected, and no APNs provider, production
backend, migration, account data or live notification settings changed.

## Verified native Google source — 7 November 2026

The owner corrected the Google account to Andyheller. Its project `pinevela`
contains the exact existing web client used by Android/backend. Created only
**PineVela iOS**, bundle `app.pinevela.mobile`, and verified the saved public
client ID and bundle ID; existing clients were unchanged. No secret was inspected.

Added native GoogleSignIn 10.1.0, private PKCE/nonce-bound exchanges, strict
whole-response/fresh-cookie-pair commit and the existing account-unmount gate.
Server source now accepts `ios` alongside Android without changing account,
Terms or authorization rules. Cold Google URLs never reach JavaScript. Local
Swift core typechecking, TypeScript, full build/iOS sync, 36 mobile and 21 Google
server fixture checks passed. Hosted and live verification are recorded below.
No test account was authenticated or created.

[Native/SQL run 42412893429](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42412893429)
passed source `a85da99a4254025dac52515a05d2e6dfe231d718`, including 19 Swift core
checks and six native plus two UI checks on each selected iPhone. Google SDK
compilation and the actual Info/cold-return check passed. Existing UI/material/
keyboard/theme checks stayed green. The same source's unsigned
[device build 42413298892](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42413298892)
passed; local IPA/archive hashes and CRCs, physical arm64 iPhoneOS platform,
Google SDK/privacy resource and OAuth registration were verified. Current files
are in `PineVela-iOS-device-42413298892/selected/` in Downloads.

The owner-approved two-line backend update is live, preserving the CAPTCHA fix
and all bytes outside nativeGoogleAuth. A fresh baseline match, copied original,
verified stage and preserved original preceded replacement. The existing Node
app was restarted at 22:00 UTC on 7 November and showed started on 22.23.4.
The live and both original hashes were rechecked after restart.

All 20 public readiness checks pass, including iOS/Android starts, existing
homepage/CAPTCHA behavior and invalid proof/Terms/client/cross-site rejection.
Direct backend backup paths return 404; bare names return the exact public app
HTML via the existing SPA fallback. Local sanitized deployment/rollback evidence
is in `PineVela-iOS-Google-20261107/live-bundle/` in Downloads. No real provider
sign-in or account creation occurred. Apple signing, actual device acceptance,
live push activation remain pending. The separate manager Google-enrollment popup
is a loopback-only development exception, not a production iOS parity gap.
See [Google sign-in implementation and activation](ios-google-sign-in.md).

## Design direction to preserve

Keep the existing layout, fonts, artwork, navigation geometry, controls, role
routes and account workflows. Preserve white/blue light mode, navy/yellow dark
mode, the system preference, and gold merchant acquisition buttons. Keep fields
and primary actions readable; do not turn every content card into glass.

The welcome card now has a native `UIVisualEffectView` backing, using
`UIGlassEffect` on iOS 26, native blur on older iOS and a solid accessible
fallback. It uses the same bundled artwork and measured card bounds, with all
React text, buttons and routes retained. Native material handover happens only
when WebKit and native viewport sizes match. Login/More surfaces still use
WebKit blur/highlights. The actual bundled welcome
activated native Liquid Glass on the hosted iPhone 17 Pro. Safe-area layout and the
main UI flows and saved-theme relaunch now pass on both selected iPhones;
do not report all app chrome converted.

The generated Capacitor app icon and splash have been replaced with PineVela's
existing icon/mark, with white/navy launch colors. A clearly labeled disconnected
browser preview is available at `http://127.0.0.1:4173/`; its source/build lives in
an isolated temporary copy, and does not replace the connected iOS bundle.
The preview now shares `NativeAuthEntry`, so the login logo returns to welcome.
Native Help/FAQ use a full-height flex layout with the footer at the bottom.
Real Firefox checks passed in exact 393×852 and 375×667 iframe viewports:
clicking either the login brand icon or wordmark returns to welcome, Help
reaches the bottom edge without horizontal overflow, and preview account
submission stays disabled. Removed the hard diagonal background bands from
iOS and preview login/signup, keeping their white/navy canvas, artwork and
glass card. Real Firefox checks passed in both themes at both phone sizes,
without horizontal overflow; all 18 theme tests passed. The updated preview
was reopened for the owner.
The existing themes, account forms and production workflows are preserved.

## Verified on this Mac

- `npm run lint` — passed after restoring configuration, and after iOS edits.
- `npm run build` — passed for web, backend and both workers.
- `npm run build:mobile` and `npm run ios:sync` — passed.
- `npm run test:mobile` — **35 passed**, including intercepted provider/database
  tests, native fetch policy, CAPTCHA isolation, OTP and bundle checks.
- `npm run test:theme` — **18 passed**, including existing palette and accessibility
  checks. These do not establish visual correctness on an iPhone.
- `npm run check:private-data` — passed for the staged source.
- Swift frontend parsing, plist/project linting, storyboard/scheme XML parsing
  and workflow YAML parsing — passed. Swift parsing is not an iOS SDK typecheck.

Existing mobile bundle size warnings remain; no unrelated dependency or
bundling upgrade was made.

## Verified on the hosted Mac

[Build 1](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42371181200)
completed successfully on 7 November 2026. Its exact source checkpoint is
`ce2096b5a3c6e93a6121d77064c1a8e53411056e` (the app implementation remains
`b6fc614`, followed by setup documentation and a workflow comment).

- Hosted `macos-15`, **Xcode 26.3 / build 17C529**, iPhoneSimulator 26.2 SDK.
- Clean `npm ci`, TypeScript check, web/backend build and iOS mobile sync passed.
- Mobile tests **33/33**, theme tests **18/18** and private-data scan passed.
- Unsigned Debug Simulator app compiled and packaged successfully. Its bundle
  ID is `app.pinevela.mobile`, display name PineVela, minimum iOS 15.0.
- The only Xcode warning reported no AppIntents metadata dependency; compilation
  succeeded. This app does not yet implement AppIntents.
- Downloaded and CRC-checked `PineVela-simulator.zip` (7,443,055 bytes). The app,
  `.xcresult` and Xcode log are saved outside source control at
  `/Users/oniko/Downloads/PineVela-iOS-build-42371181200/`.
  GitHub's copy expires on 10 November 2026 at 12:10 UTC.

That baseline verifies an actual iOS SDK compile only. Later runtime results
are recorded above: native startup, Keychain, glass handover, signup keyboard,
UI navigation and appearance restoration pass on both selected iPhones. No
real-account login, actual Google/iOS push delivery or distribution signing has
run. The baseline ZIP is an unsigned Simulator `.app`,
not an iPhone-installable IPA or an interactive remote Simulator service, and it
cannot run on this Monterey Mac.

## GitHub setup

GitHub is installed/enabled in Codex. GitHub CLI 2.103.3 is authenticated as
`Andyheller2k`, using the macOS keyring and HTTPS Git. The owner explicitly
approved creating and uploading the checked source to the private repository
[Andyheller2k/pinevela-ios](https://github.com/Andyheller2k/pinevela-ios).

The uploaded checkpoint is `b6fc614566c57b6c148368b58c4fafe204d1a593` on the
default branch `ios-development`: 1,339 tracked files, 34.3 MiB of source/assets.
Private credentials, customer/runtime data, dependencies, generated bundles and
signing material were excluded. The remote commit and private visibility were
verified. GitHub's connected app does not yet expose this newly created private
repository, so repository push and Actions operations use the authorized CLI.

Actions is enabled and the manual workflow is registered. The first dispatch
completed successfully. No billing, signing, production or deployment settings
have been changed. To compile a later implementation checkpoint:

```sh
gh workflow run ios-simulator.yml --repo Andyheller2k/pinevela-ios --ref ios-development
```

## Next action and remaining implementation

1. The contact-link runtime checks, Simulator preview and unsigned iPhone
   package are complete and verified. The existing Appetize entry is updated;
   owner acceptance of the new preview remains pending. Preserve source/build
   hashes together.
2. Continue the document-export and permission audit, and owner acceptance of
   signup/OTP, logout, Google sign-in and role-specific workflows. Resident login,
   session restoration and the one-time welcome are already owner-confirmed in
   Appetize; that is separate from installed-iPhone acceptance.
3. CAPTCHA and Google compatibility updates are live. Native Google and APNs
   source are implemented. APNs migration/backend/provider activation remains
   pending; do not change live settings without a concrete reviewed rollout.
4. Resolve Apple Developer enrollment, then signing, physical-device testing,
   notification delivery, TestFlight and App Store submission. Full feature
   parity is tracked in [feature status](ios-feature-parity.md).

## References checked

- [Apple Xcode requirements](https://developer.apple.com/xcode/system-requirements).
- [Capacitor 8 requirements](https://capacitorjs.com/docs/updating/8-0).
- [Apple Liquid Glass guidance](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass).
- [GitHub hosted runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)
  and [billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions).
