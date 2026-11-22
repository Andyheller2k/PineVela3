# One-time welcome on iPhone — 8 November 2026

The owner confirmed resident login and automatic account restoration after
closing/reopening PineVela in Appetize. The repeated welcome card came from its WebView-only marker:
PageUserDashboard stored its one-time flag only in localStorage, while
iOS deliberately uses an ephemeral WKWebView data store.

The existing card now reads its iOS marker through the trusted main-frame
PineVelaAppearance bridge. Native storage keeps at most 128 SHA-256 hashes of
canonical account UUIDs in an app-private UserDefaults array. Each hash means
only that this device has shown that account's card; it grants no identity,
session, ownership or permission. Raw account identifiers, credentials and
customer content are not stored there. The private Keychain session transport,
authorization and RLS behavior are unchanged.

Web and Android retain the existing per-account localStorage marker. Existing
markers migrate on iOS when still present. Late replies after account changes
or unmount cannot open or mark an old welcome. Storage failures do not prevent
login or the account UI; in-document history suppresses repeat presentation.
The exact card, styles and deep-link suppression remain unchanged.

The first launch after upgrading may show the card once if its previous
WebView-only flag has already disappeared. A completely reset/recreated virtual
iPhone also resets device preferences; this is device-local presentation history,
not a server onboarding or authentication record.

The app's PrivacyInfo.xcprivacy declares only the relevant UserDefaults required
reason, CA92.1, for app-private preferences. It makes no claim to complete App
Store data-collection disclosures. See [Apple's reason definitions](https://developer.apple.com/documentation/bundleresources/app-privacy-configuration/nsprivacyaccessedapitypes/nsprivacyaccessedapitypereasons).

Five focused JavaScript checks cover a fresh ephemeral document, account
separation, web/Android behavior, migration, cancelled reads and storage failure.
Two native-core checks cover persistence across store recreation, hashed/bounded
storage and invalid selectors. The actual in-app test saves through the real
bridge, reloads the ephemeral WebView, verifies the marker remains saved and
keeps another account unseen. All account selectors are synthetic; no user
credential, customer account or production API write is used by the checks.

Local TypeScript, 41 mobile checks and Swift core typechecking passed.
[Hosted run 42484473030](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42484473030)
passed source `d5fe30a71b514799d3832fc58ebbfabceddb8de2`: 41 mobile checks,
21 Swift core tests and eight in-app checks, including the actual bridge/WebView
reload case. The exact signed ARM/Intel preview and bundled privacy declaration
were verified locally against the hosted manifest and ZIP CRCs.

The **15,341,620-byte** Simulator ZIP SHA-256 is
`510d4d5b57e9074063f93c7086d11d14be5263dc1fdc3fec5ed4dfc6fc76237e`.
Files and sanitized integrity/upload reports are retained under
`PineVela-iOS-browser-preview-42484473030/selected/` in Downloads. The update was
accepted as a new build of the existing PineVela Appetize entry and opened on
iOS 26.0. After testing the updated preview, the owner confirmed the repeating
welcome popup is gone. Resident login, reopening into the signed-in account and
this welcome-card correction are now owner-confirmed in Appetize. No server
deployment or provider change occurred. Physical-iPhone acceptance remains pending.
The first hosted attempt checked generated assets before building them; the
workflow order was corrected before the successful run above.
