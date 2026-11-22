#!/usr/bin/env python3
"""Package verified public builds and runtime dependencies, never private state."""
from pathlib import Path
from hashlib import sha256
import argparse
import importlib.util
import json
import re
import zipfile

ROOT = Path(__file__).resolve().parents[1]
EVIDENCE = ROOT / 'docs/verification/web-android-hardening-2026-11-07'
NAME = 'pinevela-web-android-hardening-20261107'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--create', action='store_true')
    args = parser.parse_args()
    assert json.loads((EVIDENCE / 'web-build-result.json').read_text()) == {'exitCode': 0, 'completed': True}
    assert not (EVIDENCE / 'typescript-final.log').read_text().strip()
    tests = (EVIDENCE / 'security-tests-final.log').read_text()
    assert re.search(r'^# tests 189$', tests, re.M) and re.search(r'^# fail 0$', tests, re.M)
    for file, count in [('maintenance-workflow.json', 59), ('maintenance-browser.json', 9)]:
        report = json.loads((EVIDENCE / file).read_text())
        assert report['passed'] and report['checks'] == count
    assert json.loads((EVIDENCE / 'npm-audit-final.json').read_text())['metadata']['vulnerabilities']['total'] == 0
    native = json.loads((EVIDENCE / 'android-final-verification.json').read_text())
    assert native.get('passed') or native.get('userDeferredRemainingEmulatorChecks') is True
    artifacts = json.loads((EVIDENCE / 'artifact-scan.json').read_text())
    assert artifacts['passed'] and artifacts['privateMatches'] == 0
    for artifact in artifacts['artifacts']:
        assert sha256((ROOT / 'releases/android' / artifact['file']).read_bytes()).hexdigest() == artifact['sha256']
    entries = {}
    for file in sorted((ROOT / 'dist-supabase').rglob('*')):
        if not file.is_file():
            continue
        assert not file.is_symlink() and file.suffix != '.map'
        relative = file.relative_to(ROOT).as_posix()
        assert not any(part.startswith('.') for part in Path(relative).parts)
        entries[relative] = file.read_bytes()
    for name in ['supabase-server.mjs', 'residence-worker.mjs', 'system-wipe-worker.mjs']:
        data = (ROOT / 'dist-supabase-backend' / name).read_bytes()
        entries['dist-supabase-backend/' + name] = re.sub(rb'\n//# sourceMappingURL=[^\r\n]+\s*$', b'\n', data)
    for file in ['package.json', 'package-lock.json', 'docs/web-android-hardening-2026-11-07.md', 'docs/cloudflare-protection-2026-11-07.md']:
        entries[file] = (ROOT / file).read_bytes()
    for file in ['maintenance-workflow.json', 'maintenance-browser.json', 'artifact-scan.json', 'cloudflare-availability.json', 'static-triage.json', 'android-final-verification.json']:
        entries['verification/' + file] = (EVIDENCE / file).read_bytes()
    entries['README-INSTALL.txt'] = (
        'PINEVELA WEB HARDENING - 7 NOVEMBER 2026\n\n'
        '1. Back up dist-supabase, dist-supabase-backend, package.json and package-lock.json.\n'
        '2. Extract this ZIP into the EXISTING pinevela-app root. Keep app.cjs, environment\n'
        '   variables, private .security sender files and database configuration.\n'
        '3. cPanel -> Setup Node.js App -> PineVela -> Run NPM Install. Dependency patches\n'
        '   require this step before Restart. With shell access, activate the existing\n'
        '   Node virtual environment and run npm ci --omit=dev.\n'
        '4. Restart Node, reload the app and verify /api/health plus your signed-in workflow.\n'
        'No SQL migration is needed. No private credential or database is included.\n'
        'Cloudflare is already active; this ZIP does not change DNS.\n'
        'Android APK/AAB files are separate. This hosting ZIP does not install them.\n'
        'Detailed changes, verification and publication limits: docs/web-android-hardening-2026-11-07.md\n'
    ).encode()
    spec = importlib.util.spec_from_file_location('portable_source', ROOT / 'scripts/package-portable-source.py')
    portable = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(portable)
    secrets = portable.private_patterns()
    token = ROOT / '.security/cloudflare/ddos-api-token.txt'
    if token.exists():
        secrets.append(token.read_bytes().strip())
    signing = ROOT / '.security/android/release-signing.properties'
    if signing.exists():
        secrets.extend(line.partition('=')[2].encode() for line in signing.read_text().splitlines() if 'Password=' in line)
    for name, data in entries.items():
        assert not any(value and value in data for value in secrets), 'Private credential match in ' + name
        assert not re.search(rb'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\r\n]+[A-Za-z0-9+/=\r\n]{64}', data)
    entries['SHA256SUMS.txt'] = ''.join(sha256(data).hexdigest() + '  ' + name + '\n' for name, data in sorted(entries.items())).encode()
    target = ROOT / 'releases/web' / (NAME + '.zip')
    if args.create:
        target.parent.mkdir(parents=True, exist_ok=True)
        if not target.exists():
            with zipfile.ZipFile(target, 'x', zipfile.ZIP_DEFLATED) as archive:
                for name, data in sorted(entries.items()):
                    archive.writestr(name, data)
        with zipfile.ZipFile(target) as archive:
            assert archive.testzip() is None and set(archive.namelist()) == set(entries)
            for name, data in entries.items():
                assert archive.read(name) == data, 'Preserve the existing release before creating a changed package: ' + name
        result = {'passed': True, 'file': str(target.relative_to(ROOT)), 'bytes': target.stat().st_size,
                  'sha256': sha256(target.read_bytes()).hexdigest(), 'files': len(entries),
                  'privateCredentialMatches': 0, 'sqlRequired': False, 'dependencyInstallationRequired': True,
                  'appDeployedToHosting': False}
        (EVIDENCE / 'hosting-package.json').write_text(json.dumps(result, indent=2) + '\n')
        print(json.dumps(result))
    else:
        print(json.dumps({'readyToPackage': True, 'files': len(entries), 'privateCredentialMatches': 0}))


if __name__ == '__main__':
    main()
