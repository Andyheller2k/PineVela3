import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = fileURLToPath(new URL('../', import.meta.url));
const directory = path.join(root, 'assets/marketing-artwork');
const portrait = path.join(root, 'assets/login-market-new.png');
const welcome = path.join(root, 'assets/landing-welcome-transparent.png');

async function encode(source, { width, quality } = {}) {
  const input = () => width ? sharp(source).resize({ width }) : sharp(source);
  const expected = await input().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const encoded = await input().webp({ quality, alphaQuality: 100, smartSubsample: true, effort: 6, exact: true }).toBuffer();
  const decoded = await sharp(encoded).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(decoded.info.width, expected.info.width);
  assert.equal(decoded.info.height, expected.info.height);
  for (let i = 3; i < expected.data.length; i += 4) {
    assert.equal(decoded.data[i], expected.data[i], `Alpha channel changed in ${path.basename(source)} at pixel ${i >> 2}`);
  }
  return encoded;
}

const [full, mobile, landing] = await Promise.all([
  encode(portrait, { quality: 92 }),
  encode(portrait, { width: 768, quality: 92 }),
  encode(welcome, { quality: 92 }),
]);
await Promise.all([
  fs.writeFile(path.join(directory, 'login-market.webp'), full),
  fs.writeFile(path.join(directory, 'login-market-mobile.webp'), mobile),
  fs.writeFile(path.join(directory, 'landing-welcome.webp'), landing),
]);
console.log(JSON.stringify({ fullBytes: full.length, mobileBytes: mobile.length, landingBytes: landing.length, alphaRoundTripsMatch: true }));
