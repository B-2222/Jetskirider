// The installable app on jetski-rider.com: the manifest, the icons, sw.js (it
// keeps the game's files on the device) and the tags in the front page's head
// that point at them. `npm run build` runs this on the finished dist/web.
//
// Only Cloudflare Pages builds get it (the live site, and its previews for
// trying it out). Vercel, GitHub Pages, claude.ai and the CrazyGames build are
// left as they are: src/install.js does nothing without the manifest's tag.
//
//   PWA=1 npm run build      (to try it on this computer)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const { PWA, CF_PAGES } = process.env;
if (PWA === '1' || CF_PAGES === '1') {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const out = path.resolve(process.argv[2] || path.join(root, 'dist/web'));
  const BACK = '#04121a';
  const manifest = {
    id: '/',
    name: 'Jetski Rider',
    short_name: 'Jetski Rider',
    description: 'Ride jet skis, boats, surfboards, 4WDs and dirt bikes. Land tricks, race friends online and surf giant waves.',
    lang: 'en',
    start_url: '/',
    scope: '/',
    display: 'fullscreen',
    display_override: ['fullscreen', 'standalone'],
    orientation: 'landscape',
    background_color: BACK,
    theme_color: BACK,
    categories: ['games', 'sports'],
    icons: [
      { src: '/app/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/app/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/app/icon-mask-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/app/icon-mask-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
  fs.writeFileSync(path.join(out, 'manifest.webmanifest'), JSON.stringify(manifest, null, 1) + '\n');
  fs.mkdirSync(path.join(out, 'app'), { recursive: true });
  for (const f of fs.readdirSync(path.join(root, 'app'))) if (f.endsWith('.png')) fs.copyFileSync(path.join(root, 'app', f), path.join(out, 'app', f));

  // the front page: what a phone looks for when you add it to the home screen
  const file = path.join(out, 'index.html');
  let html = fs.readFileSync(file, 'utf8');
  const swap = (from, to) => {
    if (html.split(from).length !== 2) throw new Error('index.html changed: could not find ' + from);
    html = html.replace(from, () => to);
  };
  swap(
    '<link rel="apple-touch-icon" href="./icon.png">',
    [
      '<link rel="apple-touch-icon" sizes="180x180" href="/app/icon-apple-180.png">',
      '<link rel="manifest" href="/manifest.webmanifest">',
      `<meta name="theme-color" content="${BACK}">`,
      '<meta name="mobile-web-app-capable" content="yes">',
      '<meta name="apple-mobile-web-app-capable" content="yes">',
      '<meta name="apple-mobile-web-app-title" content="Jetski Rider">',
      '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
    ].join('\n')
  );
  fs.writeFileSync(file, html);

  // sw.js, with the version (a fingerprint of every file it keeps) and the list
  const game = fs.readdirSync(path.join(out, 'assets')).filter((f) => f.endsWith('.js'));
  const core = ['./', ...game.map((f) => './assets/' + f), './app/icon-192.png'];
  const sum = crypto.createHash('sha256');
  const sw = fs.readFileSync(path.join(root, 'app/sw.js'), 'utf8');
  sum.update(sw).update(html);
  for (const f of game) sum.update(f);
  const version = sum.digest('hex').slice(0, 10);
  fs.writeFileSync(path.join(out, 'sw.js'), sw.replace('__VERSION__', version).replace('__CORE__', JSON.stringify(core)));
  console.log('installable app: manifest, icons and sw.js ' + version);
} else console.log('no installable app in this build');
