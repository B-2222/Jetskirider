// Build the CrazyGames version: a folder (and a zip of it) to upload in the
// CrazyGames Developer Portal. Everything the game needs is inside (three.js,
// Firebase, the fonts); the only thing loaded from outside is the CrazyGames
// SDK itself, which their site needs. It is brand-free: JR_BRANDFREE swaps
// Sea-Doo, its models and the boat builders for made-up names (src/brand.js).
//
//   node tools/build-crazygames.mjs [outDir]     (default dist/crazygames)
//
// Needs esbuild (NODE_PATH pointing at a node_modules that has it) and the
// zip command. Test it locally with ?useLocalSdk=true or on localhost, where
// the SDK shows fake ads.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const esbuild = require('esbuild');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.resolve(process.argv[2] || path.join(root, 'dist/crazygames'));

// made-up names everywhere (src/brand.js reads this, here and in the game)
globalThis.JR_BRANDFREE = true;
const { debrand, BRANDS } = await import('../src/brand.js');

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

// the game: one module, plus a chunk for Firebase (loaded when online starts)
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
fs.rmSync(zip, { force: true });
execFileSync('zip', ['-r', '-q', '-X', zip, '.'], { cwd: out });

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
