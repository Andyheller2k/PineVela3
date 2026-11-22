#!/usr/bin/env python3
"""Verify and package a hosted unsigned iPhoneOS archive; no signing or upload."""
import datetime
import hashlib
import json
from pathlib import Path
import plistlib
import re
import shutil
import subprocess
import tempfile


def run(*arguments):
    return subprocess.check_output(arguments, text=True, timeout=60).strip()


def sha256(path):
    digest = hashlib.sha256()
    with path.open('rb') as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def main():
    root = Path(__file__).resolve().parent.parent
    archive = root / '.ios-build/device/PineVela.xcarchive'
    app = archive / 'Products/Applications/App.app'
    output = root / 'artifacts/iphone-device'
    output.mkdir(parents=True, exist_ok=True)
    with (app / 'Info.plist').open('rb') as handle:
        info = plistlib.load(handle)
    if info.get('CFBundleIdentifier') != 'app.pinevela.mobile':
        raise SystemExit('Unexpected device bundle identifier.')
    if info.get('DTPlatformName') != 'iphoneos' or info.get('CFBundleSupportedPlatforms') != ['iPhoneOS']:
        raise SystemExit('Archive is not built for physical iOS devices.')
    executable_name = info.get('CFBundleExecutable', '')
    if not executable_name or Path(executable_name).name != executable_name:
        raise SystemExit('Unexpected bundle executable path.')
    executable = app / executable_name
    architectures = run('xcrun', 'lipo', '-archs', str(executable)).split()
    if 'arm64' not in architectures or not set(architectures).issubset({'arm64', 'arm64e'}):
        raise SystemExit('Expected an arm64 physical-device executable.')
    build_commands = run('xcrun', 'vtool', '-show-build', str(executable))
    if not re.search(r'^\s*platform IOS\s*$', build_commands, re.MULTILINE) or 'IOSSIMULATOR' in build_commands:
        raise SystemExit('Mach-O build platform is not iPhoneOS.')
    if (app / 'embedded.mobileprovision').exists():
        raise SystemExit('This credential-free workflow must not contain a provisioning profile.')
    extension = app / 'PlugIns/PineVelaNotificationService.appex'
    with (extension / 'Info.plist').open('rb') as handle:
        extension_info = plistlib.load(handle)
    if extension_info.get('CFBundleIdentifier') != 'app.pinevela.mobile.notifications':
        raise SystemExit('Notification service extension is missing or has the wrong identifier.')
    if extension_info.get('NSExtension') != {
        'NSExtensionPointIdentifier': 'com.apple.usernotifications.service',
        'NSExtensionPrincipalClass': 'PineVelaNotificationService.NotificationService',
    }:
        raise SystemExit('Unexpected notification service registration.')
    if any(extension_info.get(key) != info.get(key) for key in ['CFBundleShortVersionString', 'CFBundleVersion']):
        raise SystemExit('App and notification service versions must match.')
    extension_name = extension_info.get('CFBundleExecutable', '')
    if not extension_name or Path(extension_name).name != extension_name:
        raise SystemExit('Unexpected extension executable path.')
    extension_binary = extension / extension_name
    extension_architectures = run('xcrun', 'lipo', '-archs', str(extension_binary)).split()
    extension_commands = run('xcrun', 'vtool', '-show-build', str(extension_binary))
    if extension_architectures != ['arm64'] or not re.search(r'^\s*platform IOS\s*$', extension_commands, re.MULTILINE):
        raise SystemExit('Notification service is not a physical arm64 iPhoneOS executable.')
    if (extension / 'embedded.mobileprovision').exists():
        raise SystemExit('Unsigned notification service must not include a provisioning profile.')
    config = json.loads((app / 'capacitor.config.json').read_text())
    if config.get('appId') != 'app.pinevela.mobile' or config.get('server', {}).get('url'):
        raise SystemExit('Expected the bundled PineVela app, without a remote development server.')
    if not (app / 'public/index.html').is_file():
        raise SystemExit('Bundled frontend is missing.')
    archive_zip = output / 'PineVela-device-unsigned.xcarchive.zip'
    ipa = output / 'PineVela-device-unsigned.ipa'
    if archive_zip.exists() or ipa.exists():
        raise SystemExit('Device packages already exist; do not overwrite a previous build.')
    subprocess.run(['ditto', '-c', '-k', '--keepParent', str(archive), str(archive_zip)], check=True, timeout=120)
    with tempfile.TemporaryDirectory(prefix='pinevela-device-package-', dir=archive.parent) as staging:
        payload = Path(staging) / 'Payload'
        payload.mkdir()
        shutil.copytree(app, payload / 'App.app', symlinks=True)
        subprocess.run(['ditto', '-c', '-k', '--keepParent', str(payload), str(ipa)], check=True, timeout=120)
    report = {
        'builtAt': datetime.datetime.now(datetime.timezone.utc).isoformat(),
        'sourceCommit': run('git', '-C', str(root), 'rev-parse', 'HEAD'),
        'bundleIdentifier': info['CFBundleIdentifier'],
        'displayName': info.get('CFBundleDisplayName'),
        'version': info.get('CFBundleShortVersionString'),
        'build': info.get('CFBundleVersion'),
        'minimumIOS': info.get('MinimumOSVersion'),
        'sdk': info.get('DTSDKName'),
        'platform': 'iPhoneOS',
        'architectures': architectures,
        'notificationServiceExtension': {
            'bundleIdentifier': extension_info['CFBundleIdentifier'],
            'extensionPoint': extension_info['NSExtension']['NSExtensionPointIdentifier'],
            'architectures': extension_architectures,
            'platform': 'iPhoneOS',
            'versionMatchesApp': True,
            'provisioningProfilePresent': False,
        },
        'signedForInstallation': False,
        'provisioningProfilePresent': False,
        'artifacts': [
            {'file': path.name, 'bytes': path.stat().st_size, 'sha256': sha256(path)}
            for path in [archive_zip, ipa]
        ],
        'limits': 'Compile/package verification only. Installation requires signing and provisioning. No physical-device runtime, account-flow, TestFlight or App Store verification.',
    }
    (output / 'device-build.json').write_text(json.dumps(report, indent=2) + '\n')
    (output / 'README.txt').write_text(
        'PineVela physical iPhone build — UNSIGNED\n\n'
        'The archive and IPA target arm64 iPhoneOS, not Simulator.\n'
        'They are not installable until properly signed and provisioned.\n'
        'No Apple account, signing credential or provisioning profile was used.\n'
        'No TestFlight/App Store upload or production/account mutation occurred.\n\n'
        'device-build.json records the exact source commit, platform and SHA-256 hashes.\n'
        'See docs/ios-device-testing.md for the remaining device acceptance steps.\n'
    )
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()
