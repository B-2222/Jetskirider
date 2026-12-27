// Build the web version that the website's host serves: Cloudflare Pages and
// Vercel both run `npm run build` and publish dist/web. Fewer requests per player: the whole game (src/,
// three.js and Firebase) goes into one minified file whose name carries a hash
// of its contents, and style.css goes inline into index.html. So one visit is
// index.html plus that one file, and a repeat visit is just index.html: the
// game file is cached for a year (_headers below, and vercel.json) and a new
// build has a new name, so updates still load. The fonts stay on Google Fonts.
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
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { craftPage } from './craft-guide.mjs';

// Send players from jetskirider.vercel.app on to jetski-rider.com, with their
// progress (src/moveover.js)? false: the old address just keeps working.
const SEND_ON = false;
// (only the build on Vercel does it. MOVE_OVER=1: to test it on this computer)
const MOVE_OVER = process.env.MOVE_OVER === '1' || (SEND_ON && !!process.env.VERCEL);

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

// the pictures of the game (shots/): into assets/ with a hash in the name, like
// everything there. Only the ones a page really uses
function pictures(page) {
  return page.replace(/\.\/shots\/([\w-]+)\.jpg/g, (_, n) => {
    const data = fs.readFileSync(path.join(root, 'shots', n + '.jpg'));
    const name = n + '-' + crypto.createHash('sha256').update(data).digest('hex').slice(0, 8) + '.jpg';
    fs.writeFileSync(path.join(assets, name), data);
    return './assets/' + name;
  });
}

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
// (on the old address this runs first, then the game if they are staying)
const mover = async (page, then) => {
  const b = await esbuild.build({
    stdin: { contents: `import { moveOver } from './src/moveover.js'; moveOver('${page}').then((gone) => { ${then} });`, resolveDir: root },
    bundle: true, format: 'esm', minify: true, target: 'es2020', write: false, external: ['./assets/*'], logLevel: 'warning',
  });
  return '<script type="module">' + b.outputFiles[0].text.trim().replace(/<\/script/gi, '<\\/script') + '</script>';
};
const start = MOVE_OVER ? await mover('game', `gone || import('./assets/${game}')`) : `<script type="module" src="./assets/${game}"></script>`;
swap(/<script type="module" src="\.\/src\/main\.js"><\/script>/, () => start);
if (!/rel="icon"/.test(html)) swap(/<\/title>/, '</title>\n<link rel="icon" href="data:,">');
if (/\.\/(src|vendor)\//.test(html)) throw new Error('index.html still points at ' + html.match(/\.\/(src|vendor)\/[^"']*/)[0]);
fs.writeFileSync(path.join(out, 'index.html'), pictures(html));
fs.copyFileSync(path.join(root, 'vendor/THREE-LICENSE'), path.join(out, 'THREE-LICENSE.txt'));
fs.copyFileSync(path.join(root, 'icon.png'), path.join(out, 'icon.png'));
// (the same picture at the address browsers and Google try by themselves)
fs.copyFileSync(path.join(root, 'favicon.ico'), path.join(out, 'favicon.ico'));

// the pages next to the game, one request each: pages.css goes inline, and
// the craft guide's list is made again from the game's own. Players only load
// these if they open them, and only Google and link previews ask for the rest
const pageCss = (await esbuild.transform(fs.readFileSync(path.join(root, 'pages.css'), 'utf8'), { loader: 'css', minify: true })).code;
const go = MOVE_OVER ? await mover('page', '') : '';
const PAGES = ['how-to-play.html', 'maps.html', 'tricks.html', 'surfing.html', 'updates.html', 'craft-guide.html', 'about.html', 'privacy.html'];
for (const f of PAGES) {
  const page = f === 'craft-guide.html' ? await craftPage() : fs.readFileSync(path.join(root, f), 'utf8');
  let done = page.replace('<link rel="stylesheet" href="./pages.css">', () => '<style>' + pageCss.trim() + '</style>');
  if (MOVE_OVER) done = done.replace('</head>', () => go + '</head>');
  if (done.includes('pages.css')) throw new Error(f + ' changed: could not put pages.css inside it');
  fs.writeFileSync(path.join(out, f), pictures(done));
}
for (const f of ['share.jpg', 'robots.txt', 'sitemap.xml']) fs.copyFileSync(path.join(root, f), path.join(out, f));

// an address that does not exist. (Without this page Cloudflare answers every
// wrong address with the game itself, so an old assets/ name would come back
// as a web page.)
fs.writeFileSync(
  path.join(out, '404.html'),
  `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Page not found - Jetski Rider</title>
<link rel="icon" type="image/png" href="/icon.png">
<style>${pageCss.trim()}</style>
</head>
<body>
<header class="top"><a class="brand" href="/">JETSKI RIDER</a></header>
<main>
<h1>Nothing out here but water</h1>
<p>That page does not exist. <a href="/">Play the game</a> or read <a href="/how-to-play.html">how to play</a>.</p>
</main>
</body>
</html>
`
);

// Cloudflare Pages' settings (Vercel's are in vercel.json, and it ignores
// these). Everything outside assets/ is checked for a new version each visit,
// which is what Pages does by itself.
// The pages.dev address is for us: Google should only list jetski-rider.com.
fs.writeFileSync(path.join(out, '_headers'), '/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n\nhttps://:project.pages.dev/*\n  X-Robots-Tag: noindex\n');
// Pages wants to send /about.html to /about. The links, the sitemap and Google
// all use the .html names, and so does every other host, so keep those.
fs.writeFileSync(path.join(out, '_redirects'), PAGES.map((f) => `/${f} /${f.replace('.html', '')} 200\n`).join(''));

// no real brand names, in the game or on a page (src/brand.js)
const { BRANDS } = await import('../src/brand.js');
for (const f of [path.join(assets, game), ...['index.html', ...PAGES].map((p) => path.join(out, p))]) {
  const s = fs.readFileSync(f, 'utf8'), m = s.match(BRANDS);
  if (m) throw new Error('brand name left in ' + path.basename(f) + ': ' + s.slice(Math.max(0, m.index - 60), m.index + 60));
}

const kb = (f) => (fs.statSync(f).size / 1024).toFixed(0) + ' KB';
console.log('built ' + path.relative(root, out) + (MOVE_OVER ? ' (sends players to the new address)' : '') + ': index.html ' + kb(path.join(out, 'index.html')) + ', assets/' + game + ' ' + kb(path.join(assets, game)));
