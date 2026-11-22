"""Disposable hosted test stack; never loads .env or links a hosted project.

Only aggregate results leave the runner. Provider keys, captured mail, passwords,
cookies, SQL contents and diagnostic logs remain in private temporary files.
"""
import datetime
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import tomllib
from urllib.parse import urlsplit, urlunsplit

SUITES = {
    'auth': ['verify-supabase-local-auth.ts'],
    'rls': ['verify-supabase-local-rls.ts'],
    'support': ['verify-supabase-local-support.ts', 'verify-supabase-local-schema-security.ts', 'verify-supabase-local-chat-access.ts'],
}
if len(sys.argv) != 2 or sys.argv[1] not in SUITES:
    raise SystemExit('Choose auth, rls or support.')
suite = sys.argv[1]
repo = Path.cwd().resolve()
if (repo / '.env').exists():
    raise SystemExit('A credential-free checkout is required.')
temp_root = Path(os.environ['RUNNER_TEMP']).resolve()
private = Path(tempfile.mkdtemp(prefix='pinevela-audit-', dir=temp_root))
private.chmod(0o700)
project = private / 'stack'
project.mkdir(mode=0o700)
artifact = repo / 'artifacts' / ('runtime-' + suite)
artifact.mkdir(parents=True, exist_ok=True)
report_path = artifact / 'report.json'
env = {key: os.environ[key] for key in ['PATH', 'HOME', 'LANG', 'TZ', 'RUNNER_TEMP'] if key in os.environ}
env.update(NODE_ENV='test', TZ='UTC', LANG='C.UTF-8', NO_COLOR='1')
report = {'suite': suite, 'passed': False, 'provider': 'Supabase CLI 2.122.1 / Docker',
          'cloudRecordsModified': 0, 'fabricatedProviderResponses': 0, 'tests': []}
stage = 'tool verification'
stack_attempted = False


def save():
    report['finishedAt'] = datetime.datetime.now(datetime.timezone.utc).isoformat()
    report_path.write_text(json.dumps(report, indent=2) + '\n')


def command(args, *, cwd=repo, timeout=120, name='command'):
    result = subprocess.run(args, cwd=cwd, env=env, capture_output=True, timeout=timeout)
    for stream, data in [('stdout', result.stdout), ('stderr', result.stderr)]:
        target = private / (name + '-' + stream + '.log')
        with target.open('xb') as file:
            os.chmod(target, 0o600)
            file.write(data)
    if result.returncode:
        raise RuntimeError(name + ' failed')
    return result.stdout


def loopback(value, scheme):
    parsed = urlsplit(value)
    if parsed.scheme != scheme or parsed.hostname not in ['localhost', '127.0.0.1'] or not parsed.port or parsed.query or parsed.fragment:
        raise RuntimeError('Non-loopback provider endpoint refused')
    # Only CLI-generated literal localhost is normalized. No DNS host is accepted.
    return urlunsplit(parsed._replace(netloc=parsed.netloc.replace('localhost', '127.0.0.1')))


try:
    version = command(['supabase', '--version'], name='cli-version').decode().strip()
    if version != '2.122.1':
        raise RuntimeError('Pinned CLI version required')
    source = command(['git', 'rev-parse', 'HEAD'], name='source').decode().strip()
    if not re.fullmatch('[0-9a-f]{40}', source):
        raise RuntimeError('Expected checked-out source')
    report['sourceCommit'] = source
    project_id = 'pinevela-audit-' + os.environ['GITHUB_RUN_ID'] + '-' + os.environ['GITHUB_RUN_ATTEMPT'] + '-' + suite
    config = '''project_id = "PROJECT"
[api]
enabled = true
port = 54321
schemas = ["public", "storage", "graphql_public"]
extra_search_path = ["public", "extensions"]
max_rows = 1000
[db]
port = 54322
major_version = 17
[db.seed]
enabled = false
[studio]
enabled = false
[realtime]
enabled = false
[analytics]
enabled = false
[edge_runtime]
enabled = false
[inbucket]
enabled = true
port = 54324
[storage]
enabled = true
file_size_limit = "50MiB"
[auth]
enabled = true
site_url = "http://127.0.0.1:3000"
additional_redirect_urls = ["http://127.0.0.1:3000"]
jwt_expiry = 3600
enable_signup = true
[auth.email]
enable_signup = true
enable_confirmations = true
max_frequency = "1s"
[auth.rate_limit]
email_sent = 1000
token_refresh = 1000
sign_in_sign_ups = 1000
token_verifications = 1000
'''.replace('PROJECT', project_id)
    tomllib.loads(config)
    (project / 'supabase').mkdir(mode=0o700)
    (project / 'supabase' / 'config.toml').write_text(config)
    stage = 'disposable local providers startup'
    stack_attempted = True
    command(['supabase', 'start', '--exclude', 'studio,realtime,edge-runtime,logflare,vector,supavisor,imgproxy'],
            cwd=project, timeout=600, name='stack-start')
    stage = 'owned container and loopback verification'
    status = json.loads(command(['supabase', 'status', '-o', 'json'], cwd=project, name='stack-status'))
    status['API_URL'] = loopback(status['API_URL'], 'http')
    status['DB_URL'] = loopback(status['DB_URL'], 'postgresql')
    status['MAILPIT_URL'] = loopback(status.get('MAILPIT_URL') or status['INBUCKET_URL'], 'http')
    for key in ['ANON_KEY', 'SERVICE_ROLE_KEY']:
        if not isinstance(status.get(key), str) or len(status[key]) < 20:
            raise RuntimeError('Actual local legacy API keys required')
    container = 'supabase_db_' + project_id
    inspected = json.loads(command(['docker', 'inspect', container], name='database-container'))
    if len(inspected) != 1 or inspected[0]['Name'] != '/' + container or not inspected[0]['State']['Running']:
        raise RuntimeError('Exact owned running database container required')
    ports = inspected[0]['NetworkSettings']['Ports']['5432/tcp']
    if not any(int(p['HostPort']) == urlsplit(status['DB_URL']).port and p['HostIp'] in ['127.0.0.1', '0.0.0.0'] for p in ports):
        raise RuntimeError('CLI database port does not belong to this owned container')
    identifier = command(['docker', 'exec', container, 'psql', '-U', 'postgres', '-d', 'postgres', '-Atc',
                          'select system_identifier from pg_control_system()'], name='database-identity').decode().strip()
    if not re.fullmatch('[0-9]{16,20}', identifier):
        raise RuntimeError('Invalid owned database identity')
    status['DATABASE_SYSTEM_IDENTIFIER'] = identifier
    status_path = private / 'local-status.json'
    status_path.write_text(json.dumps(status))
    status_path.chmod(0o600)
    stage = 'fresh database and immutable application migrations'
    prepared = command(['node', '--import', 'tsx', 'scripts/prepare-local-supabase-workflow.ts', str(status_path)], name='prepare')
    preparation = json.loads(prepared.decode().strip().splitlines()[-1])
    if not preparation.get('prepared') or preparation['migrations'] != 89:
        raise RuntimeError('Actual reviewed migrations required')
    report['migrationVersions'] = preparation['migrations']
    metadata_path = Path(preparation['metadataPath'])
    for script in SUITES[suite]:
        stage = script
        output = command(['node', '--import', 'tsx', 'scripts/' + script, str(metadata_path)], timeout=900, name=script)
        results = []
        for line in output.decode().splitlines():
            try:
                value = json.loads(line)
            except ValueError:
                continue
            if isinstance(value, dict) and value.get('passed') is True:
                # Keys and primitive values only; no account, mail or fixture content.
                results.append({k: v for k, v in value.items() if isinstance(v, (bool, int)) and not isinstance(v, float)})
        if not results or not results[-1].get('checks'):
            raise RuntimeError('Aggregate actual-provider result required')
        report['tests'].append({'script': script, **results[-1]})
        save()
    report['passed'] = True
except Exception as error:
    report['failedStage'] = stage
    report['errorType'] = type(error).__name__
    if stage == 'fresh database and immutable application migrations':
        preparation_log = private / 'prepare-stderr.log'
        if preparation_log.exists():
            for line in preparation_log.read_text(errors='replace').splitlines():
                try:
                    failure = json.loads(line)
                except ValueError:
                    continue
                if isinstance(failure, dict) and re.fullmatch('[a-zA-Z0-9_]{3,80}', str(failure.get('code', ''))):
                    report['preparationCode'] = failure['code']
    # Existing tests retain private diagnostics. Only a static assertion label
    # or fixed error code can be copied out; actual/expected values are omitted.
    active = repo / '.security' / 'local-workflow' / 'active-run.json'
    if active.is_file():
        local = json.loads(active.read_text())
        root = Path(local.get('root', '/nonexistent'))
        if root.parent == Path('/tmp') and root.name.startswith('pinevela-workflow-'):
            logs = sorted((root / 'pinevela-harness').glob('worker-*.log'), key=lambda p: p.stat().st_mtime)
            if logs:
                diagnostic = logs[-1].read_text(errors='replace')[:1048576]
                label = re.search(r'^AssertionError(?: \[[A-Z_]+\])?: ([A-Za-z][A-Za-z0-9 ,;()./–↔-]{8,190})$', diagnostic, re.M)
                if label:
                    report['assertion'] = label.group(1)
                frames = re.findall(r'at .*?\((?:file://)?' + re.escape(str(repo)) + r'/((?:scripts|supabase)/[A-Za-z0-9_./-]+:\d+:\d+)\)', diagnostic)
                report['sourceFrames'] = frames[:3]
finally:
    if stack_attempted:
        try:
            command(['supabase', 'stop', '--no-backup'], cwd=project, timeout=120, name='stack-stop')
            report['disposableStackStopped'] = True
        except Exception:
            report['disposableStackStopped'] = False
    save()
    print(json.dumps(report))
if not report['passed']:
    raise SystemExit(1)
