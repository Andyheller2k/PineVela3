# iOS CAPTCHA backend update — 7 November 2026

## Scope and verification

The owner-approved update is live on pinevela.app. It changes only the compiled
**supabase/nativeCaptcha.ts** handler: allow exactly **https://localhost** and
**capacitor://localhost** in the embedding CSP and initialization protocol, then
reply to the accepted parent's exact origin. Source-window, random-channel,
shape and token bounds remain enforced. The existing Cloudflare/Supabase proof
validation and replay guard remain active.

TypeScript, all 36 mobile tests and ten targeted CAPTCHA/auth-protection/public-framing
tests passed. Update and rollback patches both passed an isolated dry run and
restored the exact expected files.
These are protocol/security checks with a synthetic widget, not a real
Cloudflare solve. The earlier hosted iPhone suite verified WebKit's actual
capacitor://localhost message origin on both iOS 26.2 and iOS 18.5.

After the deployment and restart, all eight public readiness checks passed at
17:35 UTC on 7 November 2026: HTTP 200, exact Android/iOS origins in the framing
policy and protocol, no blocking proxy framing header, no-store/no cookies,
matching script nonce, referrer/nosniff protections and enabled public Turnstile
configuration. The check sent no credentials or account mutations. To repeat:

    npm run ios:check:backend

This checks the public page, script nonce, framing headers and configuration.
A green result still needs a real iOS challenge and account-flow acceptance;
it cannot prove Supabase's CAPTCHA dashboard setting or real proof validation.

## Review package

The isolated update is in:

    /Users/oniko/Downloads/PineVela-iOS-CAPTCHA-update-20261107/

The top-level source patch and reverse patch target the verified handoff.
The **live-bundle/** subdirectory contains the actual deployed API backup, the
prepared replacement, exact review diff, hashes and compiled-module check report.
These private local artifacts are kept outside source control. They include no
runtime data or environment files.

## Verified production deployment

cPanel inspection found the existing **pinevela.app/** production application,
Node **22.23.4**, root **pinevela-app**, startup **app.cjs**. The startup wrapper
matches the transferred source exactly and imports
**dist-supabase-backend/supabase-server.mjs**. The deployed source directory
contains migrations rather than the TypeScript application source.

The original live API bundle differs from a full local rebuild, but its native
CAPTCHA module matched the baseline exactly. The deployed replacement uses that
actual live bundle and changes only the matching module. All bytes before and
after it are unchanged. The change adds 93 bytes; no source-map file was deployed.

- Original API SHA-256: 4a8d52b99021a0c16610e29016426b3fb9f8e58d05e7ae7fcbb76f42f3314fe2
- Deployed API SHA-256: 4d5b5e243c357449808f9f40c06316383da30b6bef31d02de9a00700cba7401b
- Both full bundles pass Node syntax checking. The exact compiled candidate
  module passes seven HTTP/CSP checks plus Android/iOS initialization, exact
  reply-origin and rejected foreign/sibling-frame checks. These use a synthetic
  public configuration and proof; they make no provider or account requests.

The owner explicitly approved the update, backup and brief restart. Completed:

1. Re-read the current live API and required its exact original hash.
2. Copied and hash-verified the original in the backend directory as
   **supabase-server.before-ios-captcha-20261107-173039.mjs**. Uploaded the
   candidate under a unique staging name and verified its complete hash.
3. cPanel refused to rename over an existing filename. Preserved the current
   file as **supabase-server.replaced-ios-captcha-20261107-173039.mjs**, renamed
   the staged candidate into place and verified the deployed hash. Both server
   backups are outside the public frontend; public requests for each returned 404.
4. Restarted only the existing **pinevela.app/** Node app. cPanel showed
   **started (v22.23.4)** afterward, and the public response served the new
   exact-origin policy and protocol.
5. All eight public readiness checks passed. The homepage returned HTTP 200,
   the React root document, **frame-ancestors 'none'** and **X-Frame-Options: DENY**.

The startup wrapper, dependencies, environment, private data, public frontend,
provider settings and database were left unchanged. HTTPS certificate
verification remained enabled. No migration or account request was sent.

The local **live-bundle/** directory retains **deployment.json**,
**public-readiness.json**, **public-homepage-check.json** and
**public-backup-check.json** with sanitized results. The original local bytes
and both server backups remain available for rollback: preserve any changed
current file, restore the verified original as **supabase-server.mjs**, verify
its original hash, restart the same app and recheck. Rollback was not needed.

## Following acceptance

With an owner-approved test account, check real iOS CAPTCHA, invalid and valid
sign-in, signup/email OTP, cancellation/background return, session restoration
and logout. Keep proofs/passwords/tokens out of logs and screenshots. Current
Simulator artifacts establish the entry UI and native session machinery, not
successful real-account access. Google iOS OAuth and APNs remain separate work.

References: [Supabase CAPTCHA](https://supabase.com/docs/guides/auth/auth-captcha),
[postMessage origin matching](https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage),
[CSP frame ancestors](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors).
