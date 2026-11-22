#!/usr/bin/env python3
"""Create a portable iOS-development handoff without private runtime state."""
from pathlib import Path
from hashlib import sha256
from datetime import datetime, timezone
from collections import Counter
import argparse
import importlib.util
import json
import re
import stat
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parents[1]
DESTINATION = ROOT / 'releases/source/pinevela3-mac-ios-handoff-20261106.zip'
BASE_ARCHIVE = ROOT / 'releases/source/pinevela3-source-20261106.zip'
BASE_VERIFICATION = BASE_ARCHIVE.with_suffix('.verification.json')
SKILLS = [
    'webapp-to-capacitor', 'framework-to-capacitor', 'capacitor-best-practices',
    'debugging-capacitor', 'safe-area-handling', 'capacitor-keyboard',
    'capacitor-splash-screen', 'capacitor-deep-linking', 'capacitor-plugins',
    'capacitor-push-notifications', 'capacitor-testing', 'ios-android-logs',
    'capacitor-uiscene-migration', 'capacitor-ios-security-hardening',
    'capacitor-accessibility', 'capacitor-performance',
    'capacitor-apple-review-preflight', 'capacitor-app-store', 'supabase',
]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--create', action='store_true')
    args = parser.parse_args()
    spec = importlib.util.spec_from_file_location('portable_source', ROOT / 'scripts/package-portable-source.py')
    portable = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(portable)
    payload, modes, origins = {}, {}, {}

    def add(name, path):
        assert not path.is_symlink() and path.is_file(), f'Not a regular source file: {name}'
        assert name not in payload, f'Duplicate entry: {name}'
        payload[name] = path.read_bytes()
        modes[name] = stat.S_IMODE(path.stat().st_mode)
        origins[name] = path

    def generated(name, value):
        assert name not in payload, f'Duplicate generated entry: {name}'
        payload[name] = (json.dumps(value, indent=2) + '\n').encode()
        modes[name] = 0o644

    for path in portable.source_files():
        add(path.relative_to(ROOT).as_posix(), path)
    for name in ['MAC-START-HERE.md', 'CODEX-IOS-PROMPT.txt', 'docs/mac-ios-handoff-2026-11-06.md']:
        add(name, ROOT / name)
    add('START-HERE.md', ROOT / 'MAC-START-HERE.md')

    skill_inventory = []
    for name in SKILLS:
        candidates = [ROOT / '.agents/skills' / name,
                      Path.home() / '.codex/skills' / name,
                      Path.home() / '.agents/skills' / name]
        source = next((path for path in candidates if (path / 'SKILL.md').is_file()), None)
        assert source is not None, f'Skill not found: {name}'
        files, size = 0, 0
        for path in sorted(source.rglob('*')):
            assert not path.is_symlink(), f'Skill contains a symlink: {name}'
            if not path.is_file():
                continue
            relative = path.relative_to(source)
            assert not any(part in {'.git', '__pycache__', 'node_modules'} for part in relative.parts)
            assert path.suffix.lower() not in portable.BAD_SUFFIXES, f'Unexpected skill artifact: {name}/{relative}'
            add(f'.agents/skills/{name}/{relative.as_posix()}', path)
            files += 1
            size += path.stat().st_size
        skill_inventory.append({'name': name, 'files': files, 'bytes': size,
                                'entrypoint': f'.agents/skills/{name}/SKILL.md'})
    generated('SKILLS-INCLUDED.json', {'scope': 'Project-local development guidance; no global credentials or settings',
                                       'skills': skill_inventory})

    # Reuse previous clean-install/build evidence only for byte-identical source.
    evidence = json.loads(BASE_VERIFICATION.read_text())
    assert evidence['passed'] and evidence['verificationBuildOutsideOriginalProject']
    assert sha256(BASE_ARCHIVE.read_bytes()).hexdigest() == evidence['zipSha256']
    with zipfile.ZipFile(BASE_ARCHIVE) as previous:
        assert previous.testzip() is None
        previous_manifest = json.loads(previous.read('PineVela3/SOURCE-MANIFEST.json'))
    previous_names = set()
    for entry in previous_manifest['payload']:
        name = entry['path']
        if name == 'START-HERE.md':
            continue
        assert name in payload and sha256(payload[name]).hexdigest() == entry['sha256'], f'Tested source changed: {name}'
        previous_names.add(name)
    runtime_roots = {'src', 'assets', 'public', 'mobile', 'supabase', 'emails', 'android'}
    added_runtime = [name for name in payload if name not in previous_names and (
        name.split('/')[0] in runtime_roots or ('/' not in name and Path(name).suffix in {'.ts', '.tsx', '.html'}))]
    assert not added_runtime, f'Additional runtime source needs fresh build evidence: {added_runtime}'

    commit = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
    branch = subprocess.check_output(['git', 'branch', '--show-current'], cwd=ROOT, text=True).strip()
    subject = subprocess.check_output(['git', 'log', '-1', '--format=%s'], cwd=ROOT, text=True).strip()
    generated('SOURCE-PROVENANCE.json', {
        'createdAt': datetime.now(timezone.utc).isoformat(),
        'project': 'PineVela3', 'sourceCommit': commit, 'sourceBranch': branch,
        'sourceCommitSubject': subject,
        'snapshot': 'Current working files, including uncommitted Mac handoff additions; no Git history',
        'sourceManifest': 'SOURCE-MANIFEST.json', 'iosProjectIncluded': False,
        'capacitorVersion': '8.5.3', 'hostedApiOrigin': 'https://pinevela.app',
        'privateCredentialsIncluded': False,
    })
    generated('HANDOFF-VERIFICATION.json', {
        'scope': 'Mac handoff integrity with matching application-source Linux build evidence',
        'baselineArchive': BASE_ARCHIVE.name, 'baselineZipSha256': evidence['zipSha256'],
        'baselinePayloadFilesMatched': len(previous_names), 'runtimeSourceAddedSinceBaseline': [],
        'baselineVerificationPlatform': 'Linux',
        'freshDependencyInstallPassed': evidence['dependencyInstallation']['passed'],
        'usesOriginalNodeModules': evidence['dependencyInstallation']['usesExistingProjectNodeModules'],
        'typeScriptPassed': evidence['typeScript']['passed'],
        'webServerAndWorkersBuildPassed': evidence['webAndBackendBuild']['passed'],
        'mobileBuildAndAndroidSyncPassed': evidence['mobileBuildAndSync']['passed'],
        'baselineCommands': [evidence['dependencyInstallation']['command'], evidence['typeScript']['command'],
                             evidence['webAndBackendBuild']['command'], evidence['mobileBuildAndSync']['command']],
        'backendStartedAgainstDatabase': False, 'androidApkBuiltForThisHandoff': False,
        'macOsExecuted': False, 'xcodeBuildPerformed': False, 'iosSimulatorTested': False,
        'iosGoogleSignInTested': False, 'iosPushDeliveryTested': False, 'appleSigningTested': False,
        'handoffVerification': 'All payloads checked against sources; ZIP CRC and manifest hashes checked on creation',
    })

    required = {'AGENTS.md', 'ARCHITECTURE.md', '.env.example', 'package.json', 'package-lock.json',
                'capacitor.config.ts', 'src/native/transport.ts', 'android/gradlew',
                'scripts/mac-ios-preflight.mjs', 'scripts/verify-source-manifest.mjs',
                'MAC-START-HERE.md', 'CODEX-IOS-PROMPT.txt', 'docs/mac-ios-handoff-2026-11-06.md'}
    assert required <= payload.keys()
    assert len([name for name in payload if name.startswith('supabase/migrations/') and name.endswith('.sql')]) == 88
    assert not any(name.startswith('ios/') for name in payload)
    assert stat.S_IMODE(modes['android/gradlew']) & 0o111
    patterns = portable.private_patterns()
    for name, data in payload.items():
        assert not any(value in data for value in patterns), f'Private runtime value detected in {name}'
        assert not re.search(rb'-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----[\r\n]+[A-Za-z0-9+/=\r\n]{48}', data), f'Private key in {name}'
        assert not re.search(rb'\bsk_(?:live|test)_[A-Za-z0-9]{24,}', data), f'Payment secret in {name}'
        if name.endswith('.json'):
            try:
                value = json.loads(data)
            except (ValueError, UnicodeError):
                continue
            assert not (isinstance(value, dict) and (value.get('type') == 'service_account' or value.get('private_key'))), f'Credential JSON in {name}'
    manifest = {
        'createdAt': datetime.now(timezone.utc).isoformat(),
        'snapshot': 'Mac/iOS source handoff, project-local skills and documentation',
        'privateCredentialMatches': 0,
        'payload': [{'path': name, 'bytes': len(data), 'sha256': sha256(data).hexdigest(), 'mode': oct(modes[name])}
                    for name, data in sorted(payload.items())],
    }
    groups = Counter()
    for name, data in payload.items():
        groups[name.split('/')[0] if '/' in name else '(root)'] += len(data)
    summary = {
        'destination': str(DESTINATION), 'payloadFiles': len(payload),
        'uncompressedBytes': sum(map(len, payload.values())), 'skills': len(SKILLS),
        'sourceBytesByDirectory': dict(groups), 'migrationFiles': 88,
        'baselinePayloadFilesMatched': len(previous_names), 'privateCredentialMatches': 0,
        'iosBuildPerformed': False, 'originalProjectFilesRemoved': 0,
    }
    if not args.create:
        print(json.dumps(summary))
        return
    assert not DESTINATION.exists(), 'Preserve existing handoff archive; choose a new filename to create another snapshot'
    DESTINATION.parent.mkdir(parents=True, exist_ok=True)
    temporary = DESTINATION.with_suffix('.zip.partial')
    assert not temporary.exists(), 'Inspect incomplete archive before retrying'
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
        assert set(archive.namelist()) == {'PineVela3/' + name for name in payload} | {'PineVela3/SOURCE-MANIFEST.json'}
        for name, data in payload.items():
            assert archive.read('PineVela3/' + name) == data
            if name in origins:
                assert origins[name].read_bytes() == data, f'File changed while packaging: {name}'
    temporary.rename(DESTINATION)
    digest = sha256(DESTINATION.read_bytes()).hexdigest()
    DESTINATION.with_suffix('.zip.sha256').write_text(digest + '  ' + DESTINATION.name + '\n')
    summary.update({'zipBytes': DESTINATION.stat().st_size, 'zipSha256': digest,
                    'crcAndPayloadHashesVerified': True})
    DESTINATION.with_suffix('.report.json').write_text(json.dumps(summary, indent=2) + '\n')
    print(json.dumps(summary))


if __name__ == '__main__':
    main()
