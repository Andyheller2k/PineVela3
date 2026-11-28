import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = fileURLToPath(new URL('../', import.meta.url));
const load = file => fs.readFile(path.join(root, file));
const save = async (file, contents) => {
  const output = path.join(root, file);
  await fs.mkdir(path.dirname(output), { recursive: true });
  await fs.writeFile(output, contents);
};
const master = (await load('assets/branding/pinevela-mark.svg')).toString('utf8');
const shapes = [...master.matchAll(/<path fill="(#[0-9A-F]{6})" d="([^"]+)"\/>/g)]
  .map(([, color, d]) => ({ color, d }));
assert.equal(shapes.length, 6, 'The mark must have six layers, including two white layers');
const art = shapes.map(({ color, d }) => `<path fill="${color}" d="${d}"/>`).join('');
const darkArt = shapes.map(({ color, d }, index) => `<path fill="${color}" d="${d}"${index === 1 ? ' stroke="#E1E6FF" stroke-width="5" stroke-linejoin="round"' : ''}/>`).join('');

function png(width, height = width, { scale = 1, background, inner = art, circle = false } = {}) {
  const size = Math.min(width, height) * scale;
  const backing = background ? circle
    ? `<circle cx="${width / 2}" cy="${height / 2}" r="${Math.min(width, height) / 2}" fill="${background}"/>`
    : `<rect width="${width}" height="${height}" fill="${background}"/>` : '';
  const picture = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${backing}<g transform="translate(${(width - size) / 2} ${(height - size) / 2}) scale(${size / 512})">${inner}</g></svg>`;
  const image = sharp(Buffer.from(picture));
  return (background && !circle ? image.removeAlpha() : image).png({ compressionLevel: 9 }).toBuffer();
}

function svgShapes(paths, size, scale, { darkEdge = false, evenOdd = false } = {}) {
  const offset = 256 * (1 - scale);
  const layers = paths.map(({ color, d }, i) =>
    `        <path android:fillColor="${color}" android:pathData="${d}"${evenOdd ? ' android:fillType="evenOdd"' : ''}${darkEdge && i === 1 ? ' android:strokeColor="#E1E6FF" android:strokeWidth="5" android:strokeLineJoin="round"' : ''} />`
  ).join('\n');
  return `<?xml version="1.0" encoding="utf-8"?>
<!-- Generated from assets/branding/pinevela-mark.svg. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="${size}dp" android:height="${size}dp"
    android:viewportWidth="512" android:viewportHeight="512">
    <group android:translateX="${offset}" android:translateY="${offset}" android:scaleX="${scale}" android:scaleY="${scale}">
${layers}
    </group>
</vector>
`;
}

// Status-bar icons need a monochrome alpha silhouette. Keep the window grid
// and arch legible as cutouts at 24dp; full color icons use opaque white.
const monoPaths = [...shapes.slice(0, 2).map(({ d }) => ({ color: '#FFFFFF', d })),
  { color: '#FFFFFF', d: shapes[2].d + shapes[3].d + shapes[4].d }];
const silhouette = monoPaths.map(({ color, d }) => `<path fill="${color}" fill-rule="evenodd" d="${d}"/>`).join('');
const inset = { scale: 0.68, background: '#FFFFFF' };
const outputs = [
  save('public/store-covers/pinevela-logo.svg', master),
  png(192).then(bytes => save('public/icons/pinevela-192.png', bytes)),
  png(512).then(bytes => save('public/icons/pinevela-512.png', bytes)),
  png(512, 512, { scale: 0.78, background: '#FFFFFF' }).then(bytes => save('public/icons/pinevela-maskable-512.png', bytes)),
  png(180, 180, { scale: 0.83, background: '#FFFFFF' }).then(bytes => save('public/icons/apple-touch-icon.png', bytes)),
  png(96, 96, { scale: 0.91, inner: silhouette }).then(bytes => save('public/icons/push-badge.png', bytes)),
  png(192).then(bytes => save('public/brand/pinevela-email-logo-v2.png', bytes)),
  png(120).then(bytes => save('assets/branding/pinevela-google-oauth-120.png', bytes)),
  // Keep the 84:90 aspect ratio of the two existing Supabase email templates.
  png(448, 480).then(bytes => save('assets/branding/pinevela-supabase-email-logo.png', bytes)),
  png(1024, 1024, { scale: 0.84, background: '#FFFFFF' }).then(bytes => save('ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', bytes)),
  png(216).then(bytes => save('ios/App/App/Assets.xcassets/PineVelaLaunchMark.imageset/pinevela-mark@3x.png', bytes)),
  png(216, 216, { inner: darkArt }).then(bytes => save('ios/App/App/Assets.xcassets/PineVelaLaunchMark.imageset/pinevela-mark-dark@3x.png', bytes)),
];

outputs.push((async () => {
  const sizes = [16, 32, 48, 96];
  const images = await Promise.all(sizes.map(size => png(size)));
  const directory = Buffer.alloc(6 + 16 * sizes.length);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(sizes.length, 4);
  let offset = directory.length;
  images.forEach((data, index) => {
    const start = 6 + 16 * index;
    directory[start] = directory[start + 1] = sizes[index];
    directory.writeUInt16LE(1, start + 4);
    directory.writeUInt16LE(32, start + 6);
    directory.writeUInt32LE(data.length, start + 8);
    directory.writeUInt32LE(offset, start + 12);
    offset += data.length;
  });
  await save('public/favicon.ico', Buffer.concat([directory, ...images]));
})());

for (const cover of ['campus-blue', 'forest-glass', 'golden-pine', 'midnight-campus']) {
  const file = `public/store-covers/${cover}.svg`;
  const svg = (await load(file)).toString();
  const logo = /<g (?:data-pinevela-cover-mark="true" )?transform="translate\((?:730 155|718\.08 145)\) scale\((?:2\.2|0\.32)\)">[^]*?<\/g>/;
  assert.equal(svg.match(logo)?.length, 1, file);
  outputs.push(save(file, svg.replace(logo, `<g data-pinevela-cover-mark="true" transform="translate(718.08 145) scale(0.32)">${art}</g>`)));
}

const android = 'android/app/src/main/res/';
outputs.push(
  save(android + 'drawable/pinevela_splash_logo.xml', svgShapes(shapes, 288, 0.69)),
  save(android + 'drawable-night/pinevela_splash_logo.xml', svgShapes(shapes, 288, 0.69, { darkEdge: true })),
  save(android + 'drawable/ic_stat_pinevela.xml', svgShapes(monoPaths, 24, 1, { evenOdd: true })),
  save(android + 'drawable-v24/ic_launcher_foreground.xml', svgShapes(shapes, 108, 0.61)),
  png(192, 192, { scale: 0.83 }).then(bytes => save(android + 'drawable-nodpi/pinevela_launcher.png', bytes)),
);
for (const [density, multiplier] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
  const folder = `${android}mipmap-${density}/`;
  const size = Math.round(48 * multiplier);
  outputs.push(
    png(size, size, { ...inset, scale: 0.82 }).then(bytes => save(folder + 'ic_launcher.png', bytes)),
    png(size, size, { ...inset, scale: 0.78, circle: true }).then(bytes => save(folder + 'ic_launcher_round.png', bytes)),
    png(108 * multiplier, 108 * multiplier, { scale: 0.61 }).then(bytes => save(folder + 'ic_launcher_foreground.png', bytes)),
  );
}
// Preserve the configured density/orientation resource dimensions.
for (const folder of await fs.readdir(path.join(root, android))) {
  if (!/^drawable(?:-(?:port|land)-\w+dpi)?$/.test(folder)) continue;
  const file = android + folder + '/splash.png';
  const prior = await load(file);
  const { width, height } = await sharp(prior).metadata();
  assert(width && height);
  outputs.push(png(width, height, { scale: 0.31, background: '#FFFFFF' }).then(bytes => save(file, bytes)));
}

await Promise.all(outputs);
console.log(`Generated ${outputs.length} PineVela marks, icon resources and cover files.`);
