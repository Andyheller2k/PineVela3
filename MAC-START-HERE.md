# PineVela: continue iOS development on a Mac

Prepared 6 November 2026. This is the full development source and assets, with a
project-specific Codex handoff and relevant project-local skills. Installed
dependencies, old builds/APKs, saved test data, Git history and private credentials
are excluded. npm restores dependencies for the Mac's own CPU and operating system.

**The Android app exists; the iOS native project and Swift bridges still need to
be built.** This ZIP is the starting point for that work, not a finished IPA.

## 1. Install the Mac tools

Install these on the Mac before opening the project:

- [Visual Studio Code](https://code.visualstudio.com/download).
- [Node.js 22](https://nodejs.org/en/download), including npm. Use Node 22 for
  consistency with this project's verified baseline.
- Full [Xcode](https://apps.apple.com/app/xcode/id497799835), version 26 or newer,
  supported by the Mac's macOS version. Open it once, complete its first-run
  setup/license, and install an iOS Simulator runtime under Settings → Components.
- [OpenAI's Codex extension](https://marketplace.visualstudio.com/items?itemName=openai.chatgpt)
  in VS Code. Sign in on this Mac; no Linux Codex login/config files are in the ZIP.

In VS Code press Cmd+Shift+P and run **Shell Command: Install 'code' command in
PATH** if `code` is unavailable. Reopen Terminal afterward. Xcode supplies the
compiler and Simulator even when you edit everything in VS Code.

Check the tools in the Mac's Terminal:

```bash
node --version
npm --version
xcode-select -p
xcodebuild -version
xcrun simctl list devices available
```

If the developer directory points to CommandLineTools instead of full Xcode:

```bash
sudo xcode-select --switch /Applications/Xcode.app/Contents/Developer
sudo xcodebuild -runFirstLaunch
```

If no iOS runtime is installed, use Xcode's Components screen, or:

```bash
xcodebuild -downloadPlatform iOS
```

These commands assume Xcode is installed as `/Applications/Xcode.app`. Adjust
that one path if you deliberately installed it elsewhere. Use a stable Xcode
release; no beta toolchain is required. CocoaPods, Android Studio and a copied
Linux Android SDK are unnecessary for the first iOS simulator milestone. This
handoff uses Swift Package Manager.

## 2. Extract into Documents and open the project

Transfer `pinevela3-mac-ios-handoff-20261106.zip` to the Mac's Downloads folder.
The ZIP already contains one top-level `PineVela3` folder. If that folder exists
in Documents, extract somewhere new instead of merging over another project.

```bash
mkdir -p "$HOME/Documents"
test ! -e "$HOME/Documents/PineVela3" && ditto -x -k "$HOME/Downloads/pinevela3-mac-ios-handoff-20261106.zip" "$HOME/Documents"
cd "$HOME/Documents/PineVela3"
node scripts/verify-source-manifest.mjs
npm ci
node scripts/mac-ios-preflight.mjs
code --install-extension openai.chatgpt
code .
```

If you already extracted it in Finder, skip the `ditto` command and `cd` into
that extracted folder. Do not run `npm ci --omit=dev`: iOS development needs the
build tools. No private `.env` is required to install or compile the mobile UI.

`verify-source-manifest` checks the transferred source before modifications.
Once you start editing, differences are expected; it is not a build test.
`mac-ios-preflight` only inspects local tools and the source. It does not install
software, change global settings, connect to Supabase or publish anything.

## 3. Give Codex the handoff

Open the Codex sidebar in this project and paste the entire contents of
**CODEX-IOS-PROMPT.txt**. To copy it directly on the Mac:

```bash
pbcopy < CODEX-IOS-PROMPT.txt
```

The project-local skills are under `.agents/skills/`; Codex can discover them
from this folder. Reopen the Codex session if it started before extraction.
Read **docs/mac-ios-handoff-2026-11-06.md** for the current feature state,
native contracts, security rules and the first implementation milestone.
Older dated Android/hosting notes are references; this handoff describes the
current iOS starting point. Source provenance is in `SOURCE-PROVENANCE.json`.

Optional baseline commands, also assigned to Codex in the prompt:

```bash
npm run lint
npm run build
npm run build:mobile
```

## 4. Commands Codex will use to create iOS

After inspecting the handoff and confirming no iOS project has already been
created, Codex should use the same Capacitor patch version as Android:

```bash
npm install --save-exact @capacitor/ios@8.5.3
npm run build:mobile
npx cap add ios --packagemanager SPM
npx cap sync ios
npx cap open ios
```

Creating this shell alone does not make login work. Codex must implement and
register PineVela's Swift transport and appearance plugins before claiming a
working app. The exact contracts and Google/push platform gaps are in the
handoff. Do not use a remote `server.url` or a fake plugin as a shortcut.

After those native implementations, routine changes use:

```bash
npm run build:mobile
npx cap sync ios
npx cap open ios
```

In Xcode choose the **App** scheme and an available iPhone Simulator, then Run.
Command-line build after the project exists:

```bash
xcodebuild -list -project ios/App/App.xcodeproj
xcodebuild -project ios/App/App.xcodeproj -scheme App -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' -derivedDataPath .ios-build CODE_SIGNING_ALLOWED=NO build
open -a Simulator
```

Use the generated project's actual scheme if Xcode reports a different name.
Simulator builds are distinct from device signing, TestFlight and App Store
submission. Those come after the simulator baseline passes.

## Private configuration and accounts

The mobile client's existing API destination is **https://pinevela.app**.
Your Supabase accounts, listings, properties and uploaded images remain in the
existing hosted project. This source archive is not a database backup.

For local backend work only, privately restore the existing `.env`, matching
database CA and original 32-byte marketplace encryption key, adjust paths for
macOS and follow `docs/portable-source-2026-11-06.md`. Do not generate a replacement
key for existing encrypted data. Sender keys, signing keys and provider secrets
stay on the server or in secure developer storage, never in the iOS bundle.

Apple developer/team access, an iOS Google OAuth client, and APNs/iOS push setup
are separate external steps. The handoff tells Codex when each is needed. It
must ask only for missing setup/access, never for passwords or keys in chat.
It must not change the live site, Google/Supabase settings or production data
merely to get a simulator to launch.

## Verification included with this handoff

The matching application source passed a fresh dependency installation,
TypeScript checking, the web/backend/worker build and Android mobile build/sync
on Linux. The new Mac archive additionally has CRC/hash and credential-exclusion
checks. See `HANDOFF-VERIFICATION.json` for precise scope. **Xcode, iOS builds,
Simulator, Apple signing and genuine iOS Google login have not been tested here.**

Sources checked on 6 November 2026:

- [Capacitor environment requirements](https://capacitorjs.com/docs/getting-started/environment-setup)
  and [Swift Package Manager setup](https://capacitorjs.com/docs/ios/spm).
- [Apple simulator components](https://developer.apple.com/documentation/xcode/downloading-and-installing-additional-xcode-components).
- [Codex in VS Code](https://developers.openai.com/codex/ide) and
  [project skills](https://developers.openai.com/codex/skills).
- [VS Code macOS setup](https://code.visualstudio.com/docs/setup/mac).
