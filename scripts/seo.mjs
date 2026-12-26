/* Tube Media — small technical SEO pass, run in CI (.github/workflows/seo.yml) or
   by hand with `node scripts/seo.mjs`. No dependencies. It is idempotent:
   1. the main menu and the static footer links (Tools, Guides, Site) on every
      HTML page, so crawlers that skip JavaScript still see them (the browser
      script already skips a link that is present);
   2. one 1200×630 share card — og:image, og:image:width/height/alt and
      twitter:image — on every HTML page;
   3. <lastmod> on every sitemap URL, from the file's last git commit date. */
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://youtubemedia.com';
const OG_IMAGE = SITE + '/images/og/tube-media.png';
const OG_ALT = 'Tube Media — free creator money tools';

const TOOLS = [
  ['tools/earnings-calculator.html', 'Earnings calculator'],
  ['tools/sponsorship-calculator.html', 'Brand deal calculator'],
  ['tools/engagement-calculator.html', 'Engagement rate'],
  ['tools/forex-risk-calculator.html', 'Forex risk calculator'],
  ['tools/tax-set-aside-calculator.html', 'Tax set-aside calculator'],
  ['tools/brand-deal-invoice.html', 'Brand deal invoice generator'],
  ['tools/rate-card.html', 'Creator rate card generator'],
  ['tools/media-kit.html', 'Creator media kit generator'],
  ['tools/pitch-email.html', 'Creator pitch email generator'],
  ['tools/pitch-tracker.html', 'Creator pitch tracker'],
  ['tools/contract-checklist.html', 'Brand deal checklist'],
  ['tools/content-calendar.html', 'Creator content calendar']
];
const GUIDES = [
  ['guides/creator-money-guide.html', 'Complete creator money guide'],
  ['guides/youtube-earnings-by-subscribers.html', 'Earnings by subscribers'],
  ['guides/youtube-rpm-by-niche.html', 'YouTube RPM by niche'],
  ['guides/tiktok-creator-rewards-payout.html', 'TikTok Creator Rewards'],
  ['guides/instagram-brand-deal-rates.html', 'Instagram brand deal rates'],
  ['guides/youtube-earnings-by-country.html', 'YouTube earnings by country']
];
const SITE_LINKS = [
  ['dancehall/index.html', 'Dancehall timeline'],
  ['answers.html', 'Answers'],
  ['editorial.html', 'Editorial standards'],
  ['resources.html', 'Resources'],
  ['tools/media-downloader.html', 'Media downloader'],
  ['sky/index.html', 'Sky'],
  ['love/index.html', 'Love'],
  ['market/index.html', 'Market'],
  ['forex/index.html', 'Forex'],
  ['world-university/index.html', 'World University']
];

async function htmlFiles(dir, out) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    if (e.name === '.git' || e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) await htmlFiles(full, out);
    else if (/\.html$/i.test(e.name)) out.push(path.relative(ROOT, full).split(path.sep).join('/'));
  }
  return out;
}

/* find the footer nav block for one column, or -1 */
function navBlock(html, label) {
  const open = '<nav class="footer-col" aria-label="' + label + '">';
  const s = html.indexOf(open);
  if (s < 0) return null;
  const e = html.indexOf('</nav>', s);
  if (e < 0) return null;
  return { start: s, end: e + 6 };
}

function addLinks(html, label, list, prefix, before) {
  const b = navBlock(html, label);
  if (!b) return html;
  let block = html.slice(b.start, b.end);
  const missing = list.filter((row) => block.indexOf('href="' + prefix + row[0] + '"') < 0);
  if (!missing.length) return html;
  const added = missing.map((row) => '<a href="' + prefix + row[0] + '">' + row[1] + '</a>').join('\n      ');
  if (before) {
    const anchor = 'href="' + prefix + before.href + '"';
    const at = block.indexOf(anchor);
    if (at > -1) {
      const ls = block.lastIndexOf('\n', at);
      block = block.slice(0, ls + 1) + '      ' + added + '\n' + block.slice(ls + 1);
    } else {
      block = block.slice(0, -6) + '\n      ' + added + '\n    ' + block.slice(-6);
    }
  } else {
    block = block.slice(0, -6) + '\n      ' + added + '\n    ' + block.slice(-6);
  }
  return html.slice(0, b.start) + block + html.slice(b.end);
}

/* the same short main menu the page script builds, written into the HTML so
   crawlers and browsers without JavaScript get it too */
const MAIN_MENU = [
  ['tools/earnings-calculator.html', 'Earnings'],
  ['tools/sponsorship-calculator.html', 'Brand deals'],
  ['guides.html', 'Guides'],
  ['news.html', 'News'],
  ['dancehall/index.html', 'Dancehall'],
  ['about.html', 'About']
];

function setMainMenu(html, prefix) {
  const open = '<nav class="site-nav" id="site-nav" aria-label="Main">';
  const s = html.indexOf(open);
  if (s < 0) return html;
  const e = html.indexOf('</nav>', s);
  if (e < 0) return html;
  const links = MAIN_MENU.map((row) => '      <a href="' + prefix + row[0] + '">' + row[1] + '</a>').join('\n');
  const next = html.slice(0, s) + open + '\n' + links + '\n    ' + html.slice(e);
  return next === html ? html : next;
}

function addOgImage(html) {
  if (html.indexOf('property="og:image"') > -1) return html;
  const tags = [
    '<meta property="og:image" content="' + OG_IMAGE + '">',
    '<meta property="og:image:type" content="image/png">',
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta property="og:image:alt" content="' + OG_ALT + '">'
  ];
  if (html.indexOf('name="twitter:image"') < 0) {
    tags.push('<meta name="twitter:image" content="' + OG_IMAGE + '">');
    tags.push('<meta name="twitter:image:alt" content="' + OG_ALT + '">');
  }
  const block = tags.join('\n');
  const m = html.match(/<meta property="og:url"[^>]*>\n/);
  if (m && m.index != null) {
    const at = m.index + m[0].length;
    return html.slice(0, at) + block + '\n' + html.slice(at);
  }
  const head = html.indexOf('</head>');
  if (head < 0) return html;
  return html.slice(0, head) + block + '\n' + html.slice(head);
}

function gitDate(rel) {
  try {
    const out = execFileSync('git', ['log', '-1', '--format=%cs', '--', rel], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(out) ? out : '';
  } catch (e) {
    return '';
  }
}

const today = new Date().toISOString().slice(0, 10);

const files = await htmlFiles(ROOT, []);
let changed = 0;
for (const rel of files) {
  const file = path.join(ROOT, rel);
  let html = await readFile(file, 'utf8');
  const before = html;
  const notFound = /data-page="not-found"/.test(html);
  const prefix = notFound ? '/' : '../'.repeat(Math.max(0, rel.split('/').length - 1));
  html = addLinks(html, 'Tools', TOOLS, prefix, null);
  html = addLinks(html, 'Guides', GUIDES, prefix, null);
  html = addLinks(html, 'Site', SITE_LINKS, prefix, { href: 'terms.html' });
  html = setMainMenu(html, prefix);
  html = addOgImage(html);
  if (html !== before) {
    await writeFile(file, html, 'utf8');
    changed += 1;
    console.log('[seo] updated ' + rel);
  }
}
console.log('[seo] footer links + share image: ' + changed + ' of ' + files.length + ' pages updated');

/* sitemap lastmod from each file's last commit date */
const smFile = path.join(ROOT, 'sitemap.xml');
let sm = await readFile(smFile, 'utf8');
const smBefore = sm;
sm = sm.replace(/<url>[\s\S]*?<\/url>/g, (block) => {
  const loc = (block.match(/<loc>([^<]+)<\/loc>/) || [])[1] || '';
  if (!loc) return block;
  let rel = loc.replace(/^https?:\/\/[^/]+\/?/, '');
  if (!rel || rel.endsWith('/')) rel += 'index.html';
  const date = gitDate(rel) || today;
  const out = block.replace(/\s*<lastmod>[^<]*<\/lastmod>/g, '');
  return out.replace('</loc>', '</loc>\n    <lastmod>' + date + '</lastmod>');
});
if (sm !== smBefore) {
  await writeFile(smFile, sm, 'utf8');
  console.log('[seo] updated sitemap lastmod');
} else {
  console.log('[seo] sitemap already up to date');
}
