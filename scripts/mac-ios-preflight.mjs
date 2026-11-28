#!/usr/bin/env node
// Read-only: inspect this Mac, never install software or contact hosted services.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statfsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const checks = [];
const record = (name, passed, detail) => checks.push({ name, passed, detail });
const run = (command, args) => execFileSync(command, args, {
  encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'pipe'],
}).trim();
const nodeMajor = Number(process.versions.node.split('.')[0]);
record('Node', nodeMajor >= 22, process.version);
record('macOS', process.platform === 'darwin', process.platform);
const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
const versions = ['@capacitor/core', '@capacitor/android', '@capacitor/ios', '@capacitor/cli'].map(name => ({
  name,
  configured: pkg.dependencies?.[name] || pkg.devDependencies?.[name],
  locked: lock.packages?.[`node_modules/${name}`]?.version,
}));
const major = versions[0].locked?.split('.')[0];
record('Capacitor lockfile', Boolean(major) && versions.every(item =>
  item.configured === item.locked && item.locked?.split('.')[0] === major), versions);
record('npm', (() => { try { return Boolean(run('npm', ['--version'])); } catch { return false; } })(),
  'npm must be available in this Terminal');

if (process.platform === 'darwin') {
  try {
    const version = run('sw_vers', ['-productVersion']);
    const [major, minor] = version.split('.').map(Number);
    record('macOS 15.6+ for Xcode 26', major > 15 || (major === 15 && minor >= 6), version);
  } catch { record('macOS 15.6+ for Xcode 26', false, 'Unable to read macOS version'); }
  try {
    const selected = run('xcode-select', ['-p']);
    record('Full Xcode selected', /\.app\/Contents\/Developer$/.test(selected), selected);
  } catch { record('Full Xcode selected', false, 'Install/select full Xcode'); }
  try {
    const version = run('xcodebuild', ['-version']);
    const major = Number(version.match(/Xcode\s+(\d+)/)?.[1] || 0);
    record('Xcode 26+', major >= 26, version);
  } catch { record('Xcode 26+', false, 'Complete Xcode first-run setup and accept its license'); }
  try {
    const result = JSON.parse(run('xcrun', ['simctl', 'list', 'devices', 'available', '--json']));
    const phones = Object.entries(result.devices || {})
      .filter(([runtime]) => runtime.includes('iOS'))
      .flatMap(([, devices]) => devices)
      .filter(device => device.isAvailable && device.name.includes('iPhone'));
    record('Available iPhone Simulator', phones.length > 0, phones.map(device => device.name));
  } catch { record('Available iPhone Simulator', false, 'Install an iOS runtime in Xcode → Settings → Components'); }
}

let storage = null;
try {
  const disk = statfsSync(root);
  const freeGiB = Math.round(disk.bavail * disk.bsize / 1024 ** 3 * 10) / 10;
  storage = {
    freeGiB,
    recommendedNativeFreeGiB: 50,
    meetsPlanningBudget: freeGiB >= 50,
    note: 'Planning budget for Xcode, one iOS runtime, install staging and builds; actual sizes vary. Hosted builds do not require those local downloads.',
  };
} catch { /* Toolchain checks remain useful if the filesystem cannot be queried. */ }

const report = {
  checks,
  toolchainReady: checks.every(check => check.passed),
  storage,
  hostedBuildWorkflow: existsSync(join(root, '.github', 'workflows', 'ios-simulator.yml')),
  iosProjectExists: existsSync(join(root, 'ios', 'App', 'App.xcodeproj')),
  iosDependency: pkg.dependencies?.['@capacitor/ios'] || null,
  next: 'See docs/ios-progress.md for the hosted Mac workflow and native implementation status. Simulator compilation alone does not verify secure startup or login.',
  scope: 'Local read-only toolchain checks; no iOS build, native plugin or authentication verification.',
};
console.log(JSON.stringify(report, null, 2));
process.exitCode = report.toolchainReady ? 0 : 1;
