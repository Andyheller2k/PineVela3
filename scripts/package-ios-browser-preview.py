#!/usr/bin/env python3
"""Package a Simulator build for review; no testing-service upload or account use."""
import hashlib
import json
from pathlib import Path
import plistlib
import re
import subprocess

root = Path(__file__).resolve().parents[1]
app = root / '.ios-build/browser-preview/Build/Products/Debug-iphonesimulator/App.app'
output = root / 'artifacts/browser-preview'
output.mkdir(parents=True, exist_ok=True)

def run(*arguments):
    return subprocess.check_output(arguments, text=True, timeout=60).strip()

def check_bundle(bundle, identifier):
    with (bundle / 'Info.plist').open('rb') as handle:
        info = plistlib.load(handle)
    assert info['CFBundleIdentifier'] == identifier
    assert info['CFBundleSupportedPlatforms'] == ['iPhoneSimulator']
    executable = info['CFBundleExecutable']
    assert Path(executable).name == executable
    binary = bundle / executable
    architectures = set(run('xcrun', 'lipo', '-archs', str(binary)).split())
    assert 'arm64' in architectures and architectures.issubset({'arm64', 'x86_64'})
    commands = run('xcrun', 'vtool', '-show-build', str(binary))
    assert re.search(r'^\s*platform IOSSIMULATOR\s*$', commands, re.MULTILINE)
    assert not (bundle / 'embedded.mobileprovision').exists()
    run('codesign', '--verify', '--strict', str(bundle))
    return info

startup = json.loads((output / 'simulator-verification.json').read_text())
assert len(startup) == 1 and startup[0]['testExitCode'] == 0
info = check_bundle(app, 'app.pinevela.mobile')
run('codesign', '--verify', '--deep', '--strict', str(app))
extension = check_bundle(app / 'PlugIns/PineVelaNotificationService.appex', 'app.pinevela.mobile.notifications')
assert extension['NSExtension'] == {
    'NSExtensionPointIdentifier': 'com.apple.usernotifications.service',
    'NSExtensionPrincipalClass': 'PineVelaNotificationService.NotificationService',
}
assert all(extension[key] == info[key] for key in ['CFBundleShortVersionString', 'CFBundleVersion'])
assert (app / 'public/index.html').is_file()
config = json.loads((app / 'capacitor.config.json').read_text())
assert config['appId'] == 'app.pinevela.mobile' and not config.get('server', {}).get('url')
archive = output / 'PineVela-browser-simulator.zip'
assert not archive.exists()
subprocess.run(['ditto', '-c', '-k', '--sequesterRsrc', '--keepParent', str(app), str(archive)], check=True, timeout=120)
report = {
    'sourceCommit': run('git', '-C', str(root), 'rev-parse', 'HEAD'),
    'bundleIdentifier': info['CFBundleIdentifier'], 'platform': 'iPhoneSimulator',
    'architectures': run('xcrun', 'lipo', '-archs', str(app / info['CFBundleExecutable'])).split(),
    'minimumIOS': info['MinimumOSVersion'],
    'simulatorSigning': 'local ad-hoc; no Apple developer credential',
    'keychainAndStartupTestsPassed': True,
    'notificationExtensionIncluded': True, 'uploadedToTestingService': False,
    'accountUsed': False, 'file': archive.name, 'bytes': archive.stat().st_size,
    'sha256': hashlib.sha256(archive.read_bytes()).hexdigest(),
    'limits': 'Browser-service compatibility and interactive acceptance remain untested. Simulator ZIP, not an installable iPhone IPA.',
}
(output / 'browser-preview.json').write_text(json.dumps(report, indent=2) + '\n')
print(json.dumps(report, indent=2))
