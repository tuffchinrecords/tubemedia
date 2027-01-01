/* Tube Media — Search Console check.
   Search Console's page reports boil down to three faults: an address in the
   sitemap that is not a live, indexable page of its own; a page whose
   canonical points somewhere other than itself; and a link that lands on
   nothing (a 404). The same pass catches the faults that spoil a result or a
   share card before Search Console sees them: structured data that does not
   parse, a share image or an <img> that is not in the repository, a missing
   title or description, a redirect that points at another redirect, and a
   news sitemap entry with no page behind it. Share images are drawn by the
   cards workflow (scripts/build-cards.mjs), so a brand-new page's card image
   arrives in that run, not this one. This walks the site the way the crawler
   does and exits non-zero with a list when anything is found. No
   dependencies, read-only. Runs in the SEO workflow after the pages and the
   sitemap are written, or by hand: `node scripts/check-console.mjs` */
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://youtubemedia.com';
const SKIP = new Set(['.git', 'node_modules', 'functions', 'd1', 'scripts', 'css', 'js', 'images', 'scratchpad']);

const existsCache = new Map();
const exists = async (rel) => {
  if (existsCache.has(rel)) return existsCache.get(rel);
  let ok = false;
  try { ok = (await stat(path.join(ROOT, rel))).isFile(); } catch (err) { ok = false; }
  existsCache.set(rel, ok);
  return ok;
};

async function htmlFiles(dir, out = []) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    if (e.name.startsWith('.') || SKIP.has(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) await htmlFiles(full, out);
    else if (/\.html$/i.test(e.name)) out.push(path.relative(ROOT, full).split(path.sep).join('/'));
  }
  return out;
}

const errors = [];

/* the redirects the site keeps (pages or _redirects) */
let redirects = [];
try {
  redirects = (await readFile(path.join(ROOT, '_redirects'), 'utf8')).split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && !/^https?:\/\//i.test(l))
    .map((l) => l.split(/\s+/))
    .filter((r) => r.length >= 2)
    .map((r) => ({ from: r[0], to: r[1] }));
} catch (err) { redirects = []; }
const redirected = (p) => redirects.some((r) => (r.from.slice(-1) === '*' ? p.startsWith(r.from.slice(0, -1)) : p === r.from));
for (const r of redirects) {
  if (r.to.startsWith('/') && redirected(r.to)) errors.push('redirect points at another redirect: ' + r.from + ' → ' + r.to);
}

/* 1. the sitemap: every address is one live page at itself */
let locs = [];
try {
  const sm = await readFile(path.join(ROOT, 'sitemap.xml'), 'utf8');
  locs = Array.from(sm.matchAll(/<loc>([^<]+)<\/loc>/g), (m) => m[1].trim());
} catch (err) {
  errors.push('sitemap.xml cannot be read: ' + err.message);
}
const seenLoc = new Set();
for (const loc of locs) {
  if (seenLoc.has(loc)) errors.push('sitemap lists this address twice: ' + loc);
  seenLoc.add(loc);
  if (!loc.startsWith(SITE + '/')) { errors.push('sitemap address is not on ' + SITE + ': ' + loc); continue; }
  const p = loc.slice(SITE.length);
  let rel = p.slice(1);
  if (p === '/') rel = 'index.html';
  else if (p.endsWith('/')) rel = rel + 'index.html';
  else if (!/\.[a-z0-9]{2,5}$/i.test(rel)) rel = rel + '.html';
  let html = '';
  try {
    html = await readFile(path.join(ROOT, rel), 'utf8');
  } catch (err) {
    errors.push('sitemap address has no page: ' + loc);
    continue;
  }
  if (!/\.html$/i.test(rel)) continue;
  const robots = (html.match(/<meta name="robots" content="([^"]*)"/i) || [])[1] || '';
  if (/noindex/i.test(robots)) errors.push('sitemap address is noindex: ' + loc);
  if (/http-equiv="refresh"/i.test(html)) errors.push('sitemap address is a redirect stub: ' + loc);
  const canon = (html.match(/<link rel="canonical" href="([^"]*)"/i) || [])[1] || '';
  if (canon && canon !== loc) errors.push('sitemap address names another canonical (' + canon + '): ' + loc);
}

/* 2 and 3. each page's canonical is itself, and each internal link lands on a
   page the site really serves (or an address _redirects sends on) */
const files = await htmlFiles(ROOT);
const set = new Set(files);
const selfUrl = (rel) => {
  if (rel === 'index.html') return SITE + '/';
  if (rel.endsWith('/index.html')) return SITE + '/' + rel.replace(/index\.html$/, '');
  return SITE + '/' + rel.replace(/\.html$/, '');
};
let checkedLinks = 0;
for (const rel of files) {
  let html = '';
  try { html = await readFile(path.join(ROOT, rel), 'utf8'); } catch (err) { continue; }
  const robots = (html.match(/<meta name="robots" content="([^"]*)"/i) || [])[1] || '';
  const noindex = /noindex/i.test(robots) || rel === '404.html' || rel === 'offline.html';
  const canon = (html.match(/<link rel="canonical" href="([^"]*)"/i) || [])[1] || '';
  if (!noindex && canon && canon !== selfUrl(rel)) {
    errors.push('canonical is not itself: ' + rel + ' → ' + canon);
  }
  if (!noindex) {
    const title = (html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '';
    const desc = (html.match(/<meta name="description" content="([^"]*)"/i) || [])[1] || '';
    if (!title.trim()) errors.push('page has no title: ' + rel);
    if (!desc.trim()) errors.push('page has no meta description: ' + rel);
  }
  for (const m of html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(m[1].trim());
      if (!data || typeof data !== 'object') errors.push('structured data is not an object: ' + rel);
    } catch (err) {
      errors.push('structured data does not parse: ' + rel + ' (' + String((err && err.message) || err).slice(0, 70) + ')');
    }
  }
  for (const m of html.matchAll(/<meta\s+(?:property|name)="(?:og:image|twitter:image)"\s+content="([^"]+)"/gi)) {
    const u = m[1].trim();
    if (!u.startsWith(SITE + '/')) continue;
    const assetRel = u.slice(SITE.length + 1).split('?')[0];
    if (!(await exists(assetRel))) errors.push('share image is missing: ' + rel + ' → ' + u);
  }
  for (const m of html.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/gi)) {
    const src = m[1].trim();
    if (!src || /^(https?:|data:|\/\/)/i.test(src)) continue;
    const assetRel = src.startsWith('/')
      ? src.slice(1).split('?')[0]
      : path.posix.normalize(path.posix.join(path.posix.dirname(rel), src.split('?')[0]));
    if (!(await exists(assetRel))) errors.push('image is missing: ' + rel + ' → ' + src);
  }
  for (const m of html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/gi)) {
    const href = m[1];
    if (!href || /^(https?:|mailto:|tel:|#|javascript:|data:|\/\/)/i.test(href)) continue;
    const clean = href.split('#')[0].split('?')[0];
    if (!clean) continue;
    const p = clean.startsWith('/')
      ? path.posix.normalize(clean)
      : path.posix.normalize(path.posix.join(path.posix.dirname(rel), clean));
    const flat = path.posix.normalize(p).replace(/^\/+/, '').replace(/^\.\//, '').replace(/\/+$/, '');
    const candidates = flat === '' || flat === '.'
      ? ['index.html']
      : [flat, flat + '/index.html', flat + '.html'];
    checkedLinks += 1;
    if (candidates.some((c) => set.has(c))) continue;
    if (redirected(p)) continue;
    /* a link to a file that is not a page (a PDF, an image, the manifest) */
    const base = flat === '.' ? '' : flat;
    if (/\.[a-z0-9]{2,5}$/i.test(base) && !/\.html?$/i.test(base)) {
      try { await stat(path.join(ROOT, base)); continue; } catch (err) { /* missing */ }
    }
    errors.push('link lands on nothing: ' + rel + ' → ' + href);
  }
}

/* 4. the news sitemap names only pages that are really there */
let newsLocs = 0;
try {
  const ns = await readFile(path.join(ROOT, 'news-sitemap.xml'), 'utf8');
  for (const m of ns.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const u = m[1].trim();
    newsLocs += 1;
    if (!u.startsWith(SITE + '/')) continue;
    let nrel = u.slice(SITE.length + 1).split('?')[0];
    if (!/\.[a-z0-9]{2,5}$/i.test(nrel)) nrel += '.html';
    if (!(await exists(nrel))) errors.push('news sitemap address has no page: ' + u);
  }
} catch (err) { errors.push('news-sitemap.xml cannot be read: ' + err.message); }

console.log('[console] ' + locs.length + ' sitemap addresses, ' + newsLocs + ' news sitemap addresses, ' + files.length + ' pages, ' + checkedLinks + ' internal links checked');
if (errors.length) {
  console.log('[console] ' + errors.length + ' thing(s) Search Console would flag:');
  for (const e of errors.slice(0, 80)) console.log('  ' + e);
  if (errors.length > 80) console.log('  … and ' + (errors.length - 80) + ' more');
  process.exitCode = 1;
} else {
  console.log('[console] every sitemap address is a live page at itself, every canonical is itself, every link lands on a page, and every title, description, share image, image and structured data block is in place');
}
