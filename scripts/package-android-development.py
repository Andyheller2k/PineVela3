"""Verify a test-signed Development APK; no installation or external upload."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import xml.etree.ElementTree as ET
import zipfile

root = Path(__file__).resolve().parents[1]
output = root / 'artifacts/android-development'
output.mkdir(parents=True, exist_ok=True)
apk = root / 'android/app/build/outputs/apk/debug/app-debug.apk'
tools = Path(os.environ['PINEVELA_APK_BUILD_TOOLS'])

def run(*args):
    return subprocess.check_output(args, cwd=root, text=True, stderr=subprocess.STDOUT, timeout=90).strip()

source = run('git', 'rev-parse', 'HEAD')
assert re.fullmatch(r'[a-f0-9]{40}', source)
subprocess.run(['git', 'merge-base', '--is-ancestor', '8cc091e2226a1f617fde91a79fc82f0e32b498aa', source], cwd=root, check=True)
assert apk.is_file() and 0 < apk.stat().st_size <= 100 * 1024 * 1024
signature = run(str(tools / 'apksigner'), 'verify', '--verbose', '--print-certs', str(apk))
(output / 'signature-verification.log').write_text(signature + '\n')
alignment = run(str(tools / 'zipalign'), '-c', '-P', '16', '-v', '4', str(apk))
(output / 'alignment-verification.log').write_text(alignment + '\n')
badging = run(str(tools / 'aapt2'), 'dump', 'badging', str(apk))
(output / 'package-badging.log').write_text(badging + '\n')
package = re.search(r"^package: name='([^']+)' versionCode='([0-9]+)' versionName='([^']+)'", badging, re.MULTILINE)
assert package and package[1] == 'app.pinevela.mobile.debug'
assert "application-label:'PineVela Development'" in badging
assert 'application-debuggable' in badging
# Current aapt2 labels this minSdkVersion (renamed from sdkVersion in 2023).
minimum_sdk = re.search(r"^minSdkVersion:'([0-9]+)'$", badging, re.MULTILINE)
target_sdk = re.search(r"^targetSdkVersion:'([0-9]+)'$", badging, re.MULTILINE)
assert minimum_sdk and target_sdk, 'Android SDK versions missing from actual APK badging'
assert (int(minimum_sdk[1]), int(target_sdk[1])) == (24, 36), 'Unexpected Android SDK versions'
certificate = re.search(r'Signer #1 certificate SHA-256 digest: ([a-fA-F0-9]+)', signature)
assert certificate and len(certificate[1]) == 64

assets = []
with zipfile.ZipFile(apk) as archive:
    assert archive.testzip() is None
    names = archive.namelist()
    assert not any(Path(name).name.startswith('.env') or name.endswith(('.map', '.jks', '.keystore', '.mobileprovision')) for name in names)
    assert not any('phone-story/' in name or 'one-hand-0' in name for name in names)
    config = json.loads(archive.read('assets/capacitor.config.json'))
    assert config['appId'] == 'app.pinevela.mobile' and not config.get('server', {}).get('url')
    for file in sorted((root / 'dist-mobile').rglob('*')):
        if not file.is_file():
            continue
        relative = file.relative_to(root / 'dist-mobile').as_posix()
        digest = hashlib.sha256(file.read_bytes()).hexdigest()
        assert hashlib.sha256(archive.read('assets/public/' + relative)).hexdigest() == digest, relative
        assets.append({'file': relative, 'sha256': digest})
    dex = b''.join(archive.read(name) for name in names if re.fullmatch(r'classes[0-9]*\.dex', name))
    assert b'https://pinevela.app' in dex and b'https://10.0.2.2:9443' not in dex

unit_tests = 0
for result in (root / 'android/app/build/test-results/testDebugUnitTest').glob('TEST-*.xml'):
    suite = ET.parse(result).getroot()
    assert int(suite.attrib.get('failures', 0)) == int(suite.attrib.get('errors', 0)) == 0
    unit_tests += int(suite.attrib['tests'])
assert unit_tests > 0
ui = json.loads((root / 'artifacts/portal-chrome/chrome-verification.json').read_text())
assert ui['passed'] and ui['productionConnected'] is False
(output / 'chrome-verification.json').write_text(json.dumps({'passed': True, 'checks': ui['checks'], 'productionConnected': False}, indent=2) + '\n')
digest = hashlib.sha256(apk.read_bytes()).hexdigest()
name = f'PineVela-Development-{source[:8]}-{digest[:8]}.apk'
destination = output / name
assert not destination.exists()
shutil.copyfile(apk, destination)
(output / 'bundled-assets.json').write_text(json.dumps(assets, indent=2) + '\n')
report = {
    'sourceCommit': source, 'file': name, 'bytes': apk.stat().st_size, 'sha256': digest,
    'package': package[1], 'versionCode': int(package[2]), 'versionName': package[3],
    'applicationLabel': 'PineVela Development', 'minimumAndroidSdk': int(minimum_sdk[1]), 'targetAndroidSdk': int(target_sdk[1]),
    'signatureVerified': True, 'signing': 'Android debug/test identity; not production signing',
    'certificateSha256': certificate[1].lower(), 'zipAlignmentVerified': True,
    'nativeUnitTestsPassed': unit_tests, 'bundledAssetHashesMatched': len(assets),
    'uiChecksPassed': len(ui['checks']),
    'mapFixSourceIncluded': True, 'apiOrigin': 'https://pinevela.app',
    'productionUpdate': False, 'installed': False, 'uploadedToCpanel': False,
    'limits': 'Development package with a separate application ID. Real-device and account acceptance remain owner testing.',
}
(output / 'development-apk.json').write_text(json.dumps(report, indent=2) + '\n')
(output / 'README.txt').write_text('PineVela Development APK\n\nSeparate test app: app.pinevela.mobile.debug.\nUses the live PineVela API with existing account permissions.\nIncludes the map-store navigation fix. Debug/test signature; not a production update.\nNo app installation, cPanel upload or deployment is performed by this build workflow.\nSee development-apk.json for exact source, hashes and verification.\n')
print(json.dumps(report, indent=2))
