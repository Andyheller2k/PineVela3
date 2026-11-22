#!/usr/bin/env node
// Verify immediately after extraction, before installing dependencies or editing.
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const manifest = JSON.parse(readFileSync(resolve(root, 'SOURCE-MANIFEST.json'), 'utf8'));
const failures = [];
for (const entry of manifest.payload) {
  const target = resolve(root, entry.path);
  const rel = relative(root, target);
  if (isAbsolute(entry.path) || rel === '..' || rel.startsWith(`..${sep}`)) {
    failures.push({ path: entry.path, reason: 'Path outside project' });
    continue;
  }
  try {
    const stat = lstatSync(target);
    const actual = realpathSync(target);
    const actualRelative = relative(root, actual);
    if (stat.isSymbolicLink() || !stat.isFile() || actualRelative === '..'
      || actualRelative.startsWith(`..${sep}`)) throw new Error('Not a regular in-project file');
    const data = readFileSync(target);
    if (data.length !== entry.bytes
      || createHash('sha256').update(data).digest('hex') !== entry.sha256) {
      failures.push({ path: entry.path, reason: 'Content differs from transfer manifest' });
    }
  } catch { failures.push({ path: entry.path, reason: 'Missing or invalid file' }); }
}
console.log(JSON.stringify({ files: manifest.payload.length, passed: failures.length === 0, failures }, null, 2));
process.exitCode = failures.length ? 1 : 0;
