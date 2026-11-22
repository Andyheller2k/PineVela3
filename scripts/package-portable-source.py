#!/usr/bin/env python3
"""Archive the current source tree, never private runtime state or generated builds."""
from pathlib import Path
from hashlib import sha256
from datetime import datetime, timezone
from collections import Counter
import argparse
import json
import os
import re
import shlex
import stat
import zipfile

ROOT = Path(__file__).resolve().parents[1]
DESTINATION = ROOT / 'releases/source/pinevela3-source-20261106.zip'
GUIDE = 'docs/portable-source-2026-11-06.md'
ROOT_NAMES = {'AGENTS.md', 'ARCHITECTURE.md', 'README.md', 'SUPABASE_CONTINUATION.md',
              '.gitignore', '.env.example', 'package.json', 'package-lock.json', 'metadata.json'}
TREES = {'src', 'assets', 'public', 'mobile', 'supabase', 'emails', 'deploy', 'scripts', 'tests'}
SKIP_PARTS = {'node_modules', '__pycache__', '.git', '.security', '.temp', '.branches',
              '.gradle', '.idea', 'build', 'coverage', '.DS_Store'}
BAD_SUFFIXES = {'.zip', '.gz', '.tgz', '.7z', '.apk', '.aab', '.ipa', '.log', '.tmp',
                '.pyc', '.map', '.jks', '.keystore', '.p12', '.pfx', '.key', '.sqlite', '.db'}
DOC_NAMES = {'auth.md', 'database.md', 'security.md', 'product-rules.md', 'ui-ux-rules.md',
             'theme.md', 'captcha.md', 'customer-support.md', 'marketplace-encryption.md',
             'content-moderation.md', 'content-reports.md', 'companion.md',
             'cloudflare-companion-setup.md', 'map-navigation.md', 'installable-web-app.md',
             'device-notifications-2026-11-05.md', 'android-auth-handoff.md',
             'android-startup-appearance.md', 'android-conversion-step-1-2026-10-28.md',
             'android-conversion-step-2-2026-10-29.md', 'android-conversion-step-3-2026-10-29.md',
             'portable-source-2026-11-06.md'}


def selected(relative):
    p = Path(relative)
    if any(part in SKIP_PARTS for part in p.parts) or p.suffix.lower() in BAD_SUFFIXES:
        return False
    if p.name.startswith('.env') and p.name != '.env.example':
        return False
    if len(p.parts) == 1:
        return p.name in ROOT_NAMES or p.suffix in {'.ts', '.tsx', '.html'}
    if p.parts[0] in TREES:
        return True
    if p.parts[0] == 'docs':
        return (len(p.parts) == 2 and p.name in DOC_NAMES) or (
            len(p.parts) > 2 and p.parts[1] in {'migrations', 'payments', 'operations'}
            and p.suffix in {'.md', '.service'})
    if p.parts[0] == 'android':
        if relative.startswith('android/app/src/main/assets/'):
            return relative.startswith('android/app/src/main/assets/notices/')
        return p.name != 'local.properties' and not relative.startswith(
            'android/capacitor-cordova-android-plugins/')
    return False


def source_files():
    paths = []
    roots = sorted(TREES | {'android', 'docs'})
    paths.extend(p for p in ROOT.iterdir() if p.is_file() and selected(p.name))
    for name in roots:
        for folder, directories, files in os.walk(ROOT / name, followlinks=False):
            directories[:] = sorted(d for d in directories if d not in SKIP_PARTS)
            if name == 'docs':
                directories[:] = [d for d in directories if d not in {
                    'verification', 'audits', 'design', 'work-in-progress', 'history'}
                    and not d.startswith('documentation-drafts-')]
            for file in sorted(files):
                p = Path(folder) / file
                if selected(p.relative_to(ROOT).as_posix()):
                    assert not p.is_symlink(), f'Selected symbolic link: {p.relative_to(ROOT)}'
                    assert p.resolve().is_relative_to(ROOT), 'Source escaped project root'
                    paths.append(p)
    return sorted(paths)


def private_patterns():
    # Actual private values stay in memory; never print them or include them in reports.
    values = []
    environment = ROOT / '.env'
    for line in (environment.read_text().splitlines() if environment.is_file() else []):
        if '=' not in line or line.lstrip().startswith('#'):
            continue
        name, raw = line.split('=', 1)
        if not re.search(r'SECRET|PASSWORD|TOKEN|SERVICE_ROLE|API_KEY|DATABASE_URL|DB_URL', name, re.I):
            continue
        if name.startswith('VITE_') or re.search(r'ANON|PUBLIC|PUBLISHABLE|SITE_KEY', name, re.I):
            continue
        try:
            parsed = shlex.split(raw)
        except ValueError:
            parsed = []
        if parsed and len(parsed[0]) >= 16:
            values.append(parsed[0].encode())
    fcm = ROOT / '.security/push/firebase-service-account.json'
    if fcm.is_file():
        j = json.loads(fcm.read_text())
        values.extend(j[k].encode() for k in ['private_key', 'private_key_id', 'client_email'] if j.get(k))
        values.append(j['private_key'].splitlines()[1].encode())
    web = ROOT / '.security/push/web-push-keys.json'
    if web.is_file():
        values.append(json.loads(web.read_text())['privateKey'].encode())
    return values


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--create', action='store_true', help='Create a new archive; default only inspects selection.')
    args = parser.parse_args()
    payload, modes, groups = {}, {}, Counter()
    for p in source_files():
        name = p.relative_to(ROOT).as_posix()
        payload[name] = p.read_bytes()
        modes[name] = stat.S_IMODE(p.stat().st_mode)
        groups[name.split('/')[0] if '/' in name else '(root)'] += len(payload[name])
    required = {'package.json', 'package-lock.json', '.env.example', 'index.html',
                'src/App.tsx', 'supabase-server.ts', 'nearbyStores.ts',
                'src/lib/nearbyPlaces.ts', 'supabase/nearbyStores.ts',
                'scripts/build-mobile.mjs', 'scripts/build-android.mjs',
                'android/gradlew', 'android/gradle/wrapper/gradle-wrapper.jar', GUIDE}
    assert required <= payload.keys(), f'Missing required files: {sorted(required - payload.keys())}'
    assert len([n for n in payload if n.startswith('supabase/migrations/') and n.endswith('.sql')]) == 88
    payload['START-HERE.md'] = payload[GUIDE]
    modes['START-HERE.md'] = 0o644
    patterns = private_patterns()
    for name, data in payload.items():
        assert not any(value in data for value in patterns), f'Private value detected in {name}; archive stopped'
        assert not re.search(rb'-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----[\r\n]+[A-Za-z0-9+/=\r\n]{48}', data), f'Private key in {name}'
        assert not re.search(rb'\bsk_(?:live|test)_[A-Za-z0-9]{24,}', data), f'Payment secret in {name}'
        if name.endswith('.json'):
            try:
                j = json.loads(data)
            except (ValueError, UnicodeError):
                continue
            assert not (isinstance(j, dict) and (j.get('type') == 'service_account' or j.get('private_key'))), f'Private credential JSON in {name}'
    manifest = {'createdAt': datetime.now(timezone.utc).isoformat(),
                'snapshot': 'Current working source, including uncommitted and untracked source files',
                'privateCredentialMatches': 0,
                'payload': [{'path': name, 'bytes': len(data), 'sha256': sha256(data).hexdigest(),
                             'mode': oct(modes[name])} for name, data in sorted(payload.items())]}
    summary = {'payloadFiles': len(payload), 'uncompressedBytes': sum(map(len, payload.values())),
               'sourceBytesByDirectory': dict(groups), 'migrationFiles': 88,
               'privateCredentialMatches': 0, 'destination': str(DESTINATION)}
    if not args.create:
        print(json.dumps(summary))
        return
    assert not DESTINATION.exists(), 'Archive already exists; preserve the existing snapshot'
    DESTINATION.parent.mkdir(parents=True, exist_ok=True)
    temporary = DESTINATION.with_suffix('.zip.partial')
    assert not temporary.exists(), 'An incomplete archive needs inspection first'
    with zipfile.ZipFile(temporary, 'x', zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
        for name, data in sorted(payload.items()):
            info = zipfile.ZipInfo('PineVela3/' + name)
            info.create_system = 3
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = (stat.S_IFREG | modes[name]) << 16
            archive.writestr(info, data)
        archive.writestr('PineVela3/SOURCE-MANIFEST.json', json.dumps(manifest, indent=2) + '\n')
    with zipfile.ZipFile(temporary) as archive:
        assert archive.testzip() is None
        assert set(archive.namelist()) == {'PineVela3/' + n for n in payload} | {'PineVela3/SOURCE-MANIFEST.json'}
        for name, data in payload.items():
            assert archive.read('PineVela3/' + name) == data
            if name != 'START-HERE.md':
                assert (ROOT / name).read_bytes() == data, f'Source changed during packaging: {name}'
    temporary.rename(DESTINATION)
    digest = sha256(DESTINATION.read_bytes()).hexdigest()
    DESTINATION.with_suffix('.zip.sha256').write_text(digest + '  ' + DESTINATION.name + '\n')
    summary.update({'zipBytes': DESTINATION.stat().st_size, 'zipSha256': digest,
                    'crcAndPayloadHashesVerified': True, 'originalProjectFilesRemoved': 0})
    DESTINATION.with_suffix('.report.json').write_text(json.dumps(summary, indent=2) + '\n')
    print(json.dumps(summary))


if __name__ == '__main__':
    main()
