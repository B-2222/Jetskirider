// Build the CrazyGames version: a folder (and a zip of it) to upload in the
// CrazyGames Developer Portal. Everything the game needs is inside (three.js,
// Firebase, the fonts); the only thing loaded from outside is the CrazyGames
// SDK itself, which their site needs. It is brand-free: JR_BRANDFREE swaps
// Sea-Doo, its models and the boat builders for made-up names (src/brand.js).
//
//   node tools/build-crazygames.mjs [outDir]     (default dist/crazygames)
//
// Needs esbuild (npm install). Test it locally with ?useLocalSdk=true or on localhost, where
// the SDK shows fake ads.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const esbuild = require('esbuild');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(process.argv[2] || path.join(root, 'dist/crazygames'));

// made-up names everywhere (src/brand.js reads this, here and in the game)
globalThis.JR_BRANDFREE = true;
const { debrand, BRANDS } = await import('../src/brand.js');

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

// Firebase stays out of the file unless the game uses it (src/backend.js)
const cloud = /^const BACKEND = 'cloudflare'/m.test(fs.readFileSync(path.join(root, 'src/backend.js'), 'utf8'));
const noFirebase = { name: 'no-firebase', setup: (b) => cloud && b.onLoad({ filter: /firebase-db\.js$/ }, () => ({ contents: 'export {}' })) };

// the game: one module, plus a chunk for Firebase if it is in use (loaded when
// online starts)
await esbuild.build({
  entryPoints: { main: path.join(root, 'src/main.js') },
  bundle: true,
  splitting: true,
  format: 'esm',
  minify: true,
  target: 'es2020',
  outdir: out,
  chunkNames: '[name]-[hash]',
  alias: { three: path.join(root, 'vendor/three.module.min.js') },
  define: { JR_BRANDFREE: 'true' },
  plugins: [noFirebase],
  legalComments: 'none',
});

// fonts (served from the same folder)
fs.mkdirSync(path.join(out, 'fonts'));
for (const f of fs.readdirSync(path.join(root, 'vendor/fonts'))) {
  if (f.endsWith('.woff2')) fs.copyFileSync(path.join(root, 'vendor/fonts', f), path.join(out, 'fonts', f));
}
const fonts = fs.readFileSync(path.join(root, 'vendor/fonts/fonts.css'), 'utf8');

// (without the links to the website's own pages and its note about saves:
// CrazyGames does not want links to a site where the game can be played)
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/<!-- web only[\s\S]*?<!-- \/web only -->/, '');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''); // (no comments)
const body = debrand(html.slice(html.indexOf('<body>') + 6, html.indexOf('<script type="module"')));
const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no">
<title>Jetski Rider</title>
<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>
<style>
${fonts}
${css}
</style>
</head>
<body>${body}<script type="module" src="./main.js"></script>
</body>
</html>
`;
fs.writeFileSync(path.join(out, 'index.html'), page);
fs.copyFileSync(path.join(root, 'vendor/THREE-LICENSE'), path.join(out, 'THREE-LICENSE.txt'));

// No real brand names left: not on the page, and not even inside the code
// (the same renames run over the built files), checked here.
const hit = page.match(BRANDS);
if (hit) throw new Error('brand name left on the page: ' + hit[0]);
for (const f of fs.readdirSync(out)) {
  if (!f.endsWith('.js')) continue;
  const p = path.join(out, f);
  const js = debrand(fs.readFileSync(p, 'utf8'));
  fs.writeFileSync(p, js);
  const m = js.match(BRANDS);
  if (m) throw new Error('brand name left in ' + f + ': ' + m[0] + ' … ' + js.slice(Math.max(0, m.index - 60), m.index + 60));
}

// the zip to upload (index.html at the top level)
const zip = out + '.zip';
const inside = fs.readdirSync(out, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.join(f.parentPath, f.name)).sort();
const parts = [], index = [];
let at = 0;
for (const f of inside) {
  const name = Buffer.from(path.relative(out, f).split(path.sep).join('/'));
  const data = fs.readFileSync(f);
  const body = zlib.deflateRawSync(data, { level: 9 });
  // (the same fields at the front of the file and in the list at the end:
  // version, flags, deflate, a fixed date, checksum, both sizes, name length)
  const head = Buffer.alloc(26);
  head.writeUInt16LE(20, 0);
  head.writeUInt16LE(8, 4);
  head.writeUInt16LE(0x5a21, 8);
  head.writeUInt32LE(zlib.crc32(data), 10);
  head.writeUInt32LE(body.length, 14);
  head.writeUInt32LE(data.length, 18);
  head.writeUInt16LE(name.length, 22);
  parts.push(Buffer.from([0x50, 0x4b, 3, 4]), head, name, body);
  const tail = Buffer.alloc(14);
  tail.writeUInt32LE(at, 10);
  index.push(Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), head, tail, name);
  at += 30 + name.length + body.length;
}
const list = Buffer.concat(index);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(inside.length, 8);
end.writeUInt16LE(inside.length, 10);
end.writeUInt32LE(list.length, 12);
end.writeUInt32LE(at, 16);
fs.writeFileSync(zip, Buffer.concat([...parts, list, end]));

let total = 0, files = 0;
const walk = (d) => {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) walk(p);
    else {
      total += fs.statSync(p).size;
      files++;
    }
  }
};
walk(out);
console.log('wrote', out, '·', files, 'files ·', (total / 1024).toFixed(0) + ' KB · zip', (fs.statSync(zip).size / 1024).toFixed(0) + ' KB');
