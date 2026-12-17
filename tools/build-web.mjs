// Build the web version that Vercel serves (vercel.json runs `npm run build`
// and publishes dist/web). Fewer requests per player: the whole game (src/,
// three.js and Firebase) goes into one minified file whose name carries a hash
// of its contents, and style.css goes inline into index.html. So one visit is
// index.html plus that one file, and a repeat visit is just index.html: the
// game file is cached for a year (vercel.json) and a new build has a new name,
// so updates still load. The fonts stay on Google Fonts (no Vercel requests).
// Anything else static added later (fonts, pictures, sounds) belongs in
// assets/ with a hash in its name too: everything in assets/ is cached for a
// year, so a file there must never change under the same name.
//
//   npm run build            (or: node tools/build-web.mjs [outDir])
//
// index.html and src/ are unchanged and still run as they are, unbundled (for
// testing, and for GitHub Pages / any host without a build step).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { craftPage } from './craft-guide.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(process.argv[2] || path.join(root, 'dist/web'));
const assets = path.join(out, 'assets');

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(assets, { recursive: true });

// Firebase stays out of the file unless the game uses it (src/backend.js)
const cloud = /^const BACKEND = 'cloudflare'/m.test(fs.readFileSync(path.join(root, 'src/backend.js'), 'utf8'));
const noFirebase = { name: 'no-firebase', setup: (b) => cloud && b.onLoad({ filter: /firebase-db\.js$/ }, () => ({ contents: 'export {}' })) };

// the game: one module (Firebase, if it is in use, is bundled in too, since
// every web visit loads it for the account anyway)
const r = await esbuild.build({
  entryPoints: { game: path.join(root, 'src/main.js') },
  bundle: true,
  splitting: false,
  format: 'esm',
  minify: true,
  target: 'es2020',
  outdir: assets,
  entryNames: '[name]-[hash]',
  alias: { three: path.join(root, 'vendor/three.module.min.js') },
  plugins: [noFirebase],
  legalComments: 'eof',
  metafile: true,
  logLevel: 'warning',
});
const outputs = Object.keys(r.metafile.outputs).filter((f) => f.endsWith('.js'));
if (outputs.length !== 1) throw new Error('expected one game file, got ' + outputs.join(', '));
const game = path.basename(outputs[0]);

// the page: style.css inline, the import map gone (three.js is inside the
// game file) and the game file by its hashed name. The icon is a file of its
// own (icon.png, drawn in tools/icon.svg), because Google wants one it can
// fetch. A browser asks for it once and then keeps it
const css = (await esbuild.transform(fs.readFileSync(path.join(root, 'style.css'), 'utf8'), { loader: 'css', minify: true })).code;
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const swap = (from, to) => {
  if (!from.test(html)) throw new Error('index.html changed: could not find ' + from);
  html = html.replace(from, to);
};
swap(/<link rel="stylesheet" href="\.\/style\.css">/, () => '<style>' + css.trim() + '</style>');
swap(/<script type="importmap">[\s\S]*?<\/script>\n?/, '');
swap(/<script type="module" src="\.\/src\/main\.js"><\/script>/, `<script type="module" src="./assets/${game}"></script>`);
if (!/rel="icon"/.test(html)) swap(/<\/title>/, '</title>\n<link rel="icon" href="data:,">');
if (/\.\/(src|vendor)\//.test(html)) throw new Error('index.html still points at ' + html.match(/\.\/(src|vendor)\/[^"']*/)[0]);
fs.writeFileSync(path.join(out, 'index.html'), html);
fs.copyFileSync(path.join(root, 'vendor/THREE-LICENSE'), path.join(out, 'THREE-LICENSE.txt'));
fs.copyFileSync(path.join(root, 'icon.png'), path.join(out, 'icon.png'));

// the pages next to the game, one request each: pages.css goes inline, and
// the craft guide's list is made again from the game's own. Players only load
// these if they open them, and only Google and link previews ask for the rest
const pageCss = (await esbuild.transform(fs.readFileSync(path.join(root, 'pages.css'), 'utf8'), { loader: 'css', minify: true })).code;
for (const f of ['how-to-play.html', 'craft-guide.html', 'about.html', 'privacy.html']) {
  const page = f === 'craft-guide.html' ? await craftPage() : fs.readFileSync(path.join(root, f), 'utf8');
  const done = page.replace('<link rel="stylesheet" href="./pages.css">', () => '<style>' + pageCss.trim() + '</style>');
  if (done.includes('pages.css')) throw new Error(f + ' changed: could not put pages.css inside it');
  fs.writeFileSync(path.join(out, f), done);
}
for (const f of ['share.jpg', 'robots.txt', 'sitemap.xml']) fs.copyFileSync(path.join(root, f), path.join(out, f));

const kb = (f) => (fs.statSync(f).size / 1024).toFixed(0) + ' KB';
console.log('built ' + path.relative(root, out) + ': index.html ' + kb(path.join(out, 'index.html')) + ', assets/' + game + ' ' + kb(path.join(assets, game)));
