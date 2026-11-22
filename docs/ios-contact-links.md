# iPhone contact links — 11 November 2026

The bundled iOS app uses `capacitor://localhost`. Its URL origin can be the
opaque string `null`, shared by `mailto:`, `tel:` and other unrelated schemes.
The old click/popup handler compared those origin strings and the native
destination policy accepted HTTPS only. Existing email and call actions could
therefore do nothing on iPhone.

The adapter now compares protocol, hostname, port and absence of credentials for
local documents. On iOS, ordinary email and phone actions use the existing
`PineVelaTransport.openExternal` handoff. The native validator independently
accepts one plain email recipient or a five-to-fifteen-digit telephone number,
with an optional leading plus. Phone presentation spaces, parentheses, dots and
hyphens are removed. Control characters, dial commands, extensions, mail
headers/attachments, other schemes and malformed destinations are rejected.
Existing HTTPS links retain their validation. Android retains HTTPS-only
handoff; the website does not install this adapter.

The operating system handles the external app. If handoff fails, the bundled
app displays a short message instead of silently swallowing the action. No
external page replaces the privileged WebView. The existing main-frame bridge
gate, private API transport, session cookies and server permissions are retained.
The copied legal-page policy also handles malformed links without throwing.

## Verification

Local TypeScript, mobile build/iOS sync, 47 mobile checks, 18 theme checks and
Swift core typechecking passed. [Preview run 42997590174](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42997590174)
passed 24 Swift tests and 12 in-app tests for source
`d35c9d90f9d9873b7c9ffad73bdc7cf7945341ee`.
[Device build 42997615408](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42997615408)
also passed. Both retained packages matched hosted hashes and passed ZIP and
actual binary platform checks. See [preview](ios-browser-preview.md) and
[unsigned device package](ios-device-testing.md).

Three Swift tests cover valid contact normalization, retained HTTPS links and
rejected destinations. Six JS checks cover opaque origins, scheme dispatch,
rejections and Android behavior. The in-app WebKit test exercises the actual
bundled click and popup handlers, intercepting only the external-opening bridge
call. It checks destinations, prevented WebView navigation and missing-handler
feedback. It does not call a number, send mail or open an external website.

Real Phone/Mail handoff remains a physical-device acceptance step; a browser
Simulator may lack those apps or a configured mail account. Apple enrollment
remains blocked as confirmed by the owner on 11 November. No signing credential,
production backend, database or notification provider change is part of this
checkpoint. Document export and other outstanding acceptance are tracked in
[feature status](ios-feature-parity.md).

References: [Apple phone links](https://developer.apple.com/library/archive/featuredarticles/iPhoneURLScheme_Reference/PhoneLinks/PhoneLinks.html),
[Apple mail links](https://developer.apple.com/library/archive/featuredarticles/iPhoneURLScheme_Reference/MailLinks/MailLinks.html).
