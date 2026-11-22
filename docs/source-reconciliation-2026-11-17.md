# Source reconciliation — 17 November 2026

The Ubuntu working folder now combines the latest inspected iOS repository
changes with the existing local web/Android hardening work. GitHub and cPanel
were inspected; this task did not publish code, restart hosting or apply SQL.

## Compared versions

| Source | Inspected version |
| --- | --- |
| `Andyheller2k/PineVela3`, `master` | `c6c98651e80019fe38a12691eaaa248f46af117c`; unchanged since 6 November |
| `Andyheller2k/pinevela-ios`, `ios-development` | `aad5cb75d3bc028210235d9486260228bacae5f4` |
| Additional `release-audit-20261112` changes | `102d4457ba3eb108468713aff1f919d6d1711ae9` |
| `android-dev-apk-20261111` | `04aea276b9ab97ecee90a36a0b04490e2ea9039a`; no unique diff against iOS development |
| `ios-package-20261111` | `4cdc2205fe1ae70ec454cf59d156f2fe2918b00c`; no unique diff against iOS development |

The default-branch archive was downloaded through the owner's authenticated
GitHub session and pinned by commit and SHA-256. The additional audit diff was
reviewed and its existing-file base blobs matched the downloaded source.
The preserved 6 November Mac transfer supplied the common ancestor for merging.

## Local changes

174 files were imported or merged. This includes the iOS Swift/Xcode project,
notification extension and tests; shared navigation glass, welcome-art loading,
support/scroll/map changes; item/service detail components and legal chrome;
native iOS Google/CAPTCHA and APNs source; and the associated verification tools.

Nine files combine changes from both environments: `package.json`,
`tsconfig.json`, `GoogleAuthButton`, `MarketplaceInbox`, and the admin, resident,
staff, unified-login and user dashboard components. Forty-two other locally
changed files retain the earlier hardening work.

The dependency merge adds only `@capacitor/ios` 8.5.3. Core/Android/CLI stay at
the locally patched 8.6.0 versions. The imported iOS project retains its tested
Swift Capacitor 8.5.3 pin; no Linux operation regenerated that Xcode project.
Existing Android Firebase configuration, generated files, test CA, private
signing material, credentials and previous release archives remain in place.

The imported browser helper waited 220 ms before measuring a buyer card whose
entrance animation lasts 300 ms. Its final-geometry check now waits for the
actual finite animation and paint to finish. All existing assertions remain.
This is a local test-tool adjustment relative to GitHub.

Backups of the original local changes and every overwritten source file are
under `.security/reconcile-20261117/`. The inspected hosting files and exact
GitHub archive/diff are retained there too. Keep that directory private.
Current source hashes and comparison results are in
`docs/verification/source-reconciliation-2026-11-17/`.

## Hosting findings

The actual cPanel `pinevela-app` package manifest matches the pre-sync local
7 November package. The hosted frontend entry points to
`/assets/index-DQjRJOBp.js`; its raw entry SHA-256 is
`b89512076cb779bf8ca30c89b8d02403c01d9fd5aa8db30990b6bf064892c3f0`.
The complete deployed server bundle was downloaded and verified as SHA-256
`0fd11c21ab4fbae3e5c0d8a787997c567bb4394ed82812cadd7d47bb6d71c5fd`.
It includes native Google source but not the newer APNs sender module.

Anonymous live checks returned 200 for the homepage, main JavaScript and health,
and 401 JSON for signed-out `/api/auth/me`. The rebuilt local frontend differs
from the deployed entry. Source, dependency manifests and deployment are thus
distinct checkpoints; no full hosting/source match is claimed.

The iOS push migration `20261107190000_ios_device_push.sql` is now present
locally. Its live application status was not checked and no migration was run.
The existing APK/AAB files remain earlier builds; this source sync did not
produce or install a replacement APK or rebuild iOS.

## Verification

TypeScript, the web/server/worker build, mobile build and Android asset/plugin
sync pass. Regression suites pass: 189 security, 47 mobile, 23 push, 18 theme,
6 market-access and 11 Android Java unit tests. A scan of 951 source/build files
against 15 known private values found no matches.

The dated dependency audit reports four high dependency entries tracing to one
[picomatch advisory](https://github.com/advisories/GHSA-fc5q-39xc-vjpf), reviewed
on 17 November. The advisory lists no patched version for installed 4.0.7.
This dependency was present before the sync; the iOS addition did not introduce
it. No speculative Vite downgrade or dependency replacement was applied.
Do not reuse the older zero-advisory result as a current claim.

The actual browser run passes 63 market-detail, legal-page and chat-feedback
scenarios in both themes and multiple screen sizes, with 47 screenshots. It uses
synthetic local fixtures and makes no production account writes. Native iOS
compilation, real provider sign-in and physical-phone acceptance were not
repeated on Ubuntu. Git history is retained and the reconciliation is an
uncommitted working-folder update.
