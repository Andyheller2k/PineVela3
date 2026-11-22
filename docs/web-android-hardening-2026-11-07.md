# PineVela web and Android update — 7 November 2026

This update improves shared requests, maintenance decisions and Android photo
delivery. Cloudflare protection is already live; application changes are local
until the hosting update is installed.

## Changes

- Patched dependency advisories and aligned Capacitor core, Android and CLI 8.6.0.
- Added cancellation compatibility for supported older WebViews/browsers,
  retained caller headers and rejected malformed successful API responses.
- Stopped intermediate image uploads from refreshing every account dashboard.
  Android public card/thumb reads use a separate bounded lane and retain
  conditional disk caching. Private image authorization/cookie isolation remains.
- Added resident repair follow-up, inline staff errors and duplicate-submit
  guards. Completion uses the canonical server receipt. Maintenance filed dates
  now use the actual report timestamp.
- Removed notification bodies from toast persistence and clear the retired
  text cache. Persisted seen/read records contain account/notification IDs only.
- Android seller pages show existing entitlements without plan checkout links.
  Website plan checkout/admin prices and existing physical marketplace order
  flows remain. The Android bridge blocks digital seller checkout initialization.

## Verification

| Check | Result |
| --- | --- |
| TypeScript, web/server/worker builds | Passed |
| Security regressions | 189 passed |
| Client request, privacy and seller-plan checks | 8 passed, included above |
| Isolated maintenance HTTP/database/RLS | 59 passed |
| Actual maintenance dashboard browser workflow | 9 passed |
| Dependency audit | 0 advisories |
| Android unit tests | 11 passed |
| Android transport/cache/session instrumentation | 31 passed |
| Signed Android APK/AAB builds | Passed; production package/SDK verified |
| Private-value and packaged test-CA scan | 0 matches |
| Expanded Android runtime verification | Incomplete; emulator System UI ANR, remaining checks deferred by owner |

Maintenance tests use real local PostgreSQL, GoTrue and Express. Only Storage
transport bytes and initial housing relationships are fixtures; all external
requests are blocked. Production accounts, complaints and messages were not
modified. Browser checks use actual built dashboards and authenticated cookies.

The expanded native run reached 39/40 passing checks; Android's own System UI
ANR dialog dimmed the navigation-color screenshot. A fresh run with compilation
stopped also encountered a System UI service ANR and stalled in the test's idle
wait. Native thread diagnostics identified that wait. The owner asked to leave
the emulator issue aside. No color assertion was removed or weakened, and no
complete runtime pass is claimed. Signed-release startup and genuine Google
login still need verification on a physical phone.

The scoped static scanner also produced heuristic findings. Its notification
text-storage finding was fixed. Examples of false positives include SVG namespace
URLs, field-label strings classified as secrets, legitimate account-scoped UI
preferences, delegated origin checks and React data-loading functions mistaken
for WebView HTML injection. Certificate pinning/root detection were not added
as speculative changes. This audit is not a claim that the application has no
remaining security risks.

## Hosting installation

1. Back up `dist-supabase`, `dist-supabase-backend`, `package.json` and
   `package-lock.json` in the existing `pinevela-app` directory.
2. Extract the hosting ZIP into that directory. Retain the existing `app.cjs`,
   environment variables, private `.security` files and database configuration.
3. In cPanel → Setup Node.js App → the PineVela application, run **NPM Install**
   before restarting Node. This update includes dependency patches; replacing
   the two build folders alone does not update the installed server dependencies.
   Where a shell is available, use the application's existing Node virtual
   environment and `npm ci --omit=dev`.
4. Restart Node, reload PineVela and verify the maintenance flow. No SQL migration
   is required for this update. Roll back the backed-up files and matching
   dependencies if the application fails its health check.

The Android APK and AAB belong outside the hosting ZIP. Earlier development APKs
and Mac/iOS handoff archives are retained separately. Private sender, signing,
database and Cloudflare credentials are excluded from release archives.

## Android publication gates

The APK/AAB are signed release candidates, not an approved Play Store release.
Production Google sign-in requires an Android OAuth client for
`app.pinevela.mobile` in the existing PineVela Google project. The current upload
certificate SHA-1 is
`95:E0:5C:3A:1C:D5:04:BE:E5:70:F3:C5:D2:4B:2B:CE:49:59:33:2A`.
The existing debug client uses another package/certificate. After enabling
Play App Signing, register its app-signing SHA-1 too if it differs.

Complete a physical-phone check, Play Console signing/review, app access,
privacy/Data safety and required testing before public release. The owner is
creating the release OAuth client; completion and actual release Google login
are not yet verified. Keep a secure private
backup of `.security/android`; it is intentionally absent from every ZIP.

The existing-plan Android choice follows the distinction between paid app
features and physical goods/services in Google's [Payments policy](https://support.google.com/googleplay/android-developer/answer/9858738)
and [billing guidance](https://support.google.com/googleplay/android-developer/answer/10281818).
Store acceptance still depends on the submitted application and Play review.

Cloudflare configuration, DNSSEC evidence and origin limits are documented in
[Cloudflare protection](cloudflare-protection-2026-11-07.md).
