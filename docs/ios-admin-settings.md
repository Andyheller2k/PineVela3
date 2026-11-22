# Shared admin settings on iOS

The bundled iOS app renders the shared application and its
`PlatformSettingsProvider`. It reads the same `/api/settings` endpoint on
`https://pinevela.app` as the website. Fees, commission, subscription prices,
announcements, contact details and maintenance mode therefore use the same
platform configuration. Settings refresh periodically and on foreground/focus.

Settings writes still require the backend's administrator authorization and
existing settings-key/governance rules. Client roles and fixture identities
are not authorization. The server maintenance boundary also remains active.

Hosted iPhone run [42858187655](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42858187655)
passed at source `8cc091e2226a1f617fde91a79fc82f0e32b498aa`:

- Resident room and maintenance-desk navigation, including cancelling a report.
- A settings refresh entering maintenance mode and restoring the resident view.
- Administrator access during maintenance and rendering the configured fees,
  plans, announcement and contact details; saving stays disabled without a key.

These tests run the actual bundled application in isolated native windows with
owned, read-only API fixtures. They do not submit customer reports, change live
settings, or establish real-account authorization or installed-iPhone acceptance.
The original Keychain, welcome, appearance and keyboard checks also pass.

The user-dashboard map store action is separately covered by the themed phone
and desktop browser checks in [run 42858180841](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42858180841).
It opens the existing dashboard storefront overlay and retains the user route.
