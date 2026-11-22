# Web and Android hardening — 7 November 2026

Continuation: the working source was reconciled with the Mac/iOS GitHub work on
17 November. Read `docs/source-reconciliation-2026-11-17.md` before resuming;
the older builds and dependency-audit results below describe their dated snapshot.

Requested scope: investigate and fix confirmed security, responsiveness, image
lifecycle/cache and network issues; verify the resident/manager/staff maintenance
workflow; then prepare and verify a production Android build.

Starting checkpoint: `c6c9865` (`nearby`). Existing Mac/iOS handoff additions are
uncommitted and must remain intact. The current production host is pinevela.app.

## Plan

1. Inspect server/native authorization, dependency advisories, shared network and
   media paths, dashboard lifecycles and Android release configuration.
2. Record reproducible findings and make focused fixes without weakening RLS,
   session isolation or media privacy. Add meaningful regression checks.
3. Test maintenance reporting, dispatch, staff accept/decline/reschedule/complete,
   resident confirmation/follow-up and manager closure, including denied actors
   and invalid states. Use an isolated real database/HTTP/browser fixture for
   mutations; never manufacture complaints or staff changes in production.
4. Run relevant security/unit/browser/native checks, compare performance/network
   evidence and review the final diff. Package a reviewable web update.
5. Verify release signing, identifiers, SDK, debug/test exclusions, private data
   and actual emulator startup. Save Android release artifacts in releases/android.
   Record external Google OAuth/signing/Play policy gates explicitly; a successful
   build alone is not proof of store acceptance or genuine release Google login.

## Status

- Focused audit fixes and local web/native builds are complete. Remaining
  emulator checks were deferred by the owner after System UI ANRs. No app
  deployment, production database mutation or store submission occurred.
- Xcode/iOS work remains with the separate Mac handoff.

## Verified findings and work so far

- Baseline TypeScript and all 181 security tests passed before changes.
- Updated the affected dependency patches, including aligned Capacitor
  core/Android/CLI 8.6.0. `npm audit` changed from nine advisories (one high)
  to zero. This is dependency evidence, not a claim of zero application risks.
- Added cancellation helpers for browsers without `AbortSignal.any`/`timeout`,
  retained supplied `Headers`, rejected malformed successful API responses and
  stopped intermediate photograph uploads from refreshing every dashboard.
  Two actual HTTP/cancellation regression tests pass.
- Added resident repair follow-up controls and prevented historical completion
  photographs from presenting a follow-up ticket as repaired. The isolated
  HTTP/database and built-dashboard browser workflows now verify this behavior.
- Android public card/thumb photographs now use an independent bounded request
  lane without private cookies. Private photographs retain serialized cookie
  rotation; anonymous 404 falls back to authorized private delivery. Added real
  transport regressions for concurrency and cookie isolation; emulator run is
  in progress. Existing public disk cache must continue revalidating access.
- The raw Capgo scan includes server-side and generated-file false positives.
  Its saved report was sanitized. The scoped client scan and manual review are
  recorded in `docs/verification/web-android-hardening-2026-11-07/static-triage.json`.

## Current continuation checkpoint

- Final TypeScript, web/server/worker builds and all 189 security tests pass.
  The dependency audit still reports zero advisories. Eight client tests cover
  request headers/cancellation, notification privacy and Android seller markup.
- Genuine isolated PostgreSQL + GoTrue + HTTP maintenance verification passes
  59 checks, including positive/negative ownership, every workflow transition,
  evidence ownership, ratings, notices and RLS. The built dashboard browser run
  passes nine workflow checks with actual cookies and no API mocks.
- Corrected the canonical maintenance `date` alias; the resident UI had shown
  `Invalid Date`. Staff decisions now use a synchronous in-flight guard and the
  server receipt; decline/extension/completion errors appear below their fields.
- Toast deduplication previously persisted notification bodies, which can contain
  room keys. It now persists account/notification IDs, removes the old text cache,
  and retains scoped read preferences. Regression tests pass.
- The owner chose existing-plan access for the first Android store release.
  Android seller plan/activation checkout links are absent; website purchases
  remain available. The actual native bridge rejects seller checkout initialization.
  iOS policy remains a separate Mac release decision.
- Signed APK and AAB candidates exist under `releases/android/`, package
  `app.pinevela.mobile`, version 1.0/code 1, min SDK 24/target 36. Both signatures
  verify. The APK is non-debuggable. Private signing material is owner-only in
  `.security/android/`; never put it in source or hosting archives.
- Artifact scan: 1,793 files, 15 known private values checked, zero matches;
  the final APK's assets match the current mobile build and omit the test CA.
- Initial transport/cache/session instrumentation: 31/31 passed. The expanded
  native run passed 39/40; the navigation-color check failed because Android's
  own "System UI isn't responding" dialog dimmed the screenshot. Pixel/focus
  diagnostics and the actual screenshot identified this environment failure.
  Kernel OOM evidence accompanied concurrent emulator/build workloads on the
  8 GB host. No app-color change or weaker pixel assertion was introduced.
- The bounded final runner was `pinevela-hardening-final-20261107.service`, with
  private worker `.security/hardening-jobs/final_worker.py`. It explicitly sets
  the Node PATH, SDK and Java 21, finishes all compilation before booting the
  emulator with a temporary 2 GB override, then uses direct adb instrumentation
  without Gradle. Read `final-pipeline-progress.json` and actual native results;
  inspect the service in the host namespace before starting another runner.
  One initial service attempt lacked npm in its systemd PATH; it ran no tests
  or builds and was corrected before the final run.
- The fresh run compiled successfully (189 security tests, TypeScript, web/mobile
  builds and 11 Android unit tests). The emulator again reported a System UI
  service ANR. JDB identified the test waiting in `Instrumentation.waitForIdleSync`
  while the app main thread was drawing. The owner said to leave the emulator
  issue aside. No test assertion was relaxed. Actual partial counts and the
  preserved timeout report are in `android-final-verification.json` and
  `android-emulator-attempt.json`; no full runtime pass is claimed.
- The production candidate was installed in the owned emulator without clearing
  account data. Its Development update did not finish before runner cleanup;
  the current Development APK is saved separately for later installation.
  Signed-release startup is not verified. Test packages and the owned emulator
  were cleaned up. Production Google OAuth awaits the owner's release-client
  confirmation. Play Console signing/review and a physical-phone pass remain gates.
- Current upload-key SHA-1 (public):
  `95:E0:5C:3A:1C:D5:04:BE:E5:70:F3:C5:D2:4B:2B:CE:49:59:33:2A`.
  The debug OAuth registration does not register this certificate. Google Play
  App Signing may use a different app-signing certificate after upload.

## Cloudflare protection verified

The owner authorized configuration in signed-in Brave/Chrome and explicitly
approved the temporary DNSSEC transition after automatic approval review required
that clarification. A 30-day token scoped to PineVela DNS Edit, Zone Read and
Zone Settings Edit was created, verified and saved owner-only under
`.security/cloudflare/`. Never put its contents in reports or release archives.

The complete Spaceship UI inventory (21 product/custom entries, including two
SPF product fragments) was verified against its authoritative DNS. Cloudflare
now has all 20 effective records, including merged SPF, DKIM, mail delivery,
Google ownership, preview aliases and provider verification. Original records,
settings and individual write receipts are backed up privately. FTP, WebDisk,
mail and preview remain DNS-only; Universal SSL does not cover `www.preview`.
Production root/www are proxied after verification of their active Universal SSL
certificate. Cloudflare activated at 13:19 UTC on November 7.

Full (strict), HTTPS redirect, minimum TLS 1.2 and respect for existing cache
headers were applied. Existing origin certificates verified for root, www,
preview and www.preview. The old DS record was removed and absence verified at
all five parent servers plus Google/Cloudflare resolvers. Spaceship accepted
`karsyn.ns.cloudflare.com` and `mark.ns.cloudflare.com` on November 7.

DNSSEC was restored with Cloudflare's cryptographically matched replacement DS;
Google and Cloudflare recursive resolvers both validated it (`AD=true`) at
13:49 UTC. Homepage, public API and photographs returned 200 through the actual
edge; signed-out account bootstrap remained 401 JSON and private paths 403.
Android's okhttp and Chrome client signatures passed. Browser Integrity Check
rejects Python's default signature (1010); it was retained after confirming the
actual app clients. See `docs/cloudflare-protection-2026-11-07.md` for evidence
and operational limits. Hosting origin firewall and visitor-IP handling remain
unverified; no claim is made that direct origin access is restricted.
