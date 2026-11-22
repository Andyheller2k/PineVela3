# Browser iPhone preview

## Current package — 12 November 2026

[Hosted preview run 43102433953](https://github.com/Andyheller2k/pinevela-ios/actions/runs/43102433953)
passed for application source `7e74320c2ec8d37fd65c039043bba72e5314f8de`.
It passed 47 mobile checks, 24 Swift core tests and 13 in-app tests, including
actual WebKit support-header paint and final resident-control scroll clearance.
The accompanying shared browser run passed 68 scenarios across themes, screen
widths and portal roles, including desktop sidebar animation and map-store routing.

The ZIP is **15,447,636 bytes**, SHA-256
`51ee22cd3ae858b642b6ccea4af70e73550b0715243c4319712d2feb90a7c430`.
The exact verified copy requested by the owner is
`/Users/oniko/Downloads/pinevelaios.zip`. Full manifests, test logs and local
verification are retained under
`/Users/oniko/Downloads/PineVela-iOS-browser-preview-43102433953/selected/`.
The actual main/extension binaries contain signed ARM and Intel Simulator slices.
The owner then selected the Andyheller Appetize apps page. The verified ZIP
was uploaded there as a new PineVela entry; Appetize reported “App uploaded”
and listed PineVela. No credential or account email was collected. Interactive
acceptance of this newly uploaded build remains the owner’s next check.
This is a runnable Simulator/Appetize package; it cannot be installed directly
on a physical iPhone. Apple enrollment/signing and real-device acceptance remain pending.

[Device run 43102468403](https://github.com/Andyheller2k/pinevela-ios/actions/runs/43102468403)
also passed. The retained unsigned IPA is 7,499,288 bytes, SHA-256
`00b35d4243b506f79f6a961b6fb44a08a82b9679567e38277720081fb9ce6e93`;
the archive is 13,641,892 bytes, SHA-256
`9e26b305689aa948d5607658e71f06bb6bcf1738a242755a02bcd1d357dca359`.
Local CRC/hash, actual arm64 iPhoneOS main/extension binaries, matching versions
and extension registration passed. No installation/signing claim is made.

## Previous contact-link package — 11 November 2026

[Hosted preview run 42997590174](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42997590174)
passed for source `d35c9d90f9d9873b7c9ffad73bdc7cf7945341ee`. It passed 47
mobile checks, 24 Swift core tests and 12 in-app checks, including actual bundled
contact-link dispatch and missing-handler feedback. External opening was
intercepted by that fixture; no number was called or email sent.

The exact tested ZIP is **15,437,025 bytes**, SHA-256
`bcd57f4a2cd8c3b15da2b605d00c065842ec666e60dc90e2dba02647ff64f5ae`.
It is retained under
`/Users/oniko/Downloads/PineVela-iOS-browser-preview-42997590174/selected/`.
Local manifest hashes, ZIP CRCs, main/extension bundle IDs and signed ARM/Intel
Simulator Mach-O slices passed. This includes the existing map-store fix and
preserves the previous welcome and app workflows. The owner-authorized update to the existing PineVela Appetize entry completed;
the site reported “Build uploaded” and the new build details opened. Interactive
owner acceptance of this update remains pending. Physical iPhone installation and Phone/Mail acceptance
remain blocked by Apple enrollment/signing, as reconfirmed by the owner.

## Workflow and earlier checkpoints

The manual **PineVela browser iPhone preview (Simulator)** workflow builds the
current bundled app and notification extension for ARM/Intel iPhone Simulators on
the hosted Mac. It verifies actual bundle IDs, Simulator Mach-O architecture,
matching versions and bundled assets, then produces:

- **PineVela-browser-simulator.zip** — App.app at the ZIP root.
- **browser-preview.json** — exact source, platform, size and SHA-256.

This is a Simulator package, not an installable iPhone IPA. The workflow has
read-only repository permissions and does not upload to a browser-testing
service, use a customer account or change production. The first [run 42476329686](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42476329686)
compiled and packaged source `0337700225890b71230629ceec0e00dac51e36f5`. Its
8,976,379-byte ZIP passed hash/CRC/platform checks and was uploaded to the owner's
Appetize account on the owner's explicit request. Appetize recognized PineVela;
the user observed the secure-startup recovery message during runtime.

The first preview disabled Simulator signing, unlike the successful native runtime
checks. The preview workflow now uses the same local ad-hoc Simulator signing,
runs the existing real Keychain/launch tests in that build, verifies signatures
and packages the exact tested app. No Apple developer credential, physical-device
signing or session-storage fallback is introduced. The corrected [run 42477859449](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42477859449)
passed for source `cc8749ad3209fe4583bc79fa991f74a2441be4c2`, including all
seven in-app checks for real Keychain access, welcome startup, trusted bridge,
material, OAuth registration, notification capability and embedded extension.
The packager verified the exact tested app and extension signatures. The retained
ZIP also passed local SHA-256/CRC checks and actual ARM/Intel Simulator Mach-O
inspection; both slices contain signatures.

The corrected ZIP is **15,280,393 bytes**, SHA-256
`8564a13b38a96143c9bac908a438872cf8963b44ba1ba8ec9c32f819de6b6661`.
Its hosted manifest, native test log and integrity reports are retained under
`PineVela-iOS-browser-preview-42477859449/selected/` in Downloads. On the same
owner-authorized upload/testing scope, it was uploaded as a new build of the
existing PineVela Appetize entry. The owner confirmed that the welcome screen
now opens in the fresh preview. It was on iOS 17.2 at confirmation and was then
switched to iOS 26.0 for glass review. The owner subsequently reported successful
resident-account login and the resident portal opening in the Appetize preview.
The sign-in method was not specified. This is owner-reported browser-Simulator
acceptance; resident actions, session restoration/logout, other roles and physical
iPhone acceptance remain unverified. No credentials, account identifiers or
runtime customer data were collected. No paid plan was selected or production
backend changed.

## Testing-service route

[Appetize's iOS upload documentation](https://docs.appetize.io/platform/app-management/uploading-apps/ios)
requires a zipped Simulator .app; it does not accept device IPAs. Its
[supported-version list](https://docs.appetize.io/features/devices-and-os-versions)
includes iOS 26.0. The [free pricing tier](https://site.appetize.io/pricing)
currently lists 30 minutes/month and a three-minute session limit, checked on
8 November 2026. No paid plan has been selected or purchased.

Retain and verify the exact ZIP before any upload. Uploading sends the bundled
app code/assets to that service and requires the owner's choice of account and
explicit approval. Welcome startup and resident login/portal opening are now
owner-confirmed. Google provider completion and other account/role workflows
remain unverified. Use a designated test account for further checks, with
credentials entered only into its normal sign-in UI. A browser
Simulator does not establish real APNs or physical-iPhone hardware behavior.

## Local Simulator alternative

Apple's Xcode 14.2 release notes confirm macOS Monterey 12.5+ compatibility.
Apple's public Simulator catalog lists the iOS 16.2 runtime download at
6,407,069,874 bytes (6.4 GB). Installation needs extra extraction, runtime and
working space; the 45–50 GB free-space suggestion is a planning allowance, not
an Apple-published minimum. This Mac had about 19 GiB free at the check.
No Xcode/runtime was downloaded or installed. Running a hosted Intel build on
an older local runtime has not been established; the replacement browser-preview package includes ARM and Intel slices. Keep the current Capacitor/Xcode 26 hosted build path.

## Resident session restoration and welcome-card correction

The owner confirmed that closing/reopening the app within the virtual phone
restored the resident account without credentials. The repeated welcome popup
was a separate presentation-state issue caused by ephemeral WebView storage.
Its native per-account persistence fix passed hosted run 42484473030 and local
artifact verification, and the updated build is uploaded/open on iOS 26.0. The
owner then confirmed the repeating welcome popup is gone. See
[welcome preference and exact evidence](ios-welcome-preference.md). No session restoration or server
authorization behavior is changed.

## Map store navigation and shared settings checkpoint

Hosted run [42858187655](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42858187655)
passed at `8cc091e2226a1f617fde91a79fc82f0e32b498aa`, including 11 app tests
and 21 native-core tests. The new checks cover room/maintenance navigation and
[shared admin settings](ios-admin-settings.md). The map's View shop action now
opens the existing user-dashboard storefront instead of the public route.

The verified ARM/Intel Simulator ZIP is 15,407,510 bytes, SHA-256
`b1ed7d5ca73a2cc2f91a959d15d5ac25fe6476e3fc59c1fd501b1a2902a4bc61`.
It was uploaded to the existing PineVela Appetize app; its management UI
confirmed **Build uploaded**. Exact metadata, native logs and local integrity
checks are retained in `PineVela-iOS-browser-preview-42858187655/selected/`
in Downloads. Owner acceptance of the new map flow remains pending. No live
admin settings, account data or production backend were changed.
