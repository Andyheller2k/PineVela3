# PineVela web app entry verification — 18 November 2026

Published on pinevela.app and merged through [pull request 2](https://github.com/Andyheller2k/pinevela-ios/pull/2), commit `ec6bfd989a1e37d9413149b6c9a522112f4e24f3`.

Installed web apps reuse the glass welcome page and resume a valid server-verified account instead of displaying the login form after launch. Expired sessions return to welcome; temporary session-check failures show retry. Normal browser login remains as before. Public item headers now use their light or dark palette from the first paint.

Verification passed:

- TypeScript and targeted session, request, theme, UI and worker checks.
- 25 installed-entry/header, 52 web marketplace/legal and 30 Android web-bundle browser scenarios, using loopback-only synthetic accounts and native bridge fixtures.
- All 29 checked live assets match the tested build; the API health check passed. Live light-mode header colors and absence of sideways overflow were checked at the screenshot's width.
- All 13 follow-up source files match the merged GitHub branch.
- Signed Android APK and AAB built; APK signer matches the existing upload certificate and AAB integrity verified.

The browser scenarios do not establish real provider authentication, physical home-screen installation, a completed purchase or physical-device acceptance. No store submission was made. iOS requires a new build on the Mac using the updated source.

The server backend, session cookie policy, authorization and RLS were not changed. No SQL migration or dependency installation is required for this frontend update. Hosting rollback backups and previous hashed assets are retained.

Full results and artifact hashes are in [report.json](report.json). Example screenshots are from the isolated browser fixtures.
