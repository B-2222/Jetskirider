// Google AdSense on jetski-rider.com: its tag in the head of every page, and
// ads.txt. `npm run build` runs this last, on the finished pages in dist/web.
//
// Only the live branch built by Cloudflare Pages gets them. The same branch
// also goes to Vercel and GitHub Pages, and those must stay ad-free, so the tag
// is not in the pages themselves and ads.txt is not in the repository. The
// CrazyGames build (tools/build-crazygames.mjs) never comes through here.
// This is only the tag Google checks: there are no ad units.
//
//   ADS=1 npm run build      (to try it on this computer)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const LIVE_BRANCH = 'claude/happy-mccarthy-1at6ys';
const PAGES = ['index.html', 'how-to-play.html', 'maps.html', 'tricks.html', 'surfing.html', 'updates.html', 'craft-guide.html', 'about.html', 'privacy.html'];
const TAG = '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-3175451622807177" crossorigin="anonymous"></script>';
const ADS_TXT = 'google.com, pub-3175451622807177, DIRECT, f08c47fec0942fa0\n';

const { ADS, CF_PAGES, CF_PAGES_BRANCH } = process.env;
if (ADS === '1' || (CF_PAGES === '1' && CF_PAGES_BRANCH === LIVE_BRANCH)) {
  const out = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '../dist/web'));
  for (const f of PAGES) {
    const file = path.join(out, f), page = fs.readFileSync(file, 'utf8');
    if (page.split('</head>').length !== 2) throw new Error(f + ' changed: no one place for the AdSense tag');
    fs.writeFileSync(file, page.replace('</head>', () => TAG + '\n</head>'));
  }
  fs.writeFileSync(path.join(out, 'ads.txt'), ADS_TXT);
  console.log('AdSense tag on ' + PAGES.length + ' pages, and ads.txt');
} else console.log('no ads in this build');
